import { z } from "zod"

export const LINEN_KEYS = [
  "LENZUOLO_MATRIMONIALE",
  "LENZUOLO_FRANCESE",
  "LENZUOLO_SINGOLO",
  "FEDERA",
  "COPRIPIUMINO_MATRIMONIALE",
  "COPRIPIUMINO_SINGOLO",
  "ASCIUGAMANO_DOCCIA",
  "ASCIUGAMANO_VISO",
  "ASCIUGAMANO_VISO_PICCOLO",
  "ASCIUGAMANO_BIDET",
  "SCENDIBAGNO",
  "TORCIONE_CUCINA",
  "CARTA_IGIENICA",
] as const

export type LinenKey = (typeof LINEN_KEYS)[number]

export const LINEN_LABELS: Record<LinenKey, string> = {
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrimoniale",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "Asciugamano doccia",
  ASCIUGAMANO_VISO: "Asciugamano viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asciugamano viso piccolo",
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

export const ICAL_SOURCES = [
  "BOOKING",
  "GUESTY",
  "AIRBNB",
  "KROSSBOOKING",
  "LODGIFY",
] as const

export type IcalSourceKey = (typeof ICAL_SOURCES)[number]

export const ICAL_LABELS: Record<IcalSourceKey, string> = {
  BOOKING: "Booking.com",
  GUESTY: "Guesty",
  AIRBNB: "Airbnb",
  KROSSBOOKING: "Krossbooking",
  LODGIFY: "Lodgify",
}

const kitShape = LINEN_KEYS.reduce<Record<LinenKey, z.ZodNumber>>(
  (acc, key) => {
    acc[key] = z.coerce.number().int().min(0).max(99)
    return acc
  },
  {} as Record<LinenKey, z.ZodNumber>,
)

const icalShape = ICAL_SOURCES.reduce<Record<IcalSourceKey, z.ZodString>>(
  (acc, key) => {
    acc[key] = z.string()
    return acc
  },
  {} as Record<IcalSourceKey, z.ZodString>,
)

export const apartmentSchema = z.object({
  name: z.string().trim().min(2, "Nome troppo corto"),
  address: z.string().trim().min(5, "Indirizzo troppo corto"),
  bnbCode: z.string().trim().min(1, "Codice BnB richiesto"),
  hostId: z.string().min(1, "Seleziona un host"),
  zoneId: z.string().optional().nullable(),
  maxGuests: z.coerce.number().int().min(1).max(20),
  cleanerNotes: z.string().optional().nullable(),
  kit: z.object(kitShape),
  icalUrls: z.object(icalShape).superRefine((data, ctx) => {
    for (const key of ICAL_SOURCES) {
      const v = data[key]
      if (v && v.length > 0) {
        try {
          new URL(v)
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: "URL non valido",
          })
        }
      }
    }
  }),
})

export type ApartmentFormValues = z.infer<typeof apartmentSchema>

export const EMPTY_KIT = LINEN_KEYS.reduce<Record<LinenKey, number>>(
  (acc, k) => {
    acc[k] = 0
    return acc
  },
  {} as Record<LinenKey, number>,
)

export const EMPTY_ICAL = ICAL_SOURCES.reduce<Record<IcalSourceKey, string>>(
  (acc, k) => {
    acc[k] = ""
    return acc
  },
  {} as Record<IcalSourceKey, string>,
)

export const EMPTY_APARTMENT: ApartmentFormValues = {
  name: "",
  address: "",
  bnbCode: "",
  hostId: "",
  zoneId: null,
  maxGuests: 2,
  cleanerNotes: null,
  kit: EMPTY_KIT,
  icalUrls: EMPTY_ICAL,
}
