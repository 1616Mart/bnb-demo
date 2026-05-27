# Deploy su Railway

Guida per portare `@bnb-ops/workers` in produzione su Railway. **Non eseguire questi step automaticamente** — sono pensati per essere eseguiti manualmente quando si decide di pubblicare.

## Prerequisiti

- Account Railway (https://railway.app) con piano Hobby ($5/mese) o superiore — il worker è long-running, quindi non sta nel free tier sleep-after-idle.
- Repo GitHub collegato a Railway.
- Variabili ambiente pronte (vedi sotto).

## 1. Creazione del progetto

1. Su Railway, **New Project** → **Deploy from GitHub repo**.
2. Seleziona il repo `bnb-ops`.
3. Railway crea un servizio. Aprilo e vai in **Settings**.

## 2. Configurazione del servizio

In **Settings → Source**:
- **Root Directory**: `/` (la build context è la repo intera — il Dockerfile referenzia `packages/db` e `pnpm-workspace.yaml`).
- **Watch Paths** (opzionale, per evitare rebuild su altri pacchetti):
  ```
  apps/workers/**
  packages/db/**
  package.json
  pnpm-lock.yaml
  pnpm-workspace.yaml
  ```

In **Settings → Build**:
- **Builder**: Dockerfile.
- **Dockerfile Path**: `apps/workers/Dockerfile`.

(Equivalente al `railway.json` committato nel repo, che Railway dovrebbe rilevare automaticamente.)

In **Settings → Deploy**:
- **Start Command**: vuoto (usa il CMD del Dockerfile, `pnpm start`).
- **Healthcheck Path**: `/health`.
- **Healthcheck Timeout**: 30s.
- **Restart Policy**: `On Failure`, max 10 retries.

## 3. Variabili ambiente

In **Variables**, aggiungi (copia dai valori in `apps/workers/.env` locale):

| Var | Origine |
|---|---|
| `DATABASE_URL` | Supabase Settings → Database → Connection string → **Transaction pooler** (porta 6543). Appendi `?pgbouncer=true&connection_limit=30&pool_timeout=60` |
| `AIRTABLE_TOKEN` | PAT Airtable mr.help con scope `data.records:read` sulla base `appJT4ALUAi1YhvD8` |
| `AIRTABLE_BASE_ID` | `appJT4ALUAi1YhvD8` |
| `AIRTABLE_TABLE_APARTMENTS` | `tblDauEiuRaAPcGFe` |
| `AIRTABLE_TABLE_CLEANERS` | `tblN38RUsG7w7ybvy` |
| `SYNC_SCHEDULE` | `*/10 * * * *` (default OK, override per debug) |
| `LOG_LEVEL` | `info` |
| `PORT` | Railway lo imposta automaticamente. Lo scheduler legge `HEALTH_PORT` con default 3001 — se vuoi che Railway routhi l'healthcheck, setta `HEALTH_PORT=$PORT` |

> **Nota healthcheck**: Railway invia richieste HTTP all'app sulla variabile `PORT`. Per farlo funzionare con il nostro `/health`, setta `HEALTH_PORT` uguale a `$PORT` (è un riferimento dinamico nella UI Variables di Railway), oppure modifica `scheduler.ts` per leggere `PORT` come fallback.

`DIRECT_URL` non serve in produzione (è usata solo da `prisma migrate dev` in dev locale).

## 4. Auto-deploy da GitHub

Railway abilita l'auto-deploy per default sul branch principale (`main`). Ogni push:
1. Triggera build con Dockerfile.
2. Esegue `pnpm install`, `prisma generate`.
3. Avvia `pnpm start`.
4. Aspetta che `/health` risponda 200.
5. Sostituisce la vecchia istanza (zero-downtime).

Per disabilitare auto-deploy: **Settings → Service → Automatic Deploys: OFF**. Poi deploy manuale con `railway up` (CLI) o via dashboard.

## 5. Verifica deploy

Dopo il primo deploy, in **Deployments**:
1. Status deve diventare `Active`.
2. Apri **Logs**. Cerca queste linee (formato pino JSON):
   ```json
   {"event":"scheduler.start","schedule":"*/10 * * * *","msg":"scheduler armed with \"*/10 * * * *\""}
   {"event":"health.listen","port":3001,"msg":"health server listening on :3001/health"}
   ```
3. Al prossimo boundary `*/10` minuti vedi:
   ```json
   {"event":"sync.start","trigger":"cron","runCount":1,"msg":"sync started"}
   ...
   {"event":"sync.complete","runCount":1,"durationMs":159200,"counts":{...},"msg":"sync completed in 159.2s"}
   ```
4. Esponi la porta pubblicamente (**Settings → Networking → Generate Domain**) e verifica:
   ```bash
   curl https://<your-app>.up.railway.app/health
   ```

## 6. Monitoraggio

- **Logs**: Railway dashboard → Logs. Filtra per `"event":"sync.error"` per vedere fallimenti.
- **Metrics**: CPU/Memory dovrebbero stare bassi tra un tick e l'altro (worker idle per ~7.5 min su 10).
- **Healthcheck**: Railway pinga `/health` periodicamente; se 200 non risponde, restart automatico.

### Allarmi (opzionali)

Per essere notificato sui fallimenti:
- Integrazione **Slack** o **Discord** webhook da Railway Settings → Integrations.
- Oppure logging esterno (Logtail/Better Stack/Sentry) leggendo lo stdout pino JSON.

## 7. Rollback

Da **Deployments** clicca sui tre puntini di un deploy precedente → **Redeploy**. Railway promuove quel build a `Active`.

## 8. Test del deploy in staging (consigliato)

Prima di committare a main, crea un environment separato in Railway:
1. **Project Settings → Environments → New Environment** (es. `staging`).
2. Variabili separate (puntano allo stesso DB Supabase ma `SYNC_SCHEDULE='0 */6 * * *'` ogni 6h per minimizzare scritture).
3. Test: forza un deploy, verifica i log.
4. Solo dopo merge su main → produzione.

## Costi

Per un worker con ~3 min di CPU ogni 10 min (~30% utilizzo) e ~150 MB memoria:
- Hobby plan: ~$3-5/mese (rientra nel credito $5 incluso).
- Più traffico = più costo. Tieni d'occhio l'usage nel mese in **Project → Usage**.

## Troubleshooting

| Sintomo | Diagnosi |
|---|---|
| Build fallisce su `prisma generate` | Verifica `DATABASE_URL` presente in build args (Prisma può richiederlo). Spostalo a runtime se possibile. |
| Healthcheck timeout | `HEALTH_PORT` non match `PORT` Railway. Vedi sezione 3. |
| `sync.error` ricorrente con `P1017` | DB pausato o credenziali scadute. Controlla Supabase dashboard. |
| `sync.skip` continuo | Sync precedente impiegando >10 min. Verifica latenza Postgres o aumenta `SYNC_SCHEDULE`. |
