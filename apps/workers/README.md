# @bnb-ops/workers

Worker scheduler che sincronizza Airtable → Postgres ogni ora.

## Componenti

- **`src/airtable-sync.ts`** — funzione `runSync()` che esegue una sync one-shot. Esposta come CLI (`pnpm sync`).
- **`src/scheduler.ts`** — wrapper long-running: schedula `runSync()` via node-cron, espone `/health` HTTP, gestisce graceful shutdown su SIGTERM/SIGINT.
- **`src/counts.ts`** — debug helper per ispezione rapida dei count del DB.

## Variabili ambiente

Vedi `.env.example`. Tutte richieste:

| Var | Esempio | Note |
|---|---|---|
| `DATABASE_URL` | `postgresql://...pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=30&pool_timeout=60` | Transaction pooler (port 6543) consigliato in runtime |
| `DIRECT_URL` | `postgresql://...pooler.supabase.com:5432/postgres` | Solo per `prisma migrate`. Il worker non lo usa direttamente |
| `AIRTABLE_TOKEN` | `pat...` | Personal Access Token con `data.records:read` sulla base |
| `AIRTABLE_BASE_ID` | `appJT4ALUAi1YhvD8` | |
| `AIRTABLE_TABLE_APARTMENTS` | `tblDauEiuRaAPcGFe` | |
| `AIRTABLE_TABLE_CLEANERS` | `tblN38RUsG7w7ybvy` | |

Opzionali:

| Var | Default | Note |
|---|---|---|
| `SYNC_SCHEDULE` | `0 * * * *` | Cron expression. Default = ogni ora al minuto 0. `* * * * *` = ogni minuto (test). |
| `HEALTH_PORT` | `3001` | Porta HTTP per `/health` |
| `LOG_LEVEL` | `info` | pino: `trace\|debug\|info\|warn\|error` |
| `SYNC_ON_STARTUP` | `false` | Se `true`, lancia un sync subito all'avvio (prima del primo tick cron) |

## Comandi locali

```bash
pnpm install
pnpm sync               # sync one-shot (CLI), poi exit
pnpm start              # scheduler long-running, cron + health endpoint
```

Health check:
```bash
curl http://localhost:3001/health
```

Esempio output:
```json
{
  "status": "ok",
  "schedule": "0 * * * *",
  "isRunning": false,
  "runCount": 5,
  "lastSync": {
    "startedAt": "2026-05-27T12:30:00.000Z",
    "finishedAt": "2026-05-27T12:32:39.000Z",
    "durationMs": 159200,
    "success": true,
    "counts": { "zones": 10, "hosts": 36, "apartments": 118, "kitItems": 683, "linenStock": 683, "icalUrls": 4, "cleaners": 22, "cleanerZones": 47 },
    "warnings": 0
  }
}
```

## Concorrenza

Lo scheduler tiene un lock in-memory: se il tick cron arriva mentre c'è già un sync in corso, il nuovo tick viene **skippato** (logato come `sync.skip`). Nessun overlap possibile su una singola istanza.

## Graceful shutdown

Su SIGTERM/SIGINT lo scheduler:
1. Ferma il cron (no nuovi tick).
2. Aspetta il sync in corso fino a 5 minuti.
3. Chiude HTTP server + `prisma.$disconnect()`.
4. Exit code 0.

## Deploy

Vedi [DEPLOY.md](./DEPLOY.md).
