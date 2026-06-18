import { HostRegeneratePinButton } from "@/components/host-regenerate-pin-button"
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

export default async function HostsPage() {
  const hosts = await prisma.host.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { apartments: true } },
    },
  })

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="space-y-1">
        <h1 className="page-title">Host</h1>
        <p className="text-sm text-muted-foreground">
          {hosts.length} host total{hosts.length === 1 ? "e" : "i"} · gli host
          sono sincronizzati da Airtable, il PIN serve per il bot Telegram.
        </p>
      </header>

      {hosts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessun host. Vengono importati dal sync Airtable.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-card-muted hover:bg-card-muted">
                <TableHead className="px-6">Nome</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Telefono</TableHead>
                <TableHead className="text-right">Appartamenti</TableHead>
                <TableHead>PIN</TableHead>
                <TableHead>Telegram</TableHead>
                <TableHead className="px-6 text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hosts.map((h) => (
                <TableRow key={h.id} className="border-border">
                  <TableCell className="px-6 font-medium">{h.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {h.email ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {h.phone ?? "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    {h._count.apartments}
                  </TableCell>
                  <TableCell>
                    {h.pin ? (
                      <span className="font-mono text-sm">{h.pin}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {h.telegramChatId ? (
                      <Badge variant="success">Connesso</Badge>
                    ) : (
                      <Badge variant="neutral">Non connesso</Badge>
                    )}
                  </TableCell>
                  <TableCell className="px-6 text-right">
                    <HostRegeneratePinButton
                      hostId={h.id}
                      hostName={h.name}
                      hasPin={Boolean(h.pin)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Per generare i PIN di tutti gli host senza PIN, lancia{" "}
        <code className="rounded bg-card-muted px-1 py-0.5">
          pnpm generate-host-pins
        </code>{" "}
        nella cartella <code>apps/workers</code>.
      </p>
    </div>
  )
}
