import Airtable from 'airtable';
import { PrismaClient, IcalSource, LinenType, Prisma, GeocodeStatus } from '@bnb-ops/db';
import { config as loadEnv } from 'dotenv';
import pino from 'pino';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { generateUniqueCleanerPin } from './lib/cleaner-pin.js';
import { geocodeAddress, zoneNameToBBoxKey } from './lib/geocoding.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(__dirname, '../.env') });

const {
  AIRTABLE_TOKEN,
  AIRTABLE_BASE_ID,
  AIRTABLE_TABLE_APARTMENTS,
  AIRTABLE_TABLE_CLEANERS,
} = process.env;

if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_TABLE_APARTMENTS || !AIRTABLE_TABLE_CLEANERS) {
  console.error('Missing Airtable env vars. Check apps/workers/.env');
  process.exit(1);
}

export const prisma = new PrismaClient();
const airtable = new Airtable({ apiKey: AIRTABLE_TOKEN }).base(AIRTABLE_BASE_ID);

const APT_CHUNK_SIZE = 10;
const DB_CONCURRENCY = 15;
const RETRY_DELAYS_MS = [300, 900, 2700, 8100];
const RETRYABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2034']);

class Semaphore {
  private permits: number;
  private queue: Array<() => void> = [];
  constructor(permits: number) {
    this.permits = permits;
  }
  async acquire(): Promise<void> {
    if (this.permits > 0) {
      this.permits--;
      return;
    }
    return new Promise<void>((resolve) => this.queue.push(resolve));
  }
  release(): void {
    const next = this.queue.shift();
    if (next) next();
    else this.permits++;
  }
}

const dbSem = new Semaphore(DB_CONCURRENCY);

import {
  CANONICAL_ZONES,
  CLEANER_ZONE_COLUMNS,
  canonicalizeZone,
  type CanonicalZone,
} from './sync/zone-mapping.js';

let unknownZoneCount = 0;
let aptWithZoneCount = 0;
let aptWithoutZoneCount = 0;

const KIT_COLUMNS: Array<{ airtable: string; linenType: LinenType }> = [
  { airtable: 'Lenz. Singolo 160x300', linenType: LinenType.LENZUOLO_SINGOLO },
  { airtable: 'Lenz. Matrim. 240x300', linenType: LinenType.LENZUOLO_MATRIMONIALE },
  { airtable: 'Federa 180x200', linenType: LinenType.FEDERA },
  { airtable: 'Lenz. Francese 180x200', linenType: LinenType.LENZUOLO_FRANCESE },
  { airtable: 'Copripiumino Singolo', linenType: LinenType.COPRIPIUMINO_SINGOLO },
  { airtable: 'Copripiumino Matrim.', linenType: LinenType.COPRIPIUMINO_MATRIMONIALE },
  { airtable: 'Torcioni Cucina', linenType: LinenType.TORCIONE_CUCINA },
  { airtable: 'Asciug. Doccia 100x150', linenType: LinenType.ASCIUGAMANO_DOCCIA },
  { airtable: 'Asciug. Viso 60x100', linenType: LinenType.ASCIUGAMANO_VISO },
  { airtable: 'Asciug. Viso Piccolo', linenType: LinenType.ASCIUGAMANO_VISO_PICCOLO },
  { airtable: 'Asciug. Bidet 40x60', linenType: LinenType.ASCIUGAMANO_BIDET },
  { airtable: 'Scendibagno 50x70', linenType: LinenType.SCENDIBAGNO },
  { airtable: 'Carta Igienica', linenType: LinenType.CARTA_IGIENICA },
];

const ICAL_COLUMNS: Array<{ airtable: string; source: IcalSource }> = [
  { airtable: 'ical booking', source: IcalSource.BOOKING },
  { airtable: 'ical guesty', source: IcalSource.GUESTY },
  { airtable: 'ical airbnb', source: IcalSource.AIRBNB },
  { airtable: 'ical krossbooking', source: IcalSource.KROSSBOOKING },
  { airtable: 'ical lodgify', source: IcalSource.LODGIFY },
];

let warnings: string[] = [];
function warn(msg: string) {
  warnings.push(msg);
  console.warn(`  [warn] ${msg}`);
}

export type SyncCounts = {
  zones: number;
  hosts: number;
  apartments: number;
  kitItems: number;
  linenStock: number;
  icalUrls: number;
  cleaners: number;
  cleanerZones: number;
};

export type SyncResult = {
  durationMs: number;
  counts: SyncCounts;
  warnings: string[];
};

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && RETRYABLE_CODES.has(code)) return true;
  const message = (err as { message?: unknown }).message;
  if (typeof message === 'string' && /closed the connection|connection terminated|ECONNRESET|ETIMEDOUT/i.test(message)) return true;
  return false;
}

async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    await dbSem.acquire();
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === RETRY_DELAYS_MS.length || !isRetryableError(err)) break;
      const delay = RETRY_DELAYS_MS[attempt];
      const code = (err as { code?: string }).code ?? 'unknown';
      console.warn(`  [retry] ${label} failed (${code}), retry in ${delay}ms (attempt ${attempt + 1}/${RETRY_DELAYS_MS.length})`);
      await new Promise((r) => setTimeout(r, delay));
    } finally {
      dbSem.release();
    }
  }
  throw lastErr;
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toInt(v: unknown): number {
  if (typeof v === 'number') return Math.max(0, Math.floor(v));
  if (typeof v === 'string') {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  return 0;
}

function toStr(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length === 0 ? null : s;
}

function computeMaxGuests(kit: Map<LinenType, number>): number {
  const matr = kit.get(LinenType.LENZUOLO_MATRIMONIALE) ?? 0;
  const franc = kit.get(LinenType.LENZUOLO_FRANCESE) ?? 0;
  const sing = kit.get(LinenType.LENZUOLO_SINGOLO) ?? 0;
  const beds = Math.ceil(matr / 2) * 2 + Math.ceil(franc / 2) * 2 + Math.ceil(sing / 2) * 1;
  return Math.max(2, beds);
}

async function processInChunks<T, R>(items: T[], size: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (true) {
        const i = next++;
        if (i >= items.length) return;
        results[i] = await fn(items[i], i);
      }
    }),
  );
  return results;
}

async function syncZones(): Promise<Map<CanonicalZone, string>> {
  console.log('Loading canonical zones...');
  const upserted = await Promise.all(
    CANONICAL_ZONES.map((name) =>
      withRetry(`zone:${name}`, () =>
        prisma.zone.upsert({ where: { name }, create: { name }, update: {} }),
      ),
    ),
  );
  const result = new Map<CanonicalZone, string>();
  upserted.forEach((z, i) => result.set(CANONICAL_ZONES[i], z.id));
  console.log(`  ${result.size} canonical zones ready (${CANONICAL_ZONES.join(', ')})`);
  return result;
}

async function fetchAirtableRecords(tableId: string): Promise<Airtable.Record<Airtable.FieldSet>[]> {
  const records: Airtable.Record<Airtable.FieldSet>[] = [];
  await airtable(tableId)
    .select({ pageSize: 100 })
    .eachPage((page, next) => {
      records.push(...page);
      next();
    });
  return records;
}

async function syncCleaners(zoneIds: Map<CanonicalZone, string>) {
  console.log('Syncing cleaners...');
  const records = await fetchAirtableRecords(AIRTABLE_TABLE_CLEANERS!);
  console.log(`  fetched ${records.length} cleaner records from Airtable`);

  let zoneLinks = 0;

  const upserts = await processInChunks<Airtable.Record<Airtable.FieldSet>, number>(records, APT_CHUNK_SIZE, async (rec) => {
    const f = rec.fields;
    const name = toStr(f['Nome']);
    if (!name) {
      warn(`cleaner ${rec.id} has no Nome — skipped`);
      return 0;
    }
    const phone = toStr(f['Cellulare']);
    const cleanerGroup = toStr(f['Gruppo']);

    // Verifica se il cleaner esiste già: solo per i nuovi generiamo un PIN.
    // Per gli esistenti il sync NON deve mai toccare il PIN.
    const existing = await withRetry(`cleaner:find:${name}`, () =>
      prisma.cleaner.findUnique({
        where: { airtableId: rec.id },
        select: { id: true, pin: true },
      }),
    );

    let pinForCreate: string | null = null;
    if (!existing) {
      pinForCreate = await generateUniqueCleanerPin();
      logger.info({ event: 'cleaner.pin.generated', name, pin: pinForCreate });
    }

    const cleaner = await withRetry(`cleaner:${name}`, () =>
      prisma.cleaner.upsert({
        where: { airtableId: rec.id },
        create: {
          airtableId: rec.id,
          name,
          phone,
          cleanerGroup,
          active: true,
          pin: pinForCreate,
        },
        update: { name, phone, cleanerGroup, active: true },
      }),
    );

    // Per coerenza: cancella tutti i CleanerZone esistenti per questo cleaner,
    // poi ricrea solo quelli effettivamente checkati. Più semplice e robusto
    // di "upsert + cleanup del notIn".
    await withRetry(`cleanerZone:reset:${name}`, () =>
      prisma.cleanerZone.deleteMany({ where: { cleanerId: cleaner.id } }),
    );

    const checkedZoneIds: string[] = [];
    for (const col of CLEANER_ZONE_COLUMNS) {
      if (f[col.airtableCol] === true) {
        const zoneId = zoneIds.get(col.canonical);
        if (!zoneId) {
          warn(`cleaner ${name}: zona canonica "${col.canonical}" non in DB`);
          continue;
        }
        checkedZoneIds.push(zoneId);
      }
    }

    await Promise.all(
      checkedZoneIds.map((zoneId) =>
        withRetry(`cleanerZone:${name}:${zoneId}`, () =>
          prisma.cleanerZone.create({
            data: { cleanerId: cleaner.id, zoneId },
          }),
        ),
      ),
    );

    zoneLinks += checkedZoneIds.length;
    return 1;
  });

  const upsertCount = upserts.reduce((a, b) => a + b, 0);
  console.log(`  upserted ${upsertCount} cleaners, ${zoneLinks} cleaner-zone links`);
  return { cleaners: upsertCount, cleanerZones: zoneLinks };
}

async function upsertHosts(records: Airtable.Record<Airtable.FieldSet>[]): Promise<Map<string, string>> {
  const bySlug = new Map<string, { name: string; email: string | null; phone: string | null }>();
  for (const rec of records) {
    const f = rec.fields;
    const cliente = toStr(f['Cliente']);
    if (!cliente) continue;
    const slug = slugify(cliente);
    if (!bySlug.has(slug)) {
      bySlug.set(slug, {
        name: cliente,
        email: toStr(f['Email']),
        phone: toStr(f['Telefono']),
      });
    }
  }

  const slugList = Array.from(bySlug.keys());
  const hostIdBySlug = new Map<string, string>();

  await processInChunks(slugList, APT_CHUNK_SIZE, async (slug) => {
    const data = bySlug.get(slug)!;
    const airtableId = `host:${slug}`;
    const host = await withRetry(`host:${slug}`, () =>
      prisma.host.upsert({
        where: { airtableId },
        create: { airtableId, name: data.name, email: data.email, phone: data.phone },
        update: { name: data.name, email: data.email, phone: data.phone },
      }),
    );
    hostIdBySlug.set(slug, host.id);
  });

  return hostIdBySlug;
}

async function syncApartments(zoneIds: Map<CanonicalZone, string>) {
  console.log('Syncing apartments + hosts...');
  const records = await fetchAirtableRecords(AIRTABLE_TABLE_APARTMENTS!);
  console.log(`  fetched ${records.length} apartment records from Airtable`);

  const hostIdBySlug = await upsertHosts(records);
  console.log(`  upserted ${hostIdBySlug.size} hosts`);

  let aptUpserts = 0;
  let kitUpserts = 0;
  let icalUpserts = 0;
  let done = 0;

  await processInChunks(records, APT_CHUNK_SIZE, async (rec) => {
    const f = rec.fields;
    const indirizzo = toStr(f['Indirizzo']);
    const cliente = toStr(f['Cliente']);

    if (!indirizzo) {
      warn(`apartment ${rec.id} has no Indirizzo — skipped`);
      return;
    }
    if (!cliente) {
      warn(`apartment ${rec.id} (${indirizzo}) has no Cliente — skipped`);
      return;
    }

    const hostId = hostIdBySlug.get(slugify(cliente));
    if (!hostId) {
      warn(`apartment "${indirizzo}" host upsert missing — skipped`);
      return;
    }

    const kit = new Map<LinenType, number>();
    for (const { airtable, linenType } of KIT_COLUMNS) {
      const q = toInt(f[airtable]);
      if (q > 0) kit.set(linenType, q);
    }
    const maxGuests = computeMaxGuests(kit);

    const bnbCode = toStr(f['BnB']);
    const cleanerNotes = toStr(f['Note']);
    const cleanLinenLocation = toStr(f['Biancheria Pulita Posizione']);
    const dirtyLinenLocation = toStr(f['Biancheria Sporca Posizione']);
    const rawZona = toStr(f['Zona']);
    const canonical = canonicalizeZone(rawZona);
    let zoneId: string | null = null;
    if (rawZona && !canonical) {
      warn(`apt "${indirizzo}" (${rec.id}): zona "${rawZona}" non riconosciuta, lasciata senza zona`);
      unknownZoneCount++;
      aptWithoutZoneCount++;
    } else if (canonical) {
      const zid = zoneIds.get(canonical);
      if (!zid) {
        warn(`apt "${indirizzo}": zona canonica "${canonical}" non in DB`);
        aptWithoutZoneCount++;
      } else {
        zoneId = zid;
        aptWithZoneCount++;
      }
    } else {
      aptWithoutZoneCount++;
    }

    const existing = await withRetry(`apt:find:${indirizzo}`, () =>
      prisma.apartment.findUnique({
        where: { airtableId: rec.id },
        select: { name: true, latitude: true },
      }),
    );
    const needsGeocodeReset = !!existing && existing.latitude !== null && existing.name !== indirizzo;

    const apt = await withRetry(`apt:${indirizzo}`, () =>
      prisma.apartment.upsert({
        where: { airtableId: rec.id },
        create: {
          airtableId: rec.id,
          name: indirizzo,
          address: indirizzo,
          bnbCode,
          zoneId,
          maxGuests,
          hostId,
          cleanerNotes,
          cleanLinenLocation,
          dirtyLinenLocation,
          active: true,
        },
        update: {
          name: indirizzo,
          address: indirizzo,
          bnbCode,
          zoneId,
          maxGuests,
          hostId,
          cleanerNotes,
          cleanLinenLocation,
          dirtyLinenLocation,
          active: true,
          ...(needsGeocodeReset
            ? {
                latitude: null,
                longitude: null,
                geocodeStatus: GeocodeStatus.PENDING,
              }
            : {}),
        },
      }),
    );
    aptUpserts++;

    // Auto-geocoding: se l'apt è PENDING e senza coordinate, lancia un
    // geocoding non bloccante. La serializzazione 1.1s è interna al
    // modulo lib/geocoding.ts, quindi più chiamate parallele si
    // accodano automaticamente.
    const fresh = await withRetry(`apt:postsync:${indirizzo}`, () =>
      prisma.apartment.findUnique({
        where: { id: apt.id },
        select: {
          id: true,
          name: true,
          latitude: true,
          longitude: true,
          geocodeStatus: true,
        },
      }),
    );
    if (
      fresh &&
      fresh.latitude === null &&
      fresh.longitude === null &&
      fresh.geocodeStatus === GeocodeStatus.PENDING
    ) {
      const cityForGeocode = zoneNameToBBoxKey(canonical);
      void geocodeAddress({ address: fresh.name, city: cityForGeocode })
        .then(async (result) => {
          if (result.status === 'OK') {
            await prisma.apartment.update({
              where: { id: fresh.id },
              data: {
                latitude: result.latitude,
                longitude: result.longitude,
                geocodeStatus: GeocodeStatus.OK,
              },
            });
            logger.info({
              event: 'sync.geocode.ok',
              apt: fresh.name,
              lat: result.latitude,
              lon: result.longitude,
            });
          } else if (result.status === 'NEEDS_REVIEW') {
            await prisma.apartment.update({
              where: { id: fresh.id },
              data: {
                latitude: result.latitude,
                longitude: result.longitude,
                geocodeStatus: GeocodeStatus.NEEDS_REVIEW,
              },
            });
            logger.warn({
              event: 'sync.geocode.needs_review',
              apt: fresh.name,
              reason: result.reason,
            });
          } else {
            await prisma.apartment.update({
              where: { id: fresh.id },
              data: { geocodeStatus: GeocodeStatus.FAILED },
            });
            logger.warn({
              event: 'sync.geocode.failed',
              apt: fresh.name,
              reason: result.reason,
            });
          }
        })
        .catch((err) => {
          logger.warn({
            event: 'sync.geocode.error',
            apt: fresh.name,
            error: err instanceof Error ? err.message : String(err),
          });
        });
    }

    const activeLinenTypes = Array.from(kit.keys());
    const icalActive: Array<{ source: IcalSource; url: string }> = [];
    for (const { airtable, source } of ICAL_COLUMNS) {
      const url = toStr(f[airtable]);
      if (url) icalActive.push({ source, url });
    }
    const activeSources = icalActive.map((i) => i.source);

    const ops: Prisma.PrismaPromise<unknown>[] = [];
    for (const [linenType, qty] of kit) {
      ops.push(
        prisma.kitItem.upsert({
          where: { apartmentId_linenType: { apartmentId: apt.id, linenType } },
          create: { apartmentId: apt.id, linenType, quantity: qty },
          update: { quantity: qty },
        }),
        // LinenStock NOT synced from Airtable (operational state, managed by bots)
      );
    }
    for (const { source, url } of icalActive) {
      ops.push(
        prisma.icalUrl.upsert({
          where: { apartmentId_source: { apartmentId: apt.id, source } },
          create: { apartmentId: apt.id, source, url, active: true },
          update: { url, active: true },
        }),
      );
    }
    ops.push(
      prisma.kitItem.deleteMany({
        where: {
          apartmentId: apt.id,
          ...(activeLinenTypes.length > 0 ? { linenType: { notIn: activeLinenTypes } } : {}),
        },
      }),
      // LinenStock cleanup disabled: stock is operational state managed by bots
      prisma.icalUrl.deleteMany({
        where: {
          apartmentId: apt.id,
          ...(activeSources.length > 0 ? { source: { notIn: activeSources } } : {}),
        },
      }),
    );

    await withRetry(`apt:tx:${indirizzo}`, () => prisma.$transaction(ops));
    kitUpserts += kit.size;
    icalUpserts += icalActive.length;

    done++;
    if (done % 25 === 0) console.log(`  ...${done}/${records.length} apartments processed`);
  });

  console.log(`  upserted ${aptUpserts} apartments, ${kitUpserts} kit items, ${icalUpserts} ical urls`);
  return { hosts: hostIdBySlug.size, apartments: aptUpserts, kitItems: kitUpserts, icalUrls: icalUpserts };
}

const INVENTARIO_LABEL_TO_LINEN: Record<string, LinenType> = {
  "Lenzuolo matrimoniale": LinenType.LENZUOLO_MATRIMONIALE,
  "Lenzuolo francese": LinenType.LENZUOLO_FRANCESE,
  "Lenzuolo singolo": LinenType.LENZUOLO_SINGOLO,
  Federa: LinenType.FEDERA,
  "Copripiumino matrimoniale": LinenType.COPRIPIUMINO_MATRIMONIALE,
  "Copripiumino singolo": LinenType.COPRIPIUMINO_SINGOLO,
  "Asciugamano doccia": LinenType.ASCIUGAMANO_DOCCIA,
  "Asciugamano viso": LinenType.ASCIUGAMANO_VISO,
  "Asciugamano viso piccolo": LinenType.ASCIUGAMANO_VISO_PICCOLO,
  "Asciugamano bidet": LinenType.ASCIUGAMANO_BIDET,
  Scendibagno: LinenType.SCENDIBAGNO,
  "Torcione cucina": LinenType.TORCIONE_CUCINA,
  "Carta igienica": LinenType.CARTA_IGIENICA,
};

async function syncInventario() {
  const inventarioTable = process.env.AIRTABLE_TABLE_INVENTARIO;
  if (!inventarioTable) {
    warn("AIRTABLE_TABLE_INVENTARIO non configurato — skip sync Inventario");
    return;
  }
  console.log("Syncing Inventario...");
  const records = await fetchAirtableRecords(inventarioTable);
  console.log(`  fetched ${records.length} Inventario records`);

  let upserts = 0;
  for (const rec of records) {
    const f = rec.fields;
    const label = toStr(f["Nome"]);
    if (!label) {
      warn(`Inventario ${rec.id} senza Nome — skip`);
      continue;
    }
    const linenType = INVENTARIO_LABEL_TO_LINEN[label];
    if (!linenType) {
      warn(`Inventario ${rec.id} Nome "${label}" non riconosciuto — skip`);
      continue;
    }
    const total = toInt(f["Totale"]);
    const minThreshold = toInt(f["Soglia minima"]);
    await withRetry(`inventario:${linenType}`, () =>
      prisma.warehouseStock.upsert({
        where: { linenType },
        create: { airtableId: rec.id, linenType, total, minThreshold },
        update: { airtableId: rec.id, total, minThreshold },
      }),
    );
    upserts++;
  }
  console.log(`  upserted ${upserts} WarehouseStock entries`);
}

export async function runSync(): Promise<SyncResult> {
  warnings = [];
  unknownZoneCount = 0;
  aptWithZoneCount = 0;
  aptWithoutZoneCount = 0;
  const start = Date.now();
  console.log('=== Airtable → Postgres sync ===');
  console.log(`Base: ${AIRTABLE_BASE_ID}`);
  console.log(`Chunk size: ${APT_CHUNK_SIZE}`);
  console.log('LinenStock NOT synced from Airtable (operational state, managed by bots)');
  console.log('');

  const zoneIds = await syncZones();
  await syncCleaners(zoneIds);
  await syncApartments(zoneIds);
  await syncInventario();

  const counts: SyncCounts = {
    zones: await prisma.zone.count(),
    hosts: await prisma.host.count(),
    apartments: await prisma.apartment.count(),
    kitItems: await prisma.kitItem.count(),
    linenStock: await prisma.linenStock.count(),
    icalUrls: await prisma.icalUrl.count(),
    cleaners: await prisma.cleaner.count(),
    cleanerZones: await prisma.cleanerZone.count(),
  };

  const durationMs = Date.now() - start;
  console.log('');
  console.log('=== Sync complete ===');
  console.log(`Elapsed: ${(durationMs / 1000).toFixed(1)}s`);
  console.log('Final counts:');
  console.log(`  Zone:         ${counts.zones}`);
  console.log(`  Host:         ${counts.hosts}`);
  console.log(`  Apartment:    ${counts.apartments}`);
  console.log(`  KitItem:      ${counts.kitItems}`);
  console.log(`  LinenStock:   ${counts.linenStock}`);
  console.log(`  IcalUrl:      ${counts.icalUrls}`);
  console.log(`  Cleaner:      ${counts.cleaners}`);
  console.log(`  CleanerZone:  ${counts.cleanerZones}`);
  console.log('');
  console.log('Zone:');
  console.log(`  Apt con zona:        ${aptWithZoneCount}`);
  console.log(`  Apt senza zona:      ${aptWithoutZoneCount}`);
  console.log(`  Zone non riconosciute: ${unknownZoneCount}`);

  if (warnings.length > 0) {
    console.log('');
    console.log(`Warnings (${warnings.length}):`);
    for (const w of warnings) console.log(`  - ${w}`);
  } else {
    console.log('');
    console.log('No warnings.');
  }

  return { durationMs, counts, warnings: [...warnings] };
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  runSync()
    .catch((err) => {
      console.error('Sync failed:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
