import xlsx from 'xlsx';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PrismaClient, LinenType } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '../../../data/clienti.xlsx');
const SHEET_CLIENTI = 'Clienti';
const SHEET_VIE = 'Vie immobili';

const APPLY = process.argv.includes('--apply');
const RESET = process.argv.includes('--reset');
const VERBOSE = process.argv.includes('--verbose');

// ============================================================
// CONFIG
// ============================================================

const EXCLUDED_HOSTS_RAW = [
  'future service',
  'DAVIDE CORRIAS',
  'DHEVYL',
  'EMMETI IMMOBILIARE',
  'ENNIO MATTEO',
  'TONIOLO',
  'VIEWS ON VENICE',
  'JJ SSD ARL',
  'SILVia GIACOMASSI',
  'SIMONE BERTAN',
  'F&G CONSULTING',
  'MARINA SEREGNO',
  'hy sweat studio srl',
  'TAMA',
];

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
  [/carta\s*igienica/i, LinenType.CARTA_IGIENICA],
];

const IGNORED_LABELS = new Set(['tipo biancheria']);

// ============================================================
// HELPERS
// ============================================================

function normalizeKey(s: string): string {
  // For comparing host/apt names: lowercase, strip accents/apostrophes,
  // collapse whitespace, no punctuation, words preserved (space-separated).
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['`’´]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizePhone(s: string): string {
  return s.replace(/\.0+$/, '').replace(/\s+/g, '').trim();
}

function looksLikeEmail(s: string): boolean {
  return /@.+\./.test(s);
}

function looksLikePhone(s: string): boolean {
  const clean = s.replace(/\.0+$/, '').replace(/[\s\-+()]/g, '');
  return /^\d{6,}$/.test(clean);
}

function extractUrl(s: string): string | null {
  if (!s) return null;
  const m = s.match(/https?:\/\/\S+/);
  return m ? m[0] : null;
}

function detectIcalSource(url: string): string {
  if (/airbnb/i.test(url)) return 'airbnb';
  if (/booking\.com/i.test(url)) return 'booking';
  if (/guesty/i.test(url)) return 'guesty';
  return 'altro';
}

function mapLinenType(label: string): LinenType | null {
  for (const [re, lt] of LINEN_MAP) {
    if (re.test(label)) return lt;
  }
  return null;
}

function computeMaxGuests(kit: Map<LinenType, number>): number {
  const m = kit.get(LinenType.LENZUOLO_MATRIMONIALE) ?? 0;
  const f = kit.get(LinenType.LENZUOLO_FRANCESE) ?? 0;
  const s = kit.get(LinenType.LENZUOLO_SINGOLO) ?? 0;
  const guests = Math.ceil(m / 2) * 2 + Math.ceil(f / 2) * 2 + Math.ceil(s / 2) * 1;
  return Math.max(2, guests);
}

function cleanAddress(raw: string): string {
  return raw
    .replace(/^\s*indirizzo\s*:?/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function aptNameTokens(name: string): string[] {
  return normalizeKey(name)
    .split(' ')
    .filter((t) => t.length >= 3);
}

function findBestMatchByKeyword<T>(
  query: string,
  candidates: T[],
  getText: (c: T) => string,
): { match: T; score: number } | null {
  const tokens = aptNameTokens(query);
  if (tokens.length === 0) return null;
  let best: { match: T; score: number } | null = null;
  for (const cand of candidates) {
    const candText = ' ' + normalizeKey(getText(cand)) + ' ';
    let score = 0;
    for (const tok of tokens) {
      if (candText.includes(tok)) score += tok.length;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { match: cand, score };
    }
  }
  return best;
}

// ============================================================
// PARSE CLIENTI
// ============================================================

type ClientiApt = {
  name: string;
  columnIndex: number;
  kit: Map<LinenType, number>;
};

type ClientiHost = {
  rowNumber: number;
  name: string;
  email: string | null;
  phone: string | null;
  apartments: ClientiApt[];
  addresses: string[];
};

type ClientiParseResult = {
  hosts: ClientiHost[];
  unmappedLabels: Map<string, number>;
};

function parseClienti(ws: xlsx.WorkSheet): ClientiParseResult {
  const range = xlsx.utils.decode_range(ws['!ref']!);
  const aptColStart = 5;
  const aptColEnd = Math.min(range.e.c, 41);

  const cell = (r: number, c: number): unknown =>
    ws[xlsx.utils.encode_cell({ r, c })]?.v ?? null;
  const str = (r: number, c: number): string => {
    const v = cell(r, c);
    return v == null ? '' : String(v).trim();
  };
  const num = (r: number, c: number): number => {
    const v = cell(r, c);
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  };

  const hosts: ClientiHost[] = [];
  const unmappedLabels = new Map<string, number>();
  let current: ClientiHost | null = null;
  let aptsByCol = new Map<number, ClientiApt>();

  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const a = str(r, 0);
    const b = str(r, 1);
    const c = str(r, 2);
    const e = str(r, 4);
    const isHostHeader = a !== '' && (looksLikeEmail(b) || looksLikePhone(c));

    if (isHostHeader) {
      if (current) hosts.push(current);
      current = {
        rowNumber: r + 1,
        name: a,
        email: looksLikeEmail(b) ? b : null,
        phone: looksLikePhone(c) ? normalizePhone(c) : null,
        apartments: [],
        addresses: [],
      };
      aptsByCol = new Map();
      for (let col = aptColStart; col <= aptColEnd; col++) {
        const name = str(r, col);
        if (name) {
          const apt: ClientiApt = { name, columnIndex: col, kit: new Map() };
          aptsByCol.set(col, apt);
          current.apartments.push(apt);
        }
      }
      continue;
    }

    if (!current) continue;

    if (a !== '') {
      const cleaned = cleanAddress(a);
      if (cleaned) current.addresses.push(cleaned);
    }

    if (e !== '') {
      if (IGNORED_LABELS.has(e.toLowerCase())) continue;
      const linenType = mapLinenType(e);
      if (!linenType) {
        unmappedLabels.set(e, (unmappedLabels.get(e) ?? 0) + 1);
        continue;
      }
      for (const [col, apt] of aptsByCol) {
        const qty = num(r, col);
        if (qty > 0) {
          apt.kit.set(linenType, (apt.kit.get(linenType) ?? 0) + qty);
        }
      }
    }
  }

  if (current) hosts.push(current);
  return { hosts, unmappedLabels };
}

// ============================================================
// PARSE VIE IMMOBILI
// ============================================================

type VieApt = {
  rowNumber: number;
  name: string;
  icalUrl: string | null;
  icalSource: string | null;
};

type VieHost = {
  rowNumber: number;
  name: string;
  apartments: VieApt[];
};

function parseVieImmobili(
  ws: xlsx.WorkSheet,
  clientiHostKeys: Set<string>,
): VieHost[] {
  const range = xlsx.utils.decode_range(ws['!ref']!);
  const cell = (r: number, c: number): unknown =>
    ws[xlsx.utils.encode_cell({ r, c })]?.v ?? null;

  const hosts: VieHost[] = [];
  let current: VieHost | null = null;
  let prevEmpty = true;

  for (let r = range.s.r; r <= range.e.r; r++) {
    if (r === range.s.r) continue; // skip first sheet header "Cliente / Vie immobili"

    const aRaw = cell(r, 0);
    const bRaw = cell(r, 1);
    const aStr = aRaw == null ? '' : String(aRaw);
    const aTrim = aStr.trim();

    if (aTrim === '') {
      prevEmpty = true;
      continue;
    }

    const aKey = normalizeKey(aTrim);
    const matchesKnownHost = clientiHostKeys.has(aKey);
    const matchesCurrentHost = current != null && normalizeKey(current.name) === aKey;
    // Primary signal: empty row separator. Secondary: name matches a Clienti host,
    // BUT only if it's not the same name as the current host (apt named after host).
    const isHost = prevEmpty || (matchesKnownHost && !matchesCurrentHost);

    if (isHost) {
      if (current) hosts.push(current);
      current = { rowNumber: r + 1, name: aTrim, apartments: [] };
      prevEmpty = false;
      continue;
    }

    if (!current) {
      prevEmpty = false;
      continue;
    }

    const bStr = bRaw == null ? '' : String(bRaw);
    const url = extractUrl(bStr);
    current.apartments.push({
      rowNumber: r + 1,
      name: aTrim,
      icalUrl: url,
      icalSource: url ? detectIcalSource(url) : null,
    });
    prevEmpty = false;
  }

  if (current) hosts.push(current);
  return hosts;
}

// ============================================================
// COMBINE
// ============================================================

type FinalApt = {
  hostName: string;
  hostId: string;
  aptId: string;
  name: string;
  address: string;
  addressMatchType: 'keyword' | 'order' | 'placeholder';
  maxGuests: number;
  kit: Map<LinenType, number>;
  kitMatchType: 'exact' | 'fuzzy' | 'order' | 'none';
  kitMatchedFromCol: number | null;
  icalUrl: string | null;
  icalSource: string | null;
};

type FinalHost = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  inClienti: boolean;
};

type CombineResult = {
  hosts: FinalHost[];
  apartments: FinalApt[];
  warnings: string[];
  excludedHosts: string[];
  unmappedLinenLabels: Map<string, number>;
};

function combine(
  vie: VieHost[],
  clienti: Map<string, ClientiHost>,
  unmappedLabels: Map<string, number>,
): CombineResult {
  const excludedKeys = new Set(EXCLUDED_HOSTS_RAW.map(normalizeKey));
  const warnings: string[] = [];
  const finalHosts: FinalHost[] = [];
  const finalApts: FinalApt[] = [];
  const excludedHosts: string[] = [];

  for (const vh of vie) {
    const key = normalizeKey(vh.name);
    if (excludedKeys.has(key)) {
      excludedHosts.push(vh.name);
      continue;
    }

    const ch = clienti.get(key);
    const hostId = `host-${slugify(vh.name)}`;

    finalHosts.push({
      id: hostId,
      name: vh.name,
      email: ch?.email ?? null,
      phone: ch?.phone ?? null,
      inClienti: !!ch,
    });

    if (!ch) {
      warnings.push(
        `Host "${vh.name}" (Vie R${vh.rowNumber}): not found in Clienti sheet — email/phone null`,
      );
    }

    const aptPool: ClientiApt[] = ch ? [...ch.apartments] : [];
    const addressPool: string[] = ch ? [...ch.addresses] : [];

    type Pending = {
      vieApt: VieApt;
      matched: ClientiApt | null;
      kitMatchType: 'exact' | 'fuzzy' | 'order' | 'none';
    };
    const pending: Pending[] = [];

    // Step 1: exact + fuzzy match
    for (const va of vh.apartments) {
      const vk = normalizeKey(va.name);
      const exactIdx = aptPool.findIndex((p) => normalizeKey(p.name) === vk);
      if (exactIdx >= 0) {
        pending.push({ vieApt: va, matched: aptPool[exactIdx]!, kitMatchType: 'exact' });
        aptPool.splice(exactIdx, 1);
        continue;
      }
      const best = findBestMatchByKeyword(va.name, aptPool, (p) => p.name);
      if (best) {
        pending.push({ vieApt: va, matched: best.match, kitMatchType: 'fuzzy' });
        aptPool.splice(aptPool.indexOf(best.match), 1);
        continue;
      }
      pending.push({ vieApt: va, matched: null, kitMatchType: 'none' });
    }

    // Step 2: order match for unmatched
    for (const p of pending) {
      if (p.kitMatchType === 'none' && aptPool.length > 0) {
        p.matched = aptPool.shift()!;
        p.kitMatchType = 'order';
      }
    }

    // Address matching: keyword first (non-consuming, allow re-use), then order
    // (consuming, but only from addresses not already keyword-matched), then placeholder.
    type AddrPick = { address: string; matchType: 'keyword' | 'order' | 'placeholder' };
    const addrPicks = new Map<VieApt, AddrPick>();
    const keywordUsed = new Set<string>();

    // Round 1: keyword match (no consumption — shared addresses can map to multiple apts)
    for (const p of pending) {
      const best = findBestMatchByKeyword(p.vieApt.name, addressPool, (x) => x);
      if (best) {
        addrPicks.set(p.vieApt, { address: best.match, matchType: 'keyword' });
        keywordUsed.add(best.match);
      }
    }

    // Round 2: order fallback for unmatched (skip addresses already used by keyword)
    const orderQueue = addressPool.filter((a) => !keywordUsed.has(a));
    for (const p of pending) {
      if (addrPicks.has(p.vieApt)) continue;
      const next = orderQueue.shift();
      if (next) {
        addrPicks.set(p.vieApt, { address: next, matchType: 'order' });
      }
    }

    // Round 3: placeholder for the rest
    for (const p of pending) {
      if (!addrPicks.has(p.vieApt)) {
        addrPicks.set(p.vieApt, {
          address: `${p.vieApt.name} [DA VERIFICARE]`,
          matchType: 'placeholder',
        });
      }
    }

    // Step 3: build final apts
    for (const p of pending) {
      const va = p.vieApt;
      const pick = addrPicks.get(va)!;
      const address = pick.address;
      const addressMatchType = pick.matchType;

      const kit = p.matched?.kit ?? new Map<LinenType, number>();
      const aptId = `apt-${slugify(vh.name)}-${slugify(va.name)}`;

      finalApts.push({
        hostName: vh.name,
        hostId,
        aptId,
        name: va.name,
        address,
        addressMatchType,
        maxGuests: computeMaxGuests(kit),
        kit,
        kitMatchType: p.kitMatchType,
        kitMatchedFromCol: p.matched?.columnIndex ?? null,
        icalUrl: va.icalUrl,
        icalSource: va.icalSource,
      });

      if (p.kitMatchType === 'order') {
        warnings.push(
          `[kit order] "${vh.name}" / "${va.name}" → matched Clienti "${p.matched!.name}" (col ${xlsx.utils.encode_col(p.matched!.columnIndex)})`,
        );
      } else if (p.kitMatchType === 'none') {
        warnings.push(`[no kit] "${vh.name}" / "${va.name}"`);
      } else if (p.kitMatchType === 'fuzzy') {
        warnings.push(
          `[kit fuzzy] "${vh.name}" / "${va.name}" → "${p.matched!.name}"`,
        );
      }
    }
  }

  return {
    hosts: finalHosts,
    apartments: finalApts,
    warnings,
    excludedHosts,
    unmappedLinenLabels: unmappedLabels,
  };
}

// ============================================================
// REPORT
// ============================================================

function report(result: CombineResult): void {
  const kit = {
    exact: result.apartments.filter((a) => a.kitMatchType === 'exact').length,
    fuzzy: result.apartments.filter((a) => a.kitMatchType === 'fuzzy').length,
    order: result.apartments.filter((a) => a.kitMatchType === 'order').length,
    none: result.apartments.filter((a) => a.kitMatchType === 'none').length,
  };
  const addr = {
    keyword: result.apartments.filter((a) => a.addressMatchType === 'keyword').length,
    order: result.apartments.filter((a) => a.addressMatchType === 'order').length,
    placeholder: result.apartments.filter((a) => a.addressMatchType === 'placeholder').length,
  };
  const aptsNoKit = result.apartments.filter((a) => a.kit.size === 0);
  const aptsIcal = result.apartments.filter((a) => a.icalUrl);
  const hostsNoApt = result.hosts.filter(
    (h) => !result.apartments.some((a) => a.hostId === h.id),
  );
  const totalKit = result.apartments.reduce((n, a) => n + a.kit.size, 0);

  console.log('\n========== PARSE REPORT ==========');
  console.log(`Hosts (after exclusion):    ${result.hosts.length}`);
  console.log(`Excluded hosts:             ${result.excludedHosts.length}`);
  console.log(`Apartments total:           ${result.apartments.length}`);
  console.log(`  kit matched (exact):      ${kit.exact}`);
  console.log(`  kit matched (fuzzy):      ${kit.fuzzy}`);
  console.log(`  kit matched (order):      ${kit.order}`);
  console.log(`  kit no match:             ${kit.none}`);
  console.log(`  apt with empty kit:       ${aptsNoKit.length}`);
  console.log(`Kit items total:            ${totalKit}`);
  console.log(`Address matches:`);
  console.log(`  keyword (high conf):      ${addr.keyword}`);
  console.log(`  order (uncertain):        ${addr.order}`);
  console.log(`  placeholder:              ${addr.placeholder}`);
  console.log(`iCal URLs:                  ${aptsIcal.length}`);
  console.log(`Hosts without apartments:   ${hostsNoApt.length}`);
  console.log(`Unmapped linen labels:      ${result.unmappedLinenLabels.size}`);
  console.log(`Warnings:                   ${result.warnings.length}`);

  console.log(`\n--- Excluded hosts (${result.excludedHosts.length}) ---`);
  for (const h of result.excludedHosts) console.log(`  - ${h}`);

  if (result.unmappedLinenLabels.size > 0) {
    console.log(`\n--- Unmapped linen labels (skipped) ---`);
    for (const [label, count] of [...result.unmappedLinenLabels.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  • "${label}" (${count}x)`);
    }
  }

  // Spot check: 5 evenly-spaced apartments
  console.log('\n--- 5 spot-check apartments ---');
  const n = result.apartments.length;
  const indexes = n === 0 ? [] : [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4), n - 1];
  for (const i of indexes) {
    const a = result.apartments[i];
    if (!a) continue;
    console.log(`\n[${i + 1}/${n}] "${a.name}"`);
    console.log(`   host:        ${a.hostName}`);
    console.log(`   id:          ${a.aptId}`);
    console.log(`   address:     ${a.address}  [${a.addressMatchType}]`);
    console.log(`   maxGuests:   ${a.maxGuests}`);
    console.log(`   kit (${a.kit.size}) [${a.kitMatchType}]:`);
    for (const [lt, qty] of a.kit) console.log(`      ${lt}: ${qty}`);
    if (a.icalUrl) {
      console.log(`   ical:        ${a.icalSource}  ${a.icalUrl.slice(0, 70)}${a.icalUrl.length > 70 ? '…' : ''}`);
    }
  }

  if (addr.order > 0) {
    console.log(`\n--- Apts with address matched BY ORDER (${addr.order}) — verify manually ---`);
    for (const a of result.apartments.filter((x) => x.addressMatchType === 'order')) {
      console.log(`  - ${a.hostName}: "${a.name}" → "${a.address}"`);
    }
  }
  if (addr.placeholder > 0) {
    console.log(`\n--- Apts with PLACEHOLDER address (${addr.placeholder}) ---`);
    for (const a of result.apartments.filter((x) => x.addressMatchType === 'placeholder')) {
      console.log(`  - ${a.hostName}: "${a.name}"`);
    }
  }
  if (aptsNoKit.length > 0) {
    console.log(`\n--- Apts WITHOUT kit (${aptsNoKit.length}) ---`);
    for (const a of aptsNoKit) console.log(`  - ${a.hostName}: "${a.name}"`);
  }
  if (hostsNoApt.length > 0) {
    console.log(`\n--- Hosts WITHOUT apartments (${hostsNoApt.length}) ---`);
    for (const h of hostsNoApt) console.log(`  - ${h.name}`);
  }

  if (VERBOSE && result.warnings.length > 0) {
    console.log(`\n--- All warnings (verbose) ---`);
    for (const w of result.warnings) console.log(`  ! ${w}`);
  }
}

// ============================================================
// DB
// ============================================================

async function showCurrentDbCounts(prisma: PrismaClient): Promise<void> {
  const [host, apt, kit, stock, ical, cleaner, booking, cleaning] = await Promise.all([
    prisma.host.count(),
    prisma.apartment.count(),
    prisma.kitItem.count(),
    prisma.linenStock.count(),
    prisma.icalUrl.count(),
    prisma.cleaner.count(),
    prisma.booking.count(),
    prisma.cleaning.count(),
  ]);
  console.log('\n========== CURRENT DB STATE ==========');
  console.log(`  hosts:      ${host}`);
  console.log(`  apartments: ${apt}`);
  console.log(`  kit items:  ${kit}`);
  console.log(`  stock rows: ${stock}`);
  console.log(`  ical urls:  ${ical}`);
  console.log(`  cleaners:   ${cleaner}    (preserved)`);
  console.log(`  bookings:   ${booking}    (preserved)`);
  console.log(`  cleanings:  ${cleaning}    (preserved)`);
}

async function resetDataTables(prisma: PrismaClient): Promise<void> {
  console.log('\n!! RESET: LinenStock → KitItem → IcalUrl → Apartment → Host');
  await prisma.linenStock.deleteMany();
  await prisma.kitItem.deleteMany();
  await prisma.icalUrl.deleteMany();
  await prisma.apartment.deleteMany();
  await prisma.host.deleteMany();
  console.log('   done.');
}

async function applyImport(prisma: PrismaClient, result: CombineResult): Promise<void> {
  let uH = 0, uA = 0, uK = 0, uS = 0, uI = 0;

  for (const h of result.hosts) {
    await prisma.host.upsert({
      where: { id: h.id },
      update: { name: h.name, email: h.email, phone: h.phone },
      create: { id: h.id, name: h.name, email: h.email, phone: h.phone },
    });
    uH++;
  }

  for (const a of result.apartments) {
    await prisma.apartment.upsert({
      where: { id: a.aptId },
      update: {
        name: a.name,
        address: a.address,
        zone: null,
        maxGuests: a.maxGuests,
        hostId: a.hostId,
      },
      create: {
        id: a.aptId,
        name: a.name,
        address: a.address,
        zone: null,
        maxGuests: a.maxGuests,
        hostId: a.hostId,
      },
    });
    uA++;

    for (const [lt, qty] of a.kit) {
      await prisma.kitItem.upsert({
        where: { apartmentId_linenType: { apartmentId: a.aptId, linenType: lt } },
        update: { quantity: qty },
        create: { apartmentId: a.aptId, linenType: lt, quantity: qty },
      });
      uK++;
      await prisma.linenStock.upsert({
        where: { apartmentId_linenType: { apartmentId: a.aptId, linenType: lt } },
        update: {},
        create: { apartmentId: a.aptId, linenType: lt, quantity: qty },
      });
      uS++;
    }

    // IcalUrl: delete-then-create for idempotency (no business key).
    await prisma.icalUrl.deleteMany({ where: { apartmentId: a.aptId } });
    if (a.icalUrl && a.icalSource) {
      await prisma.icalUrl.create({
        data: { apartmentId: a.aptId, source: a.icalSource, url: a.icalUrl },
      });
      uI++;
    }
  }

  console.log('\n========== IMPORT WRITE RESULT ==========');
  console.log(`  hosts upserted:      ${uH}`);
  console.log(`  apartments upserted: ${uA}`);
  console.log(`  kit items upserted:  ${uK}`);
  console.log(`  stock rows touched:  ${uS}`);
  console.log(`  ical urls created:   ${uI}`);
}

async function finalState(prisma: PrismaClient): Promise<void> {
  const [host, apt, kit, stock, ical] = await Promise.all([
    prisma.host.count(),
    prisma.apartment.count(),
    prisma.kitItem.count(),
    prisma.linenStock.count(),
    prisma.icalUrl.count(),
  ]);
  console.log('\n========== FINAL DB STATE ==========');
  console.log(`  hosts:      ${host}`);
  console.log(`  apartments: ${apt}`);
  console.log(`  kit items:  ${kit}`);
  console.log(`  stock rows: ${stock}`);
  console.log(`  ical urls:  ${ical}`);
}

// ============================================================
// MAIN
// ============================================================

async function main() {
  console.log(`Reading: ${FILE}`);
  console.log(`Sheets:  "${SHEET_CLIENTI}" + "${SHEET_VIE}"`);
  console.log(`Mode:    ${APPLY ? 'APPLY' : 'DRY-RUN'}${RESET ? ' + RESET' : ''}`);

  const wb = xlsx.readFile(FILE, { cellDates: false, raw: true });
  if (!wb.SheetNames.includes(SHEET_CLIENTI)) throw new Error(`Sheet "${SHEET_CLIENTI}" not found`);
  if (!wb.SheetNames.includes(SHEET_VIE)) throw new Error(`Sheet "${SHEET_VIE}" not found`);

  const { hosts: clientiHosts, unmappedLabels } = parseClienti(wb.Sheets[SHEET_CLIENTI]);
  const clientiByKey = new Map<string, ClientiHost>();
  for (const h of clientiHosts) clientiByKey.set(normalizeKey(h.name), h);

  const vieHosts = parseVieImmobili(wb.Sheets[SHEET_VIE], new Set(clientiByKey.keys()));

  const result = combine(vieHosts, clientiByKey, unmappedLabels);
  report(result);

  const prisma = new PrismaClient();
  try {
    await showCurrentDbCounts(prisma);
    if (!APPLY) {
      console.log('\n[DRY-RUN] No changes written. Re-run with `--apply --reset` to commit.');
      return;
    }
    if (RESET) await resetDataTables(prisma);
    await applyImport(prisma, result);
    await finalState(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
