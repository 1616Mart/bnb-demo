import { CourierCreateButton } from "@/components/courier-create-button"
import { CourierRowActions } from "@/components/courier-row-actions"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export default async function CouriersPage() {
  const couriers = await prisma.courier.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
  })

  const totalActive = couriers.filter((c) => c.active).length

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="page-title">Fattorini</h1>
          <p className="text-sm text-muted-foreground">
            {totalActive} attiv{totalActive === 1 ? "o" : "i"} su{" "}
            {couriers.length} total{couriers.length === 1 ? "e" : "i"}
          </p>
        </div>
        <CourierCreateButton />
      </header>

      {couriers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessun fattorino. Crea il primo con il bottone qui sopra, oppure
          lancia <code>pnpm seed-couriers</code> in <code>apps/workers</code>.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-card-muted hover:bg-card-muted">
                <TableHead className="px-6">Nome</TableHead>
                <TableHead>Telefono</TableHead>
                <TableHead>PIN</TableHead>
                <TableHead>Telegram</TableHead>
                <TableHead>Stato</TableHead>
                <TableHead className="px-6 text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {couriers.map((c) => (
                <TableRow key={c.id} className="border-border">
                  <TableCell className="px-6 font-medium">{c.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {c.phone ?? "—"}
                  </TableCell>
                  <TableCell>
                    {c.pin ? (
                      <span className="font-mono text-sm">{c.pin}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {c.telegramChatId ? (
                      <Badge variant="success">Connesso</Badge>
                    ) : (
                      <Badge variant="neutral">Non connesso</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {c.active ? (
                      <Badge variant="success">Attivo</Badge>
                    ) : (
                      <Badge variant="error">Disattivato</Badge>
                    )}
                  </TableCell>
                  <TableCell className="px-6 text-right">
                    <CourierRowActions
                      courierId={c.id}
                      courierName={c.name}
                      hasPin={Boolean(c.pin)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
