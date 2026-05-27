import cron from 'node-cron';
import pino from 'pino';
import http from 'node:http';
import { runSync, prisma, type SyncResult } from './airtable-sync.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const SYNC_SCHEDULE = process.env.SYNC_SCHEDULE ?? '0 * * * *';
const HEALTH_PORT = Number.parseInt(process.env.HEALTH_PORT ?? '3001', 10);
const SHUTDOWN_TIMEOUT_MS = 5 * 60 * 1000;

type SyncLog = {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  success: boolean;
  counts?: SyncResult['counts'];
  warnings?: number;
  error?: string;
};

let isRunning = false;
let lastSync: SyncLog | null = null;
let runCount = 0;

async function tick(trigger: 'cron' | 'startup' | 'manual') {
  if (isRunning) {
    logger.warn({ event: 'sync.skip', trigger }, 'previous sync still running — skipping this tick');
    return;
  }
  isRunning = true;
  runCount += 1;
  const startedAt = new Date();
  logger.info({ event: 'sync.start', trigger, runCount, startedAt: startedAt.toISOString() }, 'sync started');

  try {
    const result = await runSync();
    const finishedAt = new Date();
    lastSync = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: result.durationMs,
      success: true,
      counts: result.counts,
      warnings: result.warnings.length,
    };
    logger.info(
      {
        event: 'sync.complete',
        runCount,
        durationMs: result.durationMs,
        counts: result.counts,
        warnings: result.warnings.length,
      },
      `sync completed in ${(result.durationMs / 1000).toFixed(1)}s`,
    );
  } catch (err) {
    const finishedAt = new Date();
    const message = err instanceof Error ? err.message : String(err);
    lastSync = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      success: false,
      error: message,
    };
    logger.error({ event: 'sync.error', runCount, err: message }, 'sync failed');
  } finally {
    isRunning = false;
  }
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        schedule: SYNC_SCHEDULE,
        isRunning,
        runCount,
        lastSync,
      }),
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/sync') {
    if (isRunning) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Sync già in corso' }));
      return;
    }
    const triggeredAt = new Date().toISOString();
    logger.info({ event: 'sync.trigger.http' }, '🔁 Sync triggered manually via HTTP');
    void tick('manual');
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'started', triggeredAt }));
    return;
  }

  res.writeHead(404);
  res.end();
});

server.listen(HEALTH_PORT, () => {
  logger.info({ event: 'health.listen', port: HEALTH_PORT }, `health server listening on :${HEALTH_PORT}/health`);
});

const task = cron.schedule(SYNC_SCHEDULE, () => {
  void tick('cron');
});
logger.info({ event: 'scheduler.start', schedule: SYNC_SCHEDULE }, `scheduler armed with "${SYNC_SCHEDULE}"`);

if (process.env.SYNC_ON_STARTUP === 'true') {
  void tick('startup');
}

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ event: 'shutdown.start', signal }, `received ${signal}, shutting down`);

  task.stop();

  if (isRunning) {
    logger.info({ event: 'shutdown.wait' }, `waiting up to ${SHUTDOWN_TIMEOUT_MS / 1000}s for in-flight sync`);
    const deadline = Date.now() + SHUTDOWN_TIMEOUT_MS;
    while (isRunning && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
    }
    if (isRunning) {
      logger.warn({ event: 'shutdown.timeout' }, 'sync did not finish in time, forcing exit');
    }
  }

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  logger.info({ event: 'shutdown.complete' }, 'shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
