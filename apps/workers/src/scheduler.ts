import cron from 'node-cron';
import pino from 'pino';
import http from 'node:http';
import type { Bot } from 'grammy';
import { runSync, prisma, type SyncResult } from './airtable-sync.js';
import { runIcalSync, type IcalSyncResult } from './ical-sync.js';
import { assignDailyCleanings } from './telegram/assign-cleanings.js';
import { createCleanerBot, sendTodayCleaningsForCleaner } from './telegram/cleaner-bot.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const SYNC_SCHEDULE = process.env.SYNC_SCHEDULE ?? '0 * * * *';
const ICAL_SCHEDULE = process.env.ICAL_SCHEDULE ?? '*/30 * * * *';
const MORNING_NOTIFICATION_SCHEDULE = process.env.MORNING_NOTIFICATION_SCHEDULE ?? '0 8 * * *';
const HEALTH_PORT = Number.parseInt(process.env.HEALTH_PORT ?? '3001', 10);
const SHUTDOWN_TIMEOUT_MS = 5 * 60 * 1000;
const TELEGRAM_TOKEN = process.env.TELEGRAM_CLEANER_BOT_TOKEN;

type AirtableSyncLog = {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  success: boolean;
  counts?: SyncResult['counts'];
  warnings?: number;
  error?: string;
};

type IcalSyncLog = {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  success: boolean;
  feedsProcessed?: number;
  feedsFailed?: number;
  bookingsUpserted?: number;
  bookingsCancelled?: number;
  cleaningsCreated?: number;
  warnings?: number;
  error?: string;
};

const airtable = {
  isRunning: false,
  runCount: 0,
  lastSync: null as AirtableSyncLog | null,
};

const ical = {
  isRunning: false,
  runCount: 0,
  lastSync: null as IcalSyncLog | null,
};

async function tickAirtable(trigger: 'cron' | 'startup' | 'manual') {
  if (airtable.isRunning) {
    logger.warn({ event: 'airtable.skip', trigger }, 'Airtable sync still running — skip');
    return;
  }
  airtable.isRunning = true;
  airtable.runCount += 1;
  const startedAt = new Date();
  logger.info(
    { event: 'airtable.start', trigger, runCount: airtable.runCount, startedAt: startedAt.toISOString() },
    'Airtable sync started',
  );

  try {
    const result = await runSync();
    const finishedAt = new Date();
    airtable.lastSync = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: result.durationMs,
      success: true,
      counts: result.counts,
      warnings: result.warnings.length,
    };
    logger.info(
      {
        event: 'airtable.complete',
        runCount: airtable.runCount,
        durationMs: result.durationMs,
        counts: result.counts,
        warnings: result.warnings.length,
      },
      `Airtable sync completed in ${(result.durationMs / 1000).toFixed(1)}s`,
    );
  } catch (err) {
    const finishedAt = new Date();
    const message = err instanceof Error ? err.message : String(err);
    airtable.lastSync = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      success: false,
      error: message,
    };
    logger.error({ event: 'airtable.error', runCount: airtable.runCount, err: message }, 'Airtable sync failed');
  } finally {
    airtable.isRunning = false;
  }
}

async function tickIcal(trigger: 'cron' | 'startup' | 'manual') {
  if (ical.isRunning) {
    logger.warn({ event: 'ical.skip', trigger }, 'iCal sync still running — skip');
    return;
  }
  ical.isRunning = true;
  ical.runCount += 1;
  const startedAt = new Date();
  logger.info(
    { event: 'ical.start', trigger, runCount: ical.runCount, startedAt: startedAt.toISOString() },
    'iCal sync started',
  );

  try {
    const result: IcalSyncResult = await runIcalSync();
    const finishedAt = new Date();
    ical.lastSync = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: result.durationMs,
      success: true,
      feedsProcessed: result.feedsProcessed,
      feedsFailed: result.feedsFailed,
      bookingsUpserted: result.bookingsUpserted,
      bookingsCancelled: result.bookingsCancelled,
      cleaningsCreated: result.cleaningsCreated,
      warnings: result.warnings.length,
    };
    logger.info(
      {
        event: 'ical.complete',
        runCount: ical.runCount,
        durationMs: result.durationMs,
        feedsProcessed: result.feedsProcessed,
        feedsFailed: result.feedsFailed,
        bookingsUpserted: result.bookingsUpserted,
        bookingsCancelled: result.bookingsCancelled,
        cleaningsCreated: result.cleaningsCreated,
        warnings: result.warnings.length,
      },
      `iCal sync completed in ${(result.durationMs / 1000).toFixed(1)}s`,
    );
  } catch (err) {
    const finishedAt = new Date();
    const message = err instanceof Error ? err.message : String(err);
    ical.lastSync = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      success: false,
      error: message,
    };
    logger.error({ event: 'ical.error', runCount: ical.runCount, err: message }, 'iCal sync failed');
  } finally {
    ical.isRunning = false;
  }
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        airtable: {
          schedule: SYNC_SCHEDULE,
          isRunning: airtable.isRunning,
          runCount: airtable.runCount,
          lastSync: airtable.lastSync,
        },
        ical: {
          schedule: ICAL_SCHEDULE,
          isRunning: ical.isRunning,
          runCount: ical.runCount,
          lastSync: ical.lastSync,
        },
        // Backwards-compat with the previous shape (dashboard /api/sync/status)
        schedule: SYNC_SCHEDULE,
        isRunning: airtable.isRunning,
        runCount: airtable.runCount,
        lastSync: airtable.lastSync,
      }),
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/sync') {
    if (airtable.isRunning) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Sync già in corso' }));
      return;
    }
    const triggeredAt = new Date().toISOString();
    logger.info({ event: 'airtable.trigger.http' }, '🔁 Airtable sync triggered via HTTP');
    void tickAirtable('manual');
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'started', triggeredAt }));
    return;
  }

  if (req.method === 'POST' && req.url === '/ical/sync') {
    if (ical.isRunning) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'iCal sync già in corso' }));
      return;
    }
    const triggeredAt = new Date().toISOString();
    logger.info({ event: 'ical.trigger.http' }, '🔁 iCal sync triggered via HTTP');
    void tickIcal('manual');
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'started', triggeredAt }));
    return;
  }

  if (req.method === 'POST' && req.url === '/assign') {
    logger.info({ event: 'assign.trigger.http' }, '🔁 Cleaning assignment triggered via HTTP');
    void assignDailyCleanings()
      .then((result) => {
        logger.info(
          {
            event: 'assign.complete',
            candidates: result.candidates,
            assigned: result.assigned,
            skippedNoZone: result.skippedNoZone,
            skippedNoCleaner: result.skippedNoCleaner,
          },
          `assigned ${result.assigned}/${result.candidates} cleanings`,
        );
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'done',
            assigned: result.assigned,
            candidates: result.candidates,
            skippedNoZone: result.skippedNoZone,
            skippedNoCleaner: result.skippedNoCleaner,
            warnings: result.warnings,
          }),
        );
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error({ event: 'assign.error', err: msg }, 'assignment failed');
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', error: msg }));
      });
    return;
  }

  if (req.method === 'POST' && req.url === '/morning') {
    const triggeredAt = new Date().toISOString();
    logger.info({ event: 'morning.trigger.http' }, '🔁 Morning notification triggered via HTTP');
    void runMorningNotification();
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

const airtableTask = cron.schedule(SYNC_SCHEDULE, () => {
  void tickAirtable('cron');
});
logger.info({ event: 'scheduler.start', schedule: SYNC_SCHEDULE }, `Airtable scheduler armed with "${SYNC_SCHEDULE}"`);

const icalTask = cron.schedule(ICAL_SCHEDULE, () => {
  void tickIcal('cron');
});
logger.info({ event: 'scheduler.ical.start', schedule: ICAL_SCHEDULE }, `iCal scheduler armed with "${ICAL_SCHEDULE}"`);

// === Telegram cleaner bot ===
let cleanerBot: Bot | null = null;

async function runMorningNotification() {
  logger.info({ event: 'morning.start' }, 'morning notification: running assignment + dispatch');
  try {
    const result = await assignDailyCleanings();
    logger.info(
      {
        event: 'morning.assigned',
        candidates: result.candidates,
        assigned: result.assigned,
        skippedNoZone: result.skippedNoZone,
        skippedNoCleaner: result.skippedNoCleaner,
        warnings: result.warnings.length,
      },
      `assigned ${result.assigned}/${result.candidates} cleanings`,
    );
    for (const w of result.warnings.slice(0, 20)) {
      logger.warn({ event: 'morning.warn' }, w);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ event: 'morning.assign.error', err: msg }, 'assignment failed');
    return;
  }

  if (!cleanerBot) {
    logger.info({ event: 'morning.skip.bot' }, 'no bot configured, skipping cleaner notifications');
    return;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const cleaners = await prisma.cleaner.findMany({
    where: {
      active: true,
      telegramChatId: { not: null },
      cleanings: {
        some: {
          scheduledFor: { gte: today, lt: tomorrow },
          status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
        },
      },
    },
    select: { id: true, name: true, telegramChatId: true },
  });
  let notified = 0;
  for (const cleaner of cleaners) {
    const res = await sendTodayCleaningsForCleaner(cleanerBot, cleaner);
    if (res.error) {
      logger.warn({ event: 'morning.notify.fail', cleaner: cleaner.name, err: res.error });
    } else if (res.sent > 0) {
      notified++;
    }
  }
  logger.info({ event: 'morning.complete', notified, candidates: cleaners.length }, 'morning notification complete');
}

const morningTask = cron.schedule(MORNING_NOTIFICATION_SCHEDULE, () => {
  void runMorningNotification();
});
logger.info(
  { event: 'scheduler.morning.start', schedule: MORNING_NOTIFICATION_SCHEDULE },
  `Morning notification cron armed with "${MORNING_NOTIFICATION_SCHEDULE}"`,
);

if (TELEGRAM_TOKEN) {
  cleanerBot = createCleanerBot(TELEGRAM_TOKEN);
  cleanerBot
    .start({ drop_pending_updates: false, onStart: (info) => {
      logger.info({ event: 'bot.start', username: info.username }, `Cleaner bot @${info.username} started`);
    }})
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ event: 'bot.start.error', err: msg }, 'Cleaner bot failed to start');
    });
} else {
  logger.warn({ event: 'bot.skip' }, 'TELEGRAM_CLEANER_BOT_TOKEN non configurato, bot Telegram disabilitato');
}

if (process.env.SYNC_ON_STARTUP === 'true') {
  void tickAirtable('startup');
}
if (process.env.ICAL_SYNC_ON_STARTUP === 'true') {
  void tickIcal('startup');
}
if (process.env.MORNING_NOTIFICATION_ON_STARTUP === 'true') {
  void runMorningNotification();
}

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ event: 'shutdown.start', signal }, `received ${signal}, shutting down`);

  airtableTask.stop();
  icalTask.stop();
  morningTask.stop();

  if (cleanerBot) {
    try {
      await cleanerBot.stop();
      logger.info({ event: 'bot.stop' }, 'Cleaner bot stopped');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ event: 'bot.stop.error', err: msg }, 'Cleaner bot stop error');
    }
  }

  if (airtable.isRunning || ical.isRunning) {
    logger.info({ event: 'shutdown.wait' }, `waiting up to ${SHUTDOWN_TIMEOUT_MS / 1000}s for in-flight sync(s)`);
    const deadline = Date.now() + SHUTDOWN_TIMEOUT_MS;
    while ((airtable.isRunning || ical.isRunning) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
    }
    if (airtable.isRunning || ical.isRunning) {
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
