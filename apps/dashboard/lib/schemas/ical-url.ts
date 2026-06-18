import { z } from "zod"

export const ICAL_SOURCES = [
  "BOOKING",
  "AIRBNB",
  "GUESTY",
  "KROSSBOOKING",
  "LODGIFY",
  "ALTRO",
] as const

export type IcalSource = (typeof ICAL_SOURCES)[number]

export const ICAL_SOURCE_LABELS: Record<IcalSource, string> = {
  BOOKING: "Booking.com",
  AIRBNB: "Airbnb",
  GUESTY: "Guesty",
  KROSSBOOKING: "Krossbooking",
  LODGIFY: "Lodgify",
  ALTRO: "Altro",
}

export const icalUrlSchema = z.object({
  source: z.enum(ICAL_SOURCES),
  url: z
    .string()
    .trim()
    .min(15, "URL troppo corto")
    .max(2000, "URL troppo lungo")
    .url("URL non valido")
    .refine((u) => u.startsWith("https://"), "Deve iniziare con https://"),
  active: z.boolean(),
})

export const icalUrlPatchSchema = icalUrlSchema.partial()

export type IcalUrlFormValues = z.infer<typeof icalUrlSchema>

export const EMPTY_ICAL_URL: IcalUrlFormValues = {
  source: "BOOKING",
  url: "",
  active: true,
}

export type SerializedIcalUrl = {
  id: string
  source: IcalSource
  url: string
  active: boolean
  lastSyncedAt: string | null
}
