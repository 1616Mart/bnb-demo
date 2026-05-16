import xlsx from 'xlsx';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PrismaClient, LinenType } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '../../../data/clienti.xlsx');
const SHEET = 'Clienti';

const APPLY = process.argv.includes('--apply');
const RESET = process.argv.includes('--reset');
const VERBOSE = process.argv.includes('--verbose');

// === Linen-type mapping (regex, case-insensitive substring) ===
const LINEN_MAP: Array<[RegExp, LinenType]> = [
  [/lenz.*matrimoniale/i, LinenType.LENZUOLO_MATRIMONIALE],
  [/lenz.*francese/i, LinenType.LENZUOLO_FRANCESE],
  [/lenz.*singolo/i, LinenType.LENZUOLO_SINGOLO],
  [/copripiumino.*matrimoniale/i, LinenType.COPRIPIUMINO_MATRIMONIALE],
  [/copripiumino.*singolo/i, LinenType.COPRIPIUMINO_SINGOLO],
  [/asciugamano.*doccia/i, LinenType.ASCIUGAMANO_DOCCIA],
  [/asciugamano.*viso/i, LinenType.ASCIUGAMANO_VISO],
  [/asciugamano.*(ospite|bidet)/i, LinenType.ASCIUGAMANO_BIDET],
  [/scendibagno|tappetino/i, LinenType.SCENDIBAGNO],
  [/torcion/i, LinenType.TORCIONE_CUCINA],
  [/federa/i, LinenType.FEDERA],
];

// Labels we intentionally skip without warning (column headers, empty markers)
const IGNORED_LABELS = new Set(['tipo biancheria']);

function mapLinenType(label: string): LinenType | null {
  for (const [re, lt] of LINEN_MAP) {
    if (re.test(label)) return lt;
  }
  return null;
}

// === Types ===
type ParsedApartment = {
  name: string;
  columnIndex: number;
  kit: Map<LinenType, number>;
};

type ParsedHost = {
  rowNumber: number;
  name: string;
  email: string | null;
  phone: string | null;
  apartments: ParsedApartment[];
};

type ParseResult = {
  hosts: ParsedHost[];
  warnings: string[];
  unmappedLabels: Map<string, number>; // label → occurrence count
};

// === Helpers ===
function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizePhone(raw: string): string {
  // Excel often stores phone as float ("3355783204" → "3355783204.0" stringified).
  return raw.replace(/\.0+$/, '').replace(/\s+/g, '').trim();
}

function looksLikeEmail(s: string): boolean {
  return /@.+\./.test(s);
}

function looksLikePhone(s: string): boolean {
  const clean = s.replace(/\.0+$/, '').replace(/[\s\-+()]/g, '');
  return /^\d{6,}$/.test(clean);
}

function computeMaxGuests(kit: Map<LinenType, number>): number {
  const m = kit.get(LinenType.LENZUOLO_MATRIMONIALE) ?? 0;
  const f = kit.get(LinenType.LENZUOLO_FRANCESE) ?? 0;
  const s = kit.get(LinenType.LENZUOLO_SINGOLO) ?? 0;
  // Assume 2 sheet sets per bed (1 in use, 1 spare); each matr/franc bed = 2 guests, singolo = 1.
  const guests = Math.ceil(m / 2) * 2 + Math.ceil(f / 2) * 2 + Math.ceil(s / 2) * 1;
  return Math.max(2, guests);
}

// === Parser ===
function parseSheet(ws: xlsx.WorkSheet): ParseResult {
  const range = xlsx.utils.decode_range(ws['!ref']!);
  const hosts: ParsedHost[] = [];
  const warnings: string[] = [];
  const unmappedLabels = new Map<string, number>();

  let currentHost: ParsedHost | null = null;
  let aptsByCol = new Map<number, ParsedApartment>();

  function getCell(r: number, c: number): unknown {
    return ws[xlsx.utils.encode_cell({ r, c })]?.v ?? null;
  }
  function getStr(r: number, c: number): string {
    const v = getCell(r, c);
    return v == null ? '' : String(v).trim();
  }
  function getNum(r: number, c: number): number {
    const v = getCell(r, c);
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  }

  // Apartment columns: F..AP (indices 5..41), but actual end depends on sheet range.
  const aptColStart = 5;
  const aptColEnd = Math.min(range.e.c, 41);

  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const a = getStr(r, 0);
    const b = getStr(r, 1);
    const c = getStr(r, 2);
    const e = getStr(r, 4);

    const isHostHeader =
      a !== '' && (looksLikeEmail(b) || looksLikePhone(c));

    if (isHostHeader) {
      if (currentHost) hosts.push(currentHost);
      currentHost = {
        rowNumber: r + 1,
        name: a,
        email: looksLikeEmail(b) ? b : null,
        phone: looksLikePhone(c) ? normalizePhone(c) : null,
        apartments: [],
      };
      aptsByCol = new Map();
      for (let col = aptColStart; col <= aptColEnd; col++) {
        const aptName = getStr(r, col);
        if (aptName) {
          const apt: ParsedApartment = {
            name: aptName,
            columnIndex: col,
            kit: new Map(),
          };
          aptsByCol.set(col, apt);
          currentHost.apartments.push(apt);
        }
      }
      continue;
    }

    if (!currentHost) continue;

    if (e !== '') {
      const lower = e.toLowerCase();
      if (IGNORED_LABELS.has(lower)) continue;
      const linenType = mapLinenType(e);
      if (!linenType) {
        unmappedLabels.set(e, (unmappedLabels.get(e) ?? 0) + 1);
        if (VERBOSE) {
          warnings.push(`R${r + 1}: unmapped linen type "${e}" (host ${currentHost.name})`);
        }
        continue;
      }
      for (const [col, apt] of aptsByCol) {
        const qty = getNum(r, col);
        if (qty > 0) {
          // Sum if same linenType appears twice (shouldn't, but safe)
          apt.kit.set(linenType, (apt.kit.get(linenType) ?? 0) + qty);
        }
      }
    }
  }

  if (currentHost) hosts.push(currentHost);

  // Validation pass
  for (const h of hosts) {
    const empty = h.apartments.filter((a) => a.kit.size === 0);
    if (empty.length > 0) {
      warnings.push(
        `Host "${h.name}" (R${h.rowNumber}): ${empty.length} apartment(s) with empty kit — skipped: ${empty
          .map((a) => `"${a.name}"`)
          .join(', ')}`,
      );
    }
  }

  return { hosts, warnings, unmappedLabels };
}

// === Reporter ===
function report(result: ParseResult): {
  hostCount: number;
  apartmentCount: number;
  kitItemCount: number;
} {
  let hostCount = 0;
  let apartmentCount = 0;
  let kitItemCount = 0;

  for (const h of result.hosts) {
    hostCount++;
    for (const a of h.apartments) {
      if (a.kit.size === 0) continue; // skipped phantom
      apartmentCount++;
      kitItemCount += a.kit.size;
    }
  }

  console.log('\n========== PARSE REPORT ==========');
  console.log(`Hosts found:            ${hostCount}`);
  console.log(`Apartments (with kit):  ${apartmentCount}`);
  console.log(`Apartments (skipped):   ${result.hosts.reduce((n, h) => n + h.apartments.filter((a) => a.kit.size === 0).length, 0)}`);
  console.log(`Kit items total:        ${kitItemCount}`);
  console.log(`Unmapped linen labels:  ${result.unmappedLabels.size}`);

  if (result.unmappedLabels.size > 0) {
    console.log('\n--- Unmapped linen labels (will be skipped) ---');
    for (const [label, count] of [...result.unmappedLabels.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  • "${label}" (${count} occurrence${count === 1 ? '' : 's'})`);
    }
  }

  console.log('\n--- First 3 hosts (full kit) ---');
  for (const h of result.hosts.slice(0, 3)) {
    console.log(`\n[${h.name}]  email=${h.email ?? '-'}  phone=${h.phone ?? '-'}  (row ${h.rowNumber})`);
    for (const a of h.apartments) {
      const tag = a.kit.size === 0 ? '  [SKIP: no kit]' : '';
      const maxG = computeMaxGuests(a.kit);
      console.log(`  apt: "${a.name}"  maxGuests≈${maxG}${tag}`);
      for (const [lt, qty] of a.kit) {
        console.log(`     ${lt}: ${qty}`);
      }
    }
  }

  if (result.warnings.length > 0) {
    console.log(`\n--- Warnings (${result.warnings.length}) ---`);
    for (const w of result.warnings.slice(0, 20)) console.log(`  ! ${w}`);
    if (result.warnings.length > 20) console.log(`  ... and ${result.warnings.length - 20} more`);
  }

  return { hostCount, apartmentCount, kitItemCount };
}

// === DB ops ===
async function showCurrentDbCounts(prisma: PrismaClient) {
  const [host, apt, kit, stock, cleaner, booking, cleaning] = await Promise.all([
    prisma.host.count(),
    prisma.apartment.count(),
    prisma.kitItem.count(),
    prisma.linenStock.count(),
    prisma.cleaner.count(),
    prisma.booking.count(),
    prisma.cleaning.count(),
  ]);
  console.log('\n========== CURRENT DB STATE ==========');
  console.log(`  hosts:      ${host}`);
  console.log(`  apartments: ${apt}`);
  console.log(`  kit items:  ${kit}`);
  console.log(`  stock rows: ${stock}`);
  console.log(`  cleaners:   ${cleaner}`);
  console.log(`  bookings:   ${booking}`);
  console.log(`  cleanings:  ${cleaning}`);
}

async function resetDataTables(prisma: PrismaClient) {
  console.log('\n!! RESETTING data tables (keeping Cleaners, Bookings, Cleanings)...');
  // Order matters due to FK constraints
  await prisma.linenStock.deleteMany();
  await prisma.kitItem.deleteMany();
  await prisma.icalUrl.deleteMany();
  // Apartments have FK from Booking/Cleaning — but with RESTRICT.
  // If there are bookings/cleanings, this will fail. We're safe here since they're empty.
  await prisma.apartment.deleteMany();
  await prisma.host.deleteMany();
  console.log('   done.');
}

async function applyImport(prisma: PrismaClient, result: ParseResult) {
  let upHosts = 0;
  let upApts = 0;
  let upKit = 0;
  let upStock = 0;

  for (const h of result.hosts) {
    const hostId = `host-${slugify(h.name)}`;
    await prisma.host.upsert({
      where: { id: hostId },
      update: {
        name: h.name,
        email: h.email,
        phone: h.phone,
      },
      create: {
        id: hostId,
        name: h.name,
        email: h.email,
        phone: h.phone,
      },
    });
    upHosts++;

    for (const a of h.apartments) {
      if (a.kit.size === 0) continue;
      const aptId = `apt-${slugify(h.name)}-${slugify(a.name)}`;
      const maxGuests = computeMaxGuests(a.kit);
      await prisma.apartment.upsert({
        where: { id: aptId },
        update: {
          name: a.name,
          address: a.name,
          zone: null,
          maxGuests,
          hostId,
        },
        create: {
          id: aptId,
          name: a.name,
          address: a.name,
          zone: null,
          maxGuests,
          hostId,
        },
      });
      upApts++;

      for (const [lt, qty] of a.kit) {
        await prisma.kitItem.upsert({
          where: { apartmentId_linenType: { apartmentId: aptId, linenType: lt } },
          update: { quantity: qty },
          create: { apartmentId: aptId, linenType: lt, quantity: qty },
        });
        upKit++;

        // Initial stock = kit qty on first insert; don't overwrite on subsequent runs.
        await prisma.linenStock.upsert({
          where: { apartmentId_linenType: { apartmentId: aptId, linenType: lt } },
          update: {},
          create: { apartmentId: aptId, linenType: lt, quantity: qty },
        });
        upStock++;
      }
    }
  }

  console.log('\n========== IMPORT WRITE RESULT ==========');
  console.log(`  hosts upserted:      ${upHosts}`);
  console.log(`  apartments upserted: ${upApts}`);
  console.log(`  kit items upserted:  ${upKit}`);
  console.log(`  stock rows touched:  ${upStock}`);
}

async function finalSanityReport(prisma: PrismaClient) {
  const [host, apt, kit, stock] = await Promise.all([
    prisma.host.count(),
    prisma.apartment.count(),
    prisma.kitItem.count(),
    prisma.linenStock.count(),
  ]);

  const hostsNoApt = await prisma.host.findMany({
    where: { apartments: { none: {} } },
    select: { name: true },
  });
  const aptsNoKit = await prisma.apartment.findMany({
    where: { kit: { none: {} } },
    select: { name: true, host: { select: { name: true } } },
  });

  console.log('\n========== FINAL DB STATE ==========');
  console.log(`  hosts:      ${host}`);
  console.log(`  apartments: ${apt}`);
  console.log(`  kit items:  ${kit}`);
  console.log(`  stock rows: ${stock}`);

  if (hostsNoApt.length > 0) {
    console.log(`\n  Hosts without apartments: ${hostsNoApt.length}`);
    for (const h of hostsNoApt) console.log(`    - ${h.name}`);
  }
  if (aptsNoKit.length > 0) {
    console.log(`\n  Apartments without kit: ${aptsNoKit.length}`);
    for (const a of aptsNoKit) console.log(`    - "${a.name}" (host: ${a.host.name})`);
  }
}

// === Main ===
async function main() {
  console.log(`Reading: ${FILE}`);
  console.log(`Sheet:   ${SHEET}`);
  console.log(`Mode:    ${APPLY ? 'APPLY (writing to DB)' : 'DRY-RUN (no DB writes)'}${RESET ? ' + RESET' : ''}`);

  const wb = xlsx.readFile(FILE, { cellDates: false, raw: true });
  if (!wb.SheetNames.includes(SHEET)) {
    throw new Error(`Sheet "${SHEET}" not found. Available: ${wb.SheetNames.join(', ')}`);
  }
  const ws = wb.Sheets[SHEET];

  const result = parseSheet(ws);
  const counts = report(result);

  const prisma = new PrismaClient();
  try {
    await showCurrentDbCounts(prisma);

    if (!APPLY) {
      console.log('\n[DRY-RUN] No changes written. Re-run with `--apply` to commit.');
      console.log(`Will write: ${counts.hostCount} hosts, ${counts.apartmentCount} apartments, ${counts.kitItemCount} kit items + same number of stock rows.`);
      return;
    }

    if (RESET) {
      await resetDataTables(prisma);
    }

    await applyImport(prisma, result);
    await finalSanityReport(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
