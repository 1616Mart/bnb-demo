import { CalendarView } from "@/components/calendar/calendar-view"
import { prisma } from "@/lib/prisma"
import type { ApartmentOption, SerializedBooking } from "@/lib/calendar-utils"

export const dynamic = "force-dynamic"

export default async function CalendarPage() {
  const since = new Date()
  since.setMonth(since.getMonth() - 2)

  const [rawBookings, apartments] = await Promise.all([
    prisma.booking.findMany({
      where: { checkOut: { gte: since } },
      orderBy: { checkIn: "asc" },
      include: {
        apartment: { select: { id: true, name: true } },
      },
    }),
    prisma.apartment.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ])

  const bookings: SerializedBooking[] = rawBookings.map((b) => ({
    id: b.id,
    apartmentId: b.apartmentId,
    apartmentName: b.apartment.name,
    checkIn: b.checkIn.toISOString(),
    checkOut: b.checkOut.toISOString(),
    source: b.source,
    status: b.status,
    rawSummary: b.rawSummary,
    numGuests: b.numGuests,
  }))

  const apartmentOptions: ApartmentOption[] = apartments.map((a) => ({
    id: a.id,
    name: a.name,
  }))

  const upcomingBookings = rawBookings.filter(
    (b) => b.checkOut >= new Date() && b.status === "CONFIRMED",
  )

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-1">
        <h1 className="page-title">Calendario</h1>
        <p className="text-sm text-muted-foreground">
          {upcomingBookings.length} prenotazion
          {upcomingBookings.length === 1 ? "e" : "i"} in arrivo
        </p>
      </header>

      <CalendarView bookings={bookings} apartments={apartmentOptions} />
    </div>
  )
}
