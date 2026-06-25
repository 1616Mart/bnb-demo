/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * MINI-ENGINE per il mock Prisma (versione DEMO statica).
 *
 * Implementa il sottoinsieme dell'API Prisma usato dall'app
 * (findMany / findUnique / findFirst / count / groupBy / aggregate e le
 * mutation, queste ultime come no-op) interpretando where / orderBy /
 * select / include / take sui dati finti in memoria.
 *
 * Obiettivo: sostituire `@/lib/prisma` senza toccare pagine, query, componenti
 * o layout. L'interfaccia pubblica viene castata a `PrismaClient`, quindi i
 * call-site restano completamente type-safe e invariati.
 */
import { buildDataset, type Dataset } from "@/lib/mock/dataset"

type Rel = {
  kind: "one" | "many"
  model: string
  get: (row: any, ds: Dataset) => any
}

// Mappa modello Prisma -> chiave array nel dataset.
const ARRAY_KEY: Record<string, keyof Dataset> = {
  apartment: "apartments",
  host: "hosts",
  cleaner: "cleaners",
  cleanerZone: "cleanerZones",
  zone: "zones",
  alert: "alerts",
  booking: "bookings",
  cleaning: "cleanings",
  delivery: "deliveries",
  courier: "couriers",
  manager: "managers",
  warehouse: "warehouses",
  warehouseStock: "warehouseStock",
  kitItem: "kitItems",
  linenStock: "linenStock",
  customLinenItem: "customLinenItems",
  icalUrl: "icalUrls",
}

const RELATIONS: Record<string, Record<string, Rel>> = {
  apartment: {
    host: { kind: "one", model: "host", get: (r, ds) => ds.hosts.find((x) => x.id === r.hostId) ?? null },
    zone: { kind: "one", model: "zone", get: (r, ds) => (r.zoneId ? ds.zones.find((x) => x.id === r.zoneId) ?? null : null) },
    kit: { kind: "many", model: "kitItem", get: (r, ds) => ds.kitItems.filter((x) => x.apartmentId === r.id) },
    customLinenItems: { kind: "many", model: "customLinenItem", get: (r, ds) => ds.customLinenItems.filter((x) => x.apartmentId === r.id) },
    icalUrls: { kind: "many", model: "icalUrl", get: (r, ds) => ds.icalUrls.filter((x) => x.apartmentId === r.id) },
    bookings: { kind: "many", model: "booking", get: (r, ds) => ds.bookings.filter((x) => x.apartmentId === r.id) },
    cleanings: { kind: "many", model: "cleaning", get: (r, ds) => ds.cleanings.filter((x) => x.apartmentId === r.id) },
    deliveries: { kind: "many", model: "delivery", get: (r, ds) => ds.deliveries.filter((x) => x.apartmentId === r.id) },
    stockItems: { kind: "many", model: "linenStock", get: (r, ds) => ds.linenStock.filter((x) => x.apartmentId === r.id) },
  },
  host: {
    apartments: { kind: "many", model: "apartment", get: (r, ds) => ds.apartments.filter((x) => x.hostId === r.id) },
  },
  zone: {
    apartments: { kind: "many", model: "apartment", get: (r, ds) => ds.apartments.filter((x) => x.zoneId === r.id) },
    cleaners: { kind: "many", model: "cleanerZone", get: (r, ds) => ds.cleanerZones.filter((x) => x.zoneId === r.id) },
  },
  cleaner: {
    zones: { kind: "many", model: "cleanerZone", get: (r, ds) => ds.cleanerZones.filter((x) => x.cleanerId === r.id) },
    cleanings: { kind: "many", model: "cleaning", get: (r, ds) => ds.cleanings.filter((x) => x.cleanerId === r.id) },
  },
  cleanerZone: {
    zone: { kind: "one", model: "zone", get: (r, ds) => ds.zones.find((x) => x.id === r.zoneId) ?? null },
    cleaner: { kind: "one", model: "cleaner", get: (r, ds) => ds.cleaners.find((x) => x.id === r.cleanerId) ?? null },
  },
  cleaning: {
    apartment: { kind: "one", model: "apartment", get: (r, ds) => ds.apartments.find((x) => x.id === r.apartmentId) ?? null },
    cleaner: { kind: "one", model: "cleaner", get: (r, ds) => (r.cleanerId ? ds.cleaners.find((x) => x.id === r.cleanerId) ?? null : null) },
    booking: { kind: "one", model: "booking", get: (r, ds) => (r.bookingId ? ds.bookings.find((x) => x.id === r.bookingId) ?? null : null) },
  },
  booking: {
    apartment: { kind: "one", model: "apartment", get: (r, ds) => ds.apartments.find((x) => x.id === r.apartmentId) ?? null },
  },
  delivery: {
    apartment: { kind: "one", model: "apartment", get: (r, ds) => ds.apartments.find((x) => x.id === r.apartmentId) ?? null },
    courier: { kind: "one", model: "courier", get: (r, ds) => (r.courierId ? ds.couriers.find((x) => x.id === r.courierId) ?? null : null) },
    warehouse: { kind: "one", model: "warehouse", get: (r, ds) => (r.warehouseId ? ds.warehouses.find((x) => x.id === r.warehouseId) ?? null : null) },
  },
}

// ===== WHERE =====
const num = (v: any) => (v instanceof Date ? v.getTime() : v)

function eq(a: any, b: any): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
  return a === b
}

function matchValue(value: any, cond: any): boolean {
  if (cond === null || cond === undefined) return value === null || value === undefined
  if (cond instanceof Date) return eq(value, cond)
  if (typeof cond !== "object") return value === cond
  for (const [op, operand] of Object.entries(cond)) {
    switch (op) {
      case "equals": if (!eq(value, operand)) return false; break
      case "not": if (eq(value, operand)) return false; break
      case "in": if (!Array.isArray(operand) || !operand.some((o) => eq(value, o))) return false; break
      case "notIn": if (Array.isArray(operand) && operand.some((o) => eq(value, o))) return false; break
      case "gt": if (!(num(value) > num(operand))) return false; break
      case "gte": if (!(num(value) >= num(operand))) return false; break
      case "lt": if (!(num(value) < num(operand))) return false; break
      case "lte": if (!(num(value) <= num(operand))) return false; break
      case "contains": if (!String(value ?? "").toLowerCase().includes(String(operand).toLowerCase())) return false; break
      default: break
    }
  }
  return true
}

function matchWhere(row: any, where: any): boolean {
  if (!where) return true
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue
    if (key === "AND") {
      const arr = Array.isArray(cond) ? cond : [cond]
      if (!arr.every((w) => matchWhere(row, w))) return false
    } else if (key === "OR") {
      const arr = Array.isArray(cond) ? cond : [cond]
      if (arr.length > 0 && !arr.some((w) => matchWhere(row, w))) return false
    } else if (key === "NOT") {
      const arr = Array.isArray(cond) ? cond : [cond]
      if (arr.some((w) => matchWhere(row, w))) return false
    } else if (!matchValue(row[key], cond)) {
      return false
    }
  }
  return true
}

// ===== ORDER BY =====
function compareValues(a: any, b: any): number {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  if (typeof a === "boolean" || typeof b === "boolean") return (a ? 1 : 0) - (b ? 1 : 0)
  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b), "it")
}

function compareNullable(av: any, bv: any, dir: string, nulls: string): number {
  const an = av == null
  const bn = bv == null
  if (an && bn) return 0
  if (an) return nulls === "first" ? -1 : 1
  if (bn) return nulls === "first" ? 1 : -1
  return compareValues(av, bv) * (dir === "desc" ? -1 : 1)
}

function compareRows(a: any, b: any, orderBy: any, modelName: string, ds: Dataset): number {
  const clauses = Array.isArray(orderBy) ? orderBy : [orderBy]
  for (const clause of clauses) {
    if (!clause) continue
    const entry = Object.entries(clause)[0]
    if (!entry) continue
    const [field, dirRaw] = entry
    if (dirRaw && typeof dirRaw === "object" && "sort" in (dirRaw as any)) {
      const c = compareNullable(a[field], b[field], (dirRaw as any).sort, (dirRaw as any).nulls)
      if (c !== 0) return c
    } else if (dirRaw && typeof dirRaw === "object") {
      const innerEntry = Object.entries(dirRaw as any)[0]
      if (!innerEntry) continue
      const [innerField, innerDir] = innerEntry
      const rel = RELATIONS[modelName]?.[field]
      const ar = rel ? rel.get(a, ds) : null
      const br = rel ? rel.get(b, ds) : null
      const c = compareValues(ar ? ar[innerField] : null, br ? br[innerField] : null) * (innerDir === "desc" ? -1 : 1)
      if (c !== 0) return c
    } else {
      const c = compareValues(a[field], b[field]) * (dirRaw === "desc" ? -1 : 1)
      if (c !== 0) return c
    }
  }
  return 0
}

// ===== PROJECTION (select / include / _count) =====
const shallow = (row: any) => ({ ...row })

function computeCount(modelName: string, row: any, countSelect: any, ds: Dataset): any {
  const out: any = {}
  for (const [rel, want] of Object.entries(countSelect ?? {})) {
    if (!want) continue
    const r = RELATIONS[modelName]?.[rel]
    out[rel] = r ? (r.get(row, ds) || []).length : 0
  }
  return out
}

function applyTake<T>(arr: T[], take: number): T[] {
  if (take >= 0) return arr.slice(0, take)
  return arr.slice(take)
}

function projectRelation(parentModel: string, relName: string, parentRow: any, opt: any, ds: Dataset): any {
  const rel = RELATIONS[parentModel]?.[relName]
  if (!rel) return undefined
  const resolved = rel.get(parentRow, ds)
  if (rel.kind === "one") {
    if (!resolved) return null
    if (opt === true || opt == null) return shallow(resolved)
    return project(rel.model, resolved, opt, ds)
  }
  let arr: any[] = resolved || []
  if (opt && typeof opt === "object") {
    if (opt.where) arr = arr.filter((r) => matchWhere(r, opt.where))
    if (opt.orderBy) arr = [...arr].sort((a, b) => compareRows(a, b, opt.orderBy, rel.model, ds))
    if (typeof opt.take === "number") arr = applyTake(arr, opt.take)
  }
  return arr.map((r) => (opt === true || opt == null ? shallow(r) : project(rel.model, r, opt, ds)))
}

function project(modelName: string, row: any, opt: any, ds: Dataset): any {
  if (!opt) return shallow(row)
  if (opt.select) {
    const out: any = {}
    for (const [key, want] of Object.entries(opt.select)) {
      if (!want) continue
      if (key === "_count") {
        out._count = computeCount(modelName, row, (want as any).select ?? want, ds)
        continue
      }
      if (RELATIONS[modelName]?.[key]) {
        out[key] = projectRelation(modelName, key, row, want, ds)
      } else {
        out[key] = row[key]
      }
    }
    return out
  }
  const out: any = shallow(row)
  if (opt.include) {
    for (const [key, want] of Object.entries(opt.include)) {
      if (!want) continue
      if (key === "_count") {
        out._count = computeCount(modelName, row, (want as any).select ?? want, ds)
        continue
      }
      out[key] = projectRelation(modelName, key, row, want, ds)
    }
  }
  return out
}

// ===== MODEL DELEGATE =====
let seq = 0
const genId = (model: string) => `demo-${model}-${(seq += 1)}`

function flattenData(data: any): any {
  // Toglie eventuali create/connect annidati: in DEMO le scritture sono no-op.
  const out: any = {}
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v && typeof v === "object" && !(v instanceof Date) && ("create" in (v as any) || "connect" in (v as any) || "deleteMany" in (v as any) || "upsert" in (v as any))) {
      continue
    }
    out[k] = v
  }
  return out
}

function makeModel(modelName: string) {
  const key = ARRAY_KEY[modelName]
  const all = () => buildDataset()[key] as any[]

  return {
    findMany: async (args: any = {}) => {
      let rows = all()
      if (args.where) rows = rows.filter((r) => matchWhere(r, args.where))
      if (args.orderBy) rows = [...rows].sort((a, b) => compareRows(a, b, args.orderBy, modelName, buildDataset()))
      if (typeof args.skip === "number") rows = rows.slice(args.skip)
      if (typeof args.take === "number") rows = applyTake(rows, args.take)
      const ds = buildDataset()
      return rows.map((r) => project(modelName, r, args, ds))
    },
    findUnique: async (args: any = {}) => {
      const ds = buildDataset()
      const row = (ds[key] as any[]).find((r) => matchWhere(r, args.where))
      return row ? project(modelName, row, args, ds) : null
    },
    findUniqueOrThrow: async (args: any = {}) => {
      const ds = buildDataset()
      const row = (ds[key] as any[]).find((r) => matchWhere(r, args.where))
      if (!row) throw new Error("Record non trovato (demo)")
      return project(modelName, row, args, ds)
    },
    findFirst: async (args: any = {}) => {
      const ds = buildDataset()
      let rows = ds[key] as any[]
      if (args.where) rows = rows.filter((r) => matchWhere(r, args.where))
      if (args.orderBy) rows = [...rows].sort((a, b) => compareRows(a, b, args.orderBy, modelName, ds))
      const row = rows[0]
      return row ? project(modelName, row, args, ds) : null
    },
    count: async (args: any = {}) => {
      let rows = all()
      if (args?.where) rows = rows.filter((r) => matchWhere(r, args.where))
      return rows.length
    },
    aggregate: async (args: any = {}) => {
      let rows = all()
      if (args?.where) rows = rows.filter((r) => matchWhere(r, args.where))
      const out: any = {}
      if (args._sum) {
        out._sum = {}
        for (const f of Object.keys(args._sum)) out._sum[f] = rows.reduce((s, x) => s + (x[f] || 0), 0)
      }
      if (args._count) out._count = rows.length
      return out
    },
    groupBy: async (args: any = {}) => {
      let rows = all()
      if (args.where) rows = rows.filter((r) => matchWhere(r, args.where))
      const by: string[] = args.by ?? []
      const groups = new Map<string, any[]>()
      for (const r of rows) {
        const gk = by.map((f) => String(r[f])).join("|||")
        if (!groups.has(gk)) groups.set(gk, [])
        groups.get(gk)!.push(r)
      }
      const out: any[] = []
      for (const grp of groups.values()) {
        const item: any = {}
        by.forEach((f) => (item[f] = grp[0][f]))
        if (args._sum) {
          item._sum = {}
          for (const f of Object.keys(args._sum)) item._sum[f] = grp.reduce((s, x) => s + (x[f] || 0), 0)
        }
        if (args._count) item._count = grp.length
        out.push(item)
      }
      return out
    },
    // ===== MUTATION: no-op in DEMO (i bottoni mostrano un toast lato client) =====
    create: async (args: any = {}) => ({ id: genId(modelName), ...flattenData(args.data) }),
    createMany: async (args: any = {}) => ({ count: Array.isArray(args.data) ? args.data.length : 0 }),
    update: async (args: any = {}) => ({ id: args.where?.id ?? genId(modelName), ...flattenData(args.data) }),
    updateMany: async () => ({ count: 0 }),
    upsert: async (args: any = {}) => ({ id: args.where?.id ?? genId(modelName), ...flattenData(args.update ?? args.create) }),
    delete: async (args: any = {}) => ({ id: args.where?.id ?? genId(modelName) }),
    deleteMany: async () => ({ count: 0 }),
  }
}

export function createMockPrisma(): any {
  const client: any = {}
  for (const modelName of Object.keys(ARRAY_KEY)) {
    client[modelName] = makeModel(modelName)
  }
  client.$transaction = async (arg: any) => {
    if (typeof arg === "function") return arg(client)
    return Promise.all(arg ?? [])
  }
  client.$connect = async () => {}
  client.$disconnect = async () => {}
  client.$queryRaw = async () => []
  client.$executeRaw = async () => 0
  return client
}
