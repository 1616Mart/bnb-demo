import { z } from "zod"

export const tomorrowPatchSchema = z.object({
  cleanerId: z.string().min(1).nullable(),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Orario HH:MM richiesto")
    .nullable(),
})

export type TomorrowPatchInput = z.infer<typeof tomorrowPatchSchema>

export type TomorrowCleaning = {
  id: string
  apartmentId: string
  apartmentName: string
  apartmentAddress: string
  zoneId: string | null
  zoneName: string | null
  cleanerId: string | null
  cleanerName: string | null
  scheduledFor: string
  time: string
}

export type TomorrowCleaner = {
  id: string
  name: string
  hasTelegram: boolean
  zoneIds: string[]
}

export const tomorrowCourierPatchSchema = z.object({
  courierId: z.string().min(1).nullable(),
})

export type TomorrowCourierPatchInput = z.infer<
  typeof tomorrowCourierPatchSchema
>

export type TomorrowDelivery = {
  id: string
  apartmentId: string
  apartmentName: string
  apartmentAddress: string
  zoneId: string | null
  zoneName: string | null
  courierId: string | null
  courierName: string | null
  scheduledFor: string
  time: string
}

export type TomorrowCourier = {
  id: string
  name: string
  hasTelegram: boolean
  active: boolean
}
