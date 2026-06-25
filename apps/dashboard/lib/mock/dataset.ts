/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * DATI MOCK CENTRALIZZATI — versione DEMO statica.
 *
 * Questo file contiene dati finti ma realistici (in italiano) per OGNI entità
 * del progetto: clienti/host, appartamenti, zone, cleaner, corrieri, manager,
 * magazzino, prenotazioni, pulizie, consegne, biancheria e alert.
 *
 * Le date sono calcolate in modo deterministico rispetto a "oggi" così che le
 * viste basate sul tempo (Calendario, Domani, Consegne, Alert) risultino sempre
 * popolate e coerenti, senza dipendere da un database reale.
 *
 * Nessun dato sensibile, nessuna chiave, nessuna connessione esterna.
 */
import {
  romeDateString,
  romeMidnightUtc,
  tomorrowRomeWindow,
} from "@/lib/rome-tz"

const DAY_MS = 24 * 60 * 60 * 1000

export const LINEN_TYPES = [
  "LENZUOLO_SINGOLO",
  "LENZUOLO_MATRIMONIALE",
  "LENZUOLO_FRANCESE",
  "FEDERA",
  "COPRIPIUMINO_SINGOLO",
  "COPRIPIUMINO_MATRIMONIALE",
  "ASCIUGAMANO_DOCCIA",
  "ASCIUGAMANO_VISO",
  "ASCIUGAMANO_VISO_PICCOLO",
  "ASCIUGAMANO_BIDET",
  "SCENDIBAGNO",
  "TORCIONE_CUCINA",
  "CARTA_IGIENICA",
] as const

const KIT_TYPES = [
  "LENZUOLO_MATRIMONIALE",
  "FEDERA",
  "COPRIPIUMINO_MATRIMONIALE",
  "ASCIUGAMANO_DOCCIA",
  "ASCIUGAMANO_VISO",
  "ASCIUGAMANO_BIDET",
  "SCENDIBAGNO",
  "TORCIONE_CUCINA",
  "CARTA_IGIENICA",
] as const

const SOURCES = ["BOOKING", "AIRBNB", "GUESTY"] as const

export type Dataset = ReturnType<typeof buildDataset>

/**
 * Costruisce l'intero dataset mock. Viene ricostruito ad ogni chiamata (è
 * economico) usando `now` per ancorare le date relative, così "domani" resta
 * sempre domani anche a distanza di settimane.
 */
export function buildDataset(now: Date = new Date()) {
  const tw = tomorrowRomeWindow(now)
  const [ty, tm, td] = romeDateString(now).split("-").map(Number)
  const today = romeMidnightUtc(ty, tm, td)

  const at = (base: Date, days: number, hh = 0, mm = 0) =>
    new Date(base.getTime() + days * DAY_MS + (hh * 60 + mm) * 60 * 1000)
  const tomorrowAt = (hh: number, mm = 0) =>
    new Date(tw.start.getTime() + (hh * 60 + mm) * 60 * 1000)
  const src = (n: number) => SOURCES[((n % 3) + 3) % 3]

  // ===== ZONE (le 10 zone fisse) =====
  const zones = [
    { id: "zone-01", name: "Centro Storico", createdAt: at(today, -300) },
    { id: "zone-02", name: "Trastevere", createdAt: at(today, -300) },
    { id: "zone-03", name: "Prati", createdAt: at(today, -300) },
    { id: "zone-04", name: "Monti", createdAt: at(today, -300) },
    { id: "zone-05", name: "Testaccio", createdAt: at(today, -300) },
    { id: "zone-06", name: "San Giovanni", createdAt: at(today, -300) },
    { id: "zone-07", name: "Esquilino", createdAt: at(today, -300) },
    { id: "zone-08", name: "Ostiense", createdAt: at(today, -300) },
    { id: "zone-09", name: "Pigneto", createdAt: at(today, -300) },
    { id: "zone-10", name: "Trieste", createdAt: at(today, -300) },
  ]

  // ===== HOST / CLIENTI =====
  const hosts = [
    { id: "host-01", airtableId: "recHost01", name: "Marco Rossi", email: "marco.rossi@email.it", phone: "+39 333 1234567", notes: null, pin: "4821", telegramChatId: "tg-host-01", createdAt: at(today, -250), updatedAt: at(today, -10) },
    { id: "host-02", airtableId: "recHost02", name: "Giulia Bianchi", email: "giulia.bianchi@email.it", phone: "+39 334 2345678", notes: null, pin: "7314", telegramChatId: null, createdAt: at(today, -240), updatedAt: at(today, -8) },
    { id: "host-03", airtableId: "recHost03", name: "Roma Suites SRL", email: "info@romasuites.it", phone: "+39 06 45678901", notes: "Cliente business, 4 immobili in centro.", pin: "1102", telegramChatId: "tg-host-03", createdAt: at(today, -230), updatedAt: at(today, -5) },
    { id: "host-04", airtableId: "recHost04", name: "Andrea Conti", email: "andrea.conti@email.it", phone: "+39 335 3456789", notes: null, pin: "5567", telegramChatId: null, createdAt: at(today, -210), updatedAt: at(today, -20) },
    { id: "host-05", airtableId: "recHost05", name: "Francesca Marino", email: "f.marino@email.it", phone: "+39 336 4567890", notes: null, pin: "8890", telegramChatId: "tg-host-05", createdAt: at(today, -190), updatedAt: at(today, -3) },
    { id: "host-06", airtableId: "recHost06", name: "Luca Ferrari", email: "luca.ferrari@email.it", phone: "+39 337 5678901", notes: null, pin: "2245", telegramChatId: null, createdAt: at(today, -160), updatedAt: at(today, -2) },
    { id: "host-07", airtableId: "recHost07", name: "Casa Bernini di Elena Costa", email: "elena.costa@email.it", phone: "+39 338 6789012", notes: null, pin: "9981", telegramChatId: null, createdAt: at(today, -120), updatedAt: at(today, -1) },
  ]

  // ===== APPARTAMENTI / IMMOBILI =====
  const aptSeed = [
    { id: "apt-01", name: "Attico Trastevere", hostId: "host-02", zoneId: "zone-02", address: "Via della Lungaretta 12, Roma", bnbCode: "BNB-101", maxGuests: 4, lat: 41.889, lng: 12.469, priority: 1, inPerson: false },
    { id: "apt-02", name: "Suite Colosseo", hostId: "host-01", zoneId: "zone-04", address: "Via dei Serpenti 45, Roma", bnbCode: "BNB-102", maxGuests: 2, lat: 41.8925, lng: 12.4923, priority: 2, inPerson: false },
    { id: "apt-03", name: "Loft Monti", hostId: "host-01", zoneId: "zone-04", address: "Via Panisperna 88, Roma", bnbCode: "BNB-103", maxGuests: 3, lat: 41.8957, lng: 12.4905, priority: 3, inPerson: false },
    { id: "apt-04", name: "Casa Navona", hostId: "host-03", zoneId: "zone-01", address: "Via dei Coronari 22, Roma", bnbCode: "BNB-104", maxGuests: 4, lat: 41.9009, lng: 12.4712, priority: 4, inPerson: false },
    { id: "apt-05", name: "Bilocale Pantheon", hostId: "host-03", zoneId: "zone-01", address: "Via della Maddalena 5, Roma", bnbCode: "BNB-105", maxGuests: 2, lat: 41.8992, lng: 12.4768, priority: 5, inPerson: false },
    { id: "apt-06", name: "Terrazza San Pietro", hostId: "host-04", zoneId: "zone-03", address: "Via Cola di Rienzo 110, Roma", bnbCode: "BNB-106", maxGuests: 5, lat: 41.9075, lng: 12.4625, priority: 6, inPerson: true },
    { id: "apt-07", name: "Appartamento Prati", hostId: "host-04", zoneId: "zone-03", address: "Via Ottaviano 30, Roma", bnbCode: "BNB-107", maxGuests: 3, lat: 41.9095, lng: 12.4575, priority: 7, inPerson: false },
    { id: "apt-08", name: "Dimora Testaccio", hostId: "host-05", zoneId: "zone-05", address: "Via Marmorata 75, Roma", bnbCode: "BNB-108", maxGuests: 4, lat: 41.8782, lng: 12.476, priority: 8, inPerson: false },
    { id: "apt-09", name: "Studio Ostiense", hostId: "host-05", zoneId: "zone-08", address: "Via Ostiense 145, Roma", bnbCode: "BNB-109", maxGuests: 2, lat: 41.8625, lng: 12.4805, priority: 9, inPerson: false },
    { id: "apt-10", name: "Casa San Giovanni", hostId: "host-06", zoneId: "zone-06", address: "Via Appia Nuova 64, Roma", bnbCode: "BNB-110", maxGuests: 3, lat: 41.8835, lng: 12.5095, priority: 10, inPerson: false },
    { id: "apt-11", name: "Mansarda Esquilino", hostId: "host-06", zoneId: "zone-07", address: "Via Merulana 200, Roma", bnbCode: "BNB-111", maxGuests: 2, lat: 41.8945, lng: 12.504, priority: null, inPerson: false },
    { id: "apt-12", name: "Loft Pigneto", hostId: "host-07", zoneId: "zone-09", address: "Via del Pigneto 50, Roma", bnbCode: "BNB-112", maxGuests: 3, lat: 41.889, lng: 12.536, priority: null, inPerson: true },
    { id: "apt-13", name: "Appartamento Trieste", hostId: "host-07", zoneId: "zone-10", address: "Via Tagliamento 18, Roma", bnbCode: "BNB-113", maxGuests: 4, lat: 41.9215, lng: 12.506, priority: null, inPerson: false },
    { id: "apt-14", name: "Suite Trastevere Vista", hostId: "host-02", zoneId: "zone-02", address: "Vicolo del Cinque 8, Roma", bnbCode: "BNB-114", maxGuests: 2, lat: 41.8895, lng: 12.4675, priority: null, inPerson: false },
    { id: "apt-15", name: "Casa Centro Storico", hostId: "host-03", zoneId: "zone-01", address: "Via del Governo Vecchio 33, Roma", bnbCode: "BNB-115", maxGuests: 5, lat: 41.8985, lng: 12.4705, priority: null, inPerson: false },
    { id: "apt-16", name: "Bilocale Monti Charme", hostId: "host-01", zoneId: "zone-04", address: "Via del Boschetto 70, Roma", bnbCode: "BNB-116", maxGuests: 2, lat: 41.896, lng: 12.489, priority: null, inPerson: false },
  ]

  const apartments = aptSeed.map((a, i) => ({
    id: a.id,
    airtableId: `recApt${String(i + 1).padStart(2, "0")}`,
    name: a.name,
    address: a.address,
    bnbCode: a.bnbCode,
    zoneId: a.zoneId,
    maxGuests: a.maxGuests,
    hostId: a.hostId,
    cleanerNotes:
      i % 3 === 0
        ? "Citofonare al portiere. Lasciare le chiavi nella cassetta di sicurezza."
        : null,
    accessInfo:
      i % 2 === 0
        ? "Codice portone: 1948. Le chiavi sono nella keybox accanto all'ingresso (codice 7032)."
        : "Check-in con accoglienza dal vivo. Contattare l'host per orario.",
    cleanLinenLocation: "Armadio ingresso, ripiano alto",
    dirtyLinenLocation: "Sacco in bagno di servizio",
    priority: a.priority,
    requiresInPersonCheckIn: a.inPerson,
    inPersonCheckInNotes: a.inPerson
      ? "L'host effettua il check-in di persona per la consegna delle chiavi."
      : null,
    latitude: a.lat,
    longitude: a.lng,
    geocodeStatus: "OK",
    active: true,
    createdAt: at(today, -200 + i),
    updatedAt: at(today, -i),
  }))

  // ===== ICAL URLS =====
  const icalUrls: any[] = []
  apartments.forEach((a) => {
    icalUrls.push({
      id: `ical-${a.id}-b`,
      apartmentId: a.id,
      source: "BOOKING",
      url: `https://ical.booking.com/v1/export?t=${a.bnbCode.toLowerCase()}`,
      lastSyncedAt: at(today, 0, 6),
      lastEtag: "W/\"demo\"",
      active: true,
    })
    icalUrls.push({
      id: `ical-${a.id}-a`,
      apartmentId: a.id,
      source: "AIRBNB",
      url: `https://www.airbnb.it/calendar/ical/${a.bnbCode}.ics`,
      lastSyncedAt: at(today, 0, 6),
      lastEtag: null,
      active: true,
    })
  })

  // ===== KIT BIANCHERIA + STOCK + CUSTOM =====
  const kitItems: any[] = []
  const linenStock: any[] = []
  apartments.forEach((a) => {
    const g = a.maxGuests
    const qty: Record<string, number> = {
      LENZUOLO_MATRIMONIALE: Math.ceil(g / 2) + 1,
      FEDERA: g + 2,
      COPRIPIUMINO_MATRIMONIALE: Math.ceil(g / 2) + 1,
      ASCIUGAMANO_DOCCIA: g + 1,
      ASCIUGAMANO_VISO: g + 1,
      ASCIUGAMANO_BIDET: g,
      SCENDIBAGNO: 2,
      TORCIONE_CUCINA: 2,
      CARTA_IGIENICA: 4,
    }
    KIT_TYPES.forEach((t) => {
      kitItems.push({
        id: `kit-${a.id}-${t}`,
        apartmentId: a.id,
        linenType: t,
        quantity: qty[t],
      })
      linenStock.push({
        id: `stock-${a.id}-${t}`,
        apartmentId: a.id,
        linenType: t,
        quantity: Math.max(0, qty[t] - (a.id.endsWith("3") ? 2 : 1)),
        updatedAt: at(today, -2),
      })
    })
  })

  const customLinenItems: any[] = [
    { id: "custom-01", apartmentId: "apt-01", name: "Piumone invernale", quantity: 2, createdAt: at(today, -40) },
    { id: "custom-02", apartmentId: "apt-06", name: "Coperta plaid", quantity: 3, createdAt: at(today, -35) },
    { id: "custom-03", apartmentId: "apt-06", name: "Cuscino extra", quantity: 4, createdAt: at(today, -35) },
    { id: "custom-04", apartmentId: "apt-10", name: "Tovaglia tavolo", quantity: 2, createdAt: at(today, -30) },
  ]

  // ===== CLEANER + ZONE ASSEGNATE =====
  const cleanerSeed = [
    { id: "cleaner-01", name: "Maria Esposito", group: "Gruppo A", phone: "+39 340 1112233", pin: "1001", tg: true, active: true, zones: ["zone-02", "zone-01"] },
    { id: "cleaner-02", name: "Elena Popescu", group: "Gruppo A", phone: "+39 340 2223344", pin: "1002", tg: true, active: true, zones: ["zone-04", "zone-07"] },
    { id: "cleaner-03", name: "Ana Gheorghe", group: "Gruppo B", phone: "+39 340 3334455", pin: "1003", tg: false, active: true, zones: ["zone-03"] },
    { id: "cleaner-04", name: "Sara Russo", group: "Gruppo B", phone: "+39 340 4445566", pin: "1004", tg: true, active: true, zones: ["zone-05", "zone-08"] },
    { id: "cleaner-05", name: "Ioana Dumitru", group: "Gruppo A", phone: "+39 340 5556677", pin: "1005", tg: true, active: true, zones: ["zone-06", "zone-10"] },
    { id: "cleaner-06", name: "Carmen Lopez", group: "Gruppo B", phone: "+39 340 6667788", pin: "1006", tg: false, active: true, zones: ["zone-09"] },
    { id: "cleaner-07", name: "Lucia Ricci", group: "Gruppo A", phone: "+39 340 7778899", pin: "1007", tg: true, active: true, zones: ["zone-01", "zone-04"] },
    { id: "cleaner-08", name: "Daniela Moretti", group: "Gruppo B", phone: "+39 340 8889900", pin: "1008", tg: false, active: false, zones: [] },
  ]
  const cleaners = cleanerSeed.map((c, i) => ({
    id: c.id,
    airtableId: `recCln${String(i + 1).padStart(2, "0")}`,
    name: c.name,
    phone: c.phone,
    cleanerGroup: c.group,
    active: c.active,
    pin: c.pin,
    telegramChatId: c.tg ? `tg-${c.id}` : null,
    createdAt: at(today, -180 + i),
  }))
  const cleanerZones: any[] = []
  cleanerSeed.forEach((c) => {
    c.zones.forEach((z) => {
      cleanerZones.push({
        id: `cz-${c.id}-${z}`,
        cleanerId: c.id,
        zoneId: z,
      })
    })
  })
  const cleanerForZone = (zoneId: string | null): string | null => {
    if (!zoneId) return null
    const cz = cleanerZones.find((x) => x.zoneId === zoneId)
    return cz ? cz.cleanerId : null
  }

  // ===== CORRIERI =====
  const couriers = [
    { id: "courier-01", name: "Giuseppe Romano", phone: "+39 345 1010101", pin: "2001", telegramChatId: "tg-courier-01", active: true, createdAt: at(today, -150), updatedAt: at(today, -5) },
    { id: "courier-02", name: "Antonio Greco", phone: "+39 345 2020202", pin: "2002", telegramChatId: "tg-courier-02", active: true, createdAt: at(today, -140), updatedAt: at(today, -4) },
    { id: "courier-03", name: "Mohamed Hassan", phone: "+39 345 3030303", pin: "2003", telegramChatId: null, active: true, createdAt: at(today, -130), updatedAt: at(today, -3) },
    { id: "courier-04", name: "Paolo Gentile", phone: "+39 345 4040404", pin: "2004", telegramChatId: null, active: false, createdAt: at(today, -120), updatedAt: at(today, -30) },
  ]

  // ===== MANAGER =====
  const managers = [
    { id: "manager-01", name: "Davide Ricci", phone: "+39 348 1111111", pin: "3001", telegramChatId: "tg-manager-01", active: true, createdAt: at(today, -160), updatedAt: at(today, -6) },
    { id: "manager-02", name: "Chiara Galli", phone: "+39 348 2222222", pin: "3002", telegramChatId: null, active: true, createdAt: at(today, -150), updatedAt: at(today, -4) },
    { id: "manager-03", name: "Stefano Bruno", phone: "+39 348 3333333", pin: "3003", telegramChatId: null, active: false, createdAt: at(today, -140), updatedAt: at(today, -40) },
  ]

  // ===== MAGAZZINO (operatori) =====
  const warehouses = [
    { id: "warehouse-01", airtableId: "recWh01", name: "Roberto Fabbri", phone: "+39 349 1234567", pin: "4001", telegramChatId: "tg-wh-01", active: true, createdAt: at(today, -170), updatedAt: at(today, -7) },
    { id: "warehouse-02", airtableId: "recWh02", name: "Stefano Conti", phone: "+39 349 7654321", pin: "4002", telegramChatId: null, active: true, createdAt: at(today, -160), updatedAt: at(today, -2) },
  ]

  // ===== STOCK MAGAZZINO (uno per tipo biancheria) =====
  const warehouseStock = LINEN_TYPES.map((t, i) => {
    const total = 120 + i * 30
    const minThreshold = 60 + (i % 3) * 20
    const low = t === "ASCIUGAMANO_DOCCIA" || t === "FEDERA"
    return {
      id: `whs-${t}`,
      airtableId: `recWhs${String(i + 1).padStart(2, "0")}`,
      linenType: t,
      total: low ? Math.max(0, minThreshold - 25) : total,
      minThreshold,
      lastAlertSent: low ? at(today, -1, 8) : null,
      createdAt: at(today, -200),
      updatedAt: at(today, -1),
    }
  })

  // ===== PRENOTAZIONI =====
  const bookings: any[] = []
  apartments.forEach((a, i) => {
    const g = a.maxGuests
    const guests = Math.max(1, g - (i % 2))
    const specs = [
      { tag: "p1", ci: at(today, -28 + (i % 5), 15), co: at(today, -25 + (i % 5), 10), n: i },
      { tag: "p2", ci: at(today, -11 + (i % 6), 15), co: at(today, -8 + (i % 6), 10), n: i + 1 },
      { tag: "u1", ci: at(today, 3 + (i % 8), 15), co: at(today, 6 + (i % 8), 10), n: i + 2 },
      { tag: "u2", ci: at(today, 22 + (i % 15), 15), co: at(today, 26 + (i % 15), 10), n: i + 3 },
    ]
    specs.forEach((s) => {
      const cancelled = a.id === "apt-13" && s.tag === "p2"
      bookings.push({
        id: `bk-${a.id}-${s.tag}`,
        apartmentId: a.id,
        externalUid: `uid-${a.id}-${s.tag}`,
        source: src(s.n),
        checkIn: s.ci,
        checkOut: s.co,
        numGuests: guests,
        status: cancelled ? "CANCELLED" : "CONFIRMED",
        rawSummary: cancelled ? "CANCELLED - Reservation" : `Prenotazione ${src(s.n)}`,
        rawDescription: null,
        lastModified: at(today, -1),
        inPersonCheckInOverride: null,
        createdAt: at(today, -30),
        updatedAt: at(today, -1),
      })
    })
  })

  // ===== PULIZIE =====
  const cleanings: any[] = []
  apartments.forEach((a, i) => {
    // pulizia passata completata
    cleanings.push({
      id: `cln-${a.id}-c`,
      apartmentId: a.id,
      bookingId: null,
      cleanerId: cleanerForZone(a.zoneId),
      scheduledFor: at(today, -7 + (i % 5), 11),
      startedAt: at(today, -7 + (i % 5), 11),
      completedAt: at(today, -7 + (i % 5), 13),
      status: "COMPLETED",
      photoBathroomUrl: null,
      photoKitchenUrl: null,
      notes: null,
      createdAt: at(today, -10),
      updatedAt: at(today, -7),
    })
    // pulizia futura programmata
    cleanings.push({
      id: `cln-${a.id}-u`,
      apartmentId: a.id,
      bookingId: null,
      cleanerId: i % 4 === 0 ? null : cleanerForZone(a.zoneId),
      scheduledFor: at(today, 4 + (i % 9), 10),
      startedAt: null,
      completedAt: null,
      status: "SCHEDULED",
      photoBathroomUrl: null,
      photoKitchenUrl: null,
      notes: null,
      createdAt: at(today, -2),
      updatedAt: at(today, -2),
    })
  })
  // pulizie di DOMANI (cuore della pagina "Domani")
  const tomorrowTimes: Array<[number, number]> = [
    [9, 30], [10, 0], [10, 30], [11, 0], [11, 30], [12, 0], [12, 30],
  ]
  const tomorrowCleaners = ["cleaner-01", "cleaner-07", "cleaner-02", "cleaner-03", null, null, null]
  apartments.slice(0, 7).forEach((a, i) => {
    const [hh, mm] = tomorrowTimes[i]
    cleanings.push({
      id: `cln-tom-${i + 1}`,
      apartmentId: a.id,
      bookingId: null,
      cleanerId: tomorrowCleaners[i],
      scheduledFor: tomorrowAt(hh, mm),
      startedAt: null,
      completedAt: null,
      status: "SCHEDULED",
      photoBathroomUrl: null,
      photoKitchenUrl: null,
      notes: null,
      createdAt: at(today, -1),
      updatedAt: at(today, -1),
    })
  })

  // ===== CONSEGNE =====
  const deliveries: any[] = []
  // Consegne di DOMANI
  const tomDelTimes: Array<[number, number]> = [[8, 0], [8, 30], [9, 0], [9, 30], [10, 0]]
  const tomDelCouriers = ["courier-01", "courier-02", "courier-03", null, null]
  const tomDelStatus = ["SCHEDULED", "SCHEDULED", "SCHEDULED", "PROBLEM", "SCHEDULED"]
  apartments.slice(0, 5).forEach((a, i) => {
    const [hh, mm] = tomDelTimes[i]
    deliveries.push({
      id: `dlv-tom-${i + 1}`,
      apartmentId: a.id,
      cleaningId: null,
      warehouseId: "warehouse-01",
      courierId: tomDelCouriers[i],
      scheduledFor: tomorrowAt(hh, mm),
      status: tomDelStatus[i],
      deliveredAt: null,
      notes: tomDelStatus[i] === "PROBLEM" ? "Destinatario assente, da riprogrammare." : null,
      createdAt: at(today, -1),
      updatedAt: at(today, -1),
    })
  })
  // Consegne prossimi 7 giorni
  apartments.slice(5, 11).forEach((a, i) => {
    deliveries.push({
      id: `dlv-w-${i + 1}`,
      apartmentId: a.id,
      cleaningId: null,
      warehouseId: "warehouse-01",
      courierId: i % 2 === 0 ? couriers[i % 3].id : null,
      scheduledFor: at(today, 2 + (i % 5), 9),
      status: "SCHEDULED",
      deliveredAt: null,
      notes: null,
      createdAt: at(today, -1),
      updatedAt: at(today, -1),
    })
  })
  // Storico consegne (passate)
  const histStatus = ["DELIVERED", "DELIVERED", "DELIVERED", "SKIPPED", "PROBLEM"]
  for (let i = 0; i < 14; i++) {
    const a = apartments[i % apartments.length]
    const status = histStatus[i % histStatus.length]
    deliveries.push({
      id: `dlv-h-${i + 1}`,
      apartmentId: a.id,
      cleaningId: null,
      warehouseId: i % 2 === 0 ? "warehouse-01" : "warehouse-02",
      courierId: couriers[i % 3].id,
      scheduledFor: at(today, -(2 + i), 9),
      status,
      deliveredAt: status === "DELIVERED" ? at(today, -(2 + i), 11) : null,
      notes: status === "SKIPPED" ? "Consegna saltata: appartamento già rifornito." : status === "PROBLEM" ? "Problema in consegna." : null,
      createdAt: at(today, -(3 + i)),
      updatedAt: at(today, -(2 + i)),
    })
  }

  // ===== ALERT =====
  const alerts = [
    { id: "alert-01", type: "STOCK_LOW", severity: "ERROR", title: "Scorta bassa: Asciugamano Doccia", message: "La giacenza di magazzino per Asciugamano Doccia è sotto la soglia minima.", contextJson: null, acknowledged: false, acknowledgedAt: null, acknowledgedBy: null, createdAt: at(today, 0, 7) },
    { id: "alert-02", type: "CLEANING_OVERDUE", severity: "ERROR", title: "Pulizia in ritardo: Suite Colosseo", message: "La pulizia programmata non risulta avviata oltre l'orario previsto.", contextJson: null, acknowledged: false, acknowledgedAt: null, acknowledgedBy: null, createdAt: at(today, -1, 9) },
    { id: "alert-03", type: "LINEN_ANOMALY", severity: "WARNING", title: "Anomalia biancheria: Attico Trastevere", message: "Conteggio biancheria rientrata non corrispondente al kit previsto.", contextJson: null, acknowledged: false, acknowledgedAt: null, acknowledgedBy: null, createdAt: at(today, -1, 14) },
    { id: "alert-04", type: "DELIVERY_SKIPPED", severity: "WARNING", title: "Consegna saltata: Dimora Testaccio", message: "Il corriere ha segnalato la consegna come saltata.", contextJson: null, acknowledged: true, acknowledgedAt: at(today, -2, 18), acknowledgedBy: "dashboard", createdAt: at(today, -3, 10) },
    { id: "alert-05", type: "DELIVERY_PROBLEM", severity: "ERROR", title: "Problema consegna: Casa Navona", message: "Destinatario assente durante la consegna.", contextJson: null, acknowledged: true, acknowledgedAt: at(today, -4, 12), acknowledgedBy: "dashboard", createdAt: at(today, -5, 9) },
    { id: "alert-06", type: "MAINTENANCE_REPORT", severity: "INFO", title: "Segnalazione manutenzione: Loft Monti", message: "Il cleaner ha segnalato una perdita dal rubinetto del bagno.", contextJson: null, acknowledged: true, acknowledgedAt: at(today, -6, 16), acknowledgedBy: "dashboard", createdAt: at(today, -6, 11) },
    { id: "alert-07", type: "STOCK_LOW", severity: "WARNING", title: "Scorta bassa: Federa", message: "La giacenza di Federa si avvicina alla soglia minima.", contextJson: null, acknowledged: false, acknowledgedAt: null, acknowledgedBy: null, createdAt: at(today, -2, 8) },
    { id: "alert-08", type: "SYSTEM", severity: "INFO", title: "Sincronizzazione iCal completata", message: "Importate 42 prenotazioni da 16 calendari.", contextJson: null, acknowledged: true, acknowledgedAt: at(today, -10, 6), acknowledgedBy: "dashboard", createdAt: at(today, -10, 6) },
  ]

  return {
    zones,
    hosts,
    apartments,
    icalUrls,
    kitItems,
    linenStock,
    customLinenItems,
    cleaners,
    cleanerZones,
    couriers,
    managers,
    warehouses,
    warehouseStock,
    bookings,
    cleanings,
    deliveries,
    alerts,
  }
}
