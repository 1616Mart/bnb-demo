import { WarehouseCreateButton } from "@/components/warehouse-create-button"
import { WarehouseRowActions } from "@/components/warehouse-row-actions"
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

export default async function WarehousePage() {
  const warehouses = await prisma.warehouse.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
  })

  const totalActive = warehouses.filter((w) => w.active).length

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="page-title">Magazzino</h1>
          <p className="text-sm text-muted-foreground">
            {totalActive} magazzinier{totalActive === 1 ? "e" : "i"} attiv
            {totalActive === 1 ? "o" : "i"} su {warehouses.length} total
            {warehouses.length === 1 ? "e" : "i"}
          </p>
        </div>
        <WarehouseCreateButton />
      </header>

      {warehouses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessun magazziniere. Crea il primo con il bottone qui sopra.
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
              {warehouses.map((w) => (
                <TableRow key={w.id} className="border-border">
                  <TableCell className="px-6 font-medium">{w.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {w.phone ?? "—"}
                  </TableCell>
                  <TableCell>
                    {w.pin ? (
                      <span className="font-mono text-sm">{w.pin}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {w.telegramChatId ? (
                      <Badge variant="success">Connesso</Badge>
                    ) : (
                      <Badge variant="neutral">Non connesso</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {w.active ? (
                      <Badge variant="success">Attivo</Badge>
                    ) : (
                      <Badge variant="error">Archiviato</Badge>
                    )}
                  </TableCell>
                  <TableCell className="px-6 text-right">
                    <WarehouseRowActions
                      warehouseId={w.id}
                      warehouseName={w.name}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Per generare i PIN di magazzinieri esistenti senza pin, lancia{" "}
        <code className="rounded bg-card-muted px-1 py-0.5">
          pnpm generate-warehouse-pins
        </code>{" "}
        nella cartella <code>apps/workers</code>.
      </p>
    </div>
  )
}
