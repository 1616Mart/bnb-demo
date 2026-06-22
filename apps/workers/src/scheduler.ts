import cron from 'node-cron';
import pino from 'pino';
import http from 'node:http';
import type { Bot } from 'grammy';
import { runSync, prisma, type SyncResult } from './airtable-sync.js';
import { runIcalSync, type IcalSyncResult } from './ical-sync.js';
import { assignDailyCleanings } from './telegram/assign-cleanings.js';
import { createCleanerBot, sendTodayCleaningsForCleaner } from './telegram/cleaner-bot.js';
import { runTomorrowNotification } from './telegram/tomorrow-notify.js';
import { createMagazzinoBot } from './telegram/magazzino-bot.js';
import { createManagerBot } from './telegram/manager-bot.js';
import { createHostBot } from './telegram/host-bot.js';
import { createCourierBot } from './telegram/courier-bot.js';
import { setManagerBot } from './alerts/alert-service.js';
import { setHostBot } from './telegram/host-notifier.js';
import {
  runTomorrowCourierNotification,
  setCourierBot,
} from './telegram/courier-notifier.js';
import {
  generateDeliveriesForTomorrow,
  sendDeliveryListToWarehouses,
} from './telegram/deliveries.js';
import { generateDeliveryReport } from './telegram/delivery-report.js';
import { checkStockAndAlert } from './telegram/stock-alerts.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const SYNC_SCHEDULE = process.env.SYNC_SCHEDULE ?? '0 * * * *';
const ICAL_SCHEDULE = process.env.ICAL_SCHEDULE ?? '*/30 * * * *';
const MORNING_NOTIFICATION_SCHEDULE = process.env.MORNING_NOTIFICATION_SCHEDULE ?? '0 8 * * *';
const AFTERNOON_NOTIFICATION_SCHEDULE = process.env.AFTERNOON_NOTIFICATION_SCHEDULE ?? '0 16 * * *';
const HEALTH_PORT = Number.parseInt(process.env.PORT ?? process.env.HEALTH_PORT ?? '3001', 10);
const SHUTDOWN_TIMEOUT_MS = 5 * 60 * 1000;
const TELEGRAM_CLEANER_TOKEN = process.env.TELEGRAM_CLEANER_BOT_TOKEN;
const TELEGRAM_MAGAZZINO_TOKEN = process.env.TELEGRAM_MAGAZZINO_BOT_TOKEN;
const TELEGRAM_MANAGER_TOKEN = process.env.TELEGRAM_MANAGER_BOT_TOKEN;
const TELEGRAM_HOST_TOKEN =
  process.env.TELEGRAM_HOST_BOT_TOKEN ?? process.env.HOST_BOT_TOKEN;
const TELEGRAM_COURIER_TOKEN =
  process.env.TELEGRAM_COURIER_BOT_TOKEN ?? process.env.COURIER_BOT_TOKEN;
const STOCK_ALERTS_ENABLED = process.env.STOCK_ALERTS_ENABLED === 'true';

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
    void runStockAlerts('airtable');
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
    void runStockAlerts('ical');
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

  if (req.method === 'POST' && req.url === '/afternoon') {
    const triggeredAt = new Date().toISOString();
    logger.info({ event: 'afternoon.trigger.http' }, '🔁 Afternoon notification triggered via HTTP');
    void runAfternoonNotification();
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'started', triggeredAt }));
    return;
  }

  if (req.method === 'POST' && req.url === '/stock-alert') {
    logger.info({ event: 'stock.alert.trigger.http' }, '🔁 Stock alert triggered via HTTP');
    void runStockAlerts('manual');
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'started' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/delivery-report') {
    logger.info({ event: 'delivery.report.trigger.http' }, '🔁 Delivery report triggered via HTTP');
    void runDeliveryReport('manual');
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'started' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/notify-tomorrow') {
    logger.info({ event: 'notify.tomorrow.http' }, '🔁 Tomorrow notification triggered via HTTP');
    if (!cleanerBot) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'error', error: 'cleaner bot non configurato' }));
      return;
    }
    const bot = cleanerBot;
    runTomorrowNotification(bot)
      .then((result) => {
        logger.info(
          {
            event: 'notify.tomorrow.complete',
            candidates: result.candidates,
            notified: result.notified,
            skippedNoTelegram: result.skippedNoTelegram,
            warnings: result.warnings.length,
          },
          `tomorrow notification: notified ${result.notified}/${result.candidates}`,
        );
        for (const w of result.warnings.slice(0, 20)) {
          logger.warn({ event: 'notify.tomorrow.warn' }, w);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'done',
            candidates: result.candidates,
            notified: result.notified,
            skippedNoTelegram: result.skippedNoTelegram,
            warnings: result.warnings,
          }),
        );
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error({ event: 'notify.tomorrow.error', err: msg }, 'tomorrow notification failed');
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', error: msg }));
      });
    return;
  }

  if (req.method === 'POST' && req.url === '/notify-couriers-tomorrow') {
    logger.info({ event: 'notify.couriers.tomorrow.http' }, '🔁 Courier tomorrow notification triggered via HTTP');
    if (!courierBot) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'error', error: 'courier bot non configurato' }));
      return;
    }
    runTomorrowCourierNotification()
      .then((result) => {
        logger.info(
          {
            event: 'notify.couriers.tomorrow.complete',
            candidates: result.candidates,
            notified: result.notified,
            skippedNoTelegram: result.skippedNoTelegram,
            warnings: result.warnings.length,
          },
          `courier tomorrow notification: notified ${result.notified}/${result.candidates}`,
        );
        for (const w of result.warnings.slice(0, 20)) {
          logger.warn({ event: 'notify.couriers.tomorrow.warn' }, w);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'done',
            candidates: result.candidates,
            notified: result.notified,
            skippedNoTelegram: result.skippedNoTelegram,
            warnings: result.warnings,
          }),
        );
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error({ event: 'notify.couriers.tomorrow.error', err: msg }, 'courier tomorrow notification failed');
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', error: msg }));
      });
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
}, { timezone: 'Europe/Rome' });
logger.info({ event: 'scheduler.start', schedule: SYNC_SCHEDULE, timezone: 'Europe/Rome' }, `Airtable scheduler armed with "${SYNC_SCHEDULE}" (Europe/Rome)`);

const icalTask = cron.schedule(ICAL_SCHEDULE, () => {
  void tickIcal('cron');
}, { timezone: 'Europe/Rome' });
logger.info({ event: 'scheduler.ical.start', schedule: ICAL_SCHEDULE, timezone: 'Europe/Rome' }, `iCal scheduler armed with "${ICAL_SCHEDULE}" (Europe/Rome)`);

// === Telegram bots ===
let cleanerBot: Bot | null = null;
let magazzinoBot: Bot | null = null;
let managerBot: Bot | null = null;
let hostBot: Bot | null = null;
let courierBot: Bot | null = null;

async function runStockAlerts(trigger: string) {
  if (!STOCK_ALERTS_ENABLED) {
    logger.info(
      { event: 'stock.alert.skipped', trigger },
      'stock alerts disabled by config',
    );
    return;
  }
  try {
    const result = await checkStockAndAlert();
    logger.info(
      {
        event: 'stock.alert',
        trigger,
        checked: result.checked,
        lowStock: result.lowStock,
        alertsCreated: result.alertsCreated,
      },
      `stock alerts: ${result.lowStock} low, ${result.alertsCreated} new alerts`,
    );
    for (const w of result.warnings.slice(0, 10)) {
      logger.warn({ event: 'stock.alert.warn' }, w);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ event: 'stock.alert.error', err: msg }, 'stock alert failed');
  }
}

async function runAfternoonNotification() {
  logger.info({ event: 'afternoon.start' }, 'afternoon: generate deliveries + dispatch');
  try {
    const gen = await generateDeliveriesForTomorrow();
    logger.info(
      {
        event: 'afternoon.generated',
        bookings: gen.bookingsFound,
        created: gen.created,
        skippedExisting: gen.skippedExisting,
      },
      `generated ${gen.created} deliveries (${gen.skippedExisting} existing skipped)`,
    );
    for (const w of gen.warnings.slice(0, 10)) {
      logger.warn({ event: 'afternoon.warn' }, w);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ event: 'afternoon.gen.error', err: msg }, 'delivery generation failed');
    return;
  }

  await runDeliveryReport('afternoon');
}

async function runDeliveryReport(trigger: string) {
  if (!magazzinoBot) {
    logger.info({ event: 'delivery.report.skip.bot', trigger }, 'no magazzino bot, skipping delivery report');
    return;
  }
  const tomorrow = new Date();
  tomorrow.setHours(0, 0, 0, 0);
  tomorrow.setDate(tomorrow.getDate() + 1);
  try {
    const result = await generateDeliveryReport(tomorrow, magazzinoBot);
    logger.info(
      {
        event: 'delivery.report.sent',
        trigger,
        apartmentsCount: result.apartmentsCount,
        totalItems: result.totalItems,
        warehousesNotified: result.warehousesNotified,
        messagesSent: result.messagesSent,
        deliveriesCreated: result.deliveriesCreated,
      },
      `delivery report: ${result.apartmentsCount} apt, ${result.totalItems} items, ${result.warehousesNotified} warehouses`,
    );
    for (const w of result.warnings.slice(0, 10)) {
      logger.warn({ event: 'delivery.report.warn', trigger }, w);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ event: 'delivery.report.error', trigger, err: msg }, 'delivery report failed');
  }
}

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
}, { timezone: 'Europe/Rome' });
logger.info(
  { event: 'scheduler.morning.start', schedule: MORNING_NOTIFICATION_SCHEDULE, timezone: 'Europe/Rome' },
  `Morning notification cron armed with "${MORNING_NOTIFICATION_SCHEDULE}" (Europe/Rome)`,
);

const afternoonTask = cron.schedule(AFTERNOON_NOTIFICATION_SCHEDULE, () => {
  void runAfternoonNotification();
}, { timezone: 'Europe/Rome' });
logger.info(
  { event: 'scheduler.afternoon.start', schedule: AFTERNOON_NOTIFICATION_SCHEDULE, timezone: 'Europe/Rome' },
  `Afternoon notification cron armed with "${AFTERNOON_NOTIFICATION_SCHEDULE}" (Europe/Rome)`,
);

if (TELEGRAM_CLEANER_TOKEN) {
  cleanerBot = createCleanerBot(TELEGRAM_CLEANER_TOKEN);
  cleanerBot
    .start({ drop_pending_updates: false, onStart: (info) => {
      logger.info({ event: 'bot.cleaner.start', username: info.username }, `Cleaner bot @${info.username} started`);
    }})
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ event: 'bot.cleaner.start.error', err: msg }, 'Cleaner bot failed to start');
    });
} else {
  logger.warn({ event: 'bot.cleaner.skip' }, 'TELEGRAM_CLEANER_BOT_TOKEN non configurato, cleaner bot disabilitato');
}

if (TELEGRAM_MAGAZZINO_TOKEN) {
  magazzinoBot = createMagazzinoBot(TELEGRAM_MAGAZZINO_TOKEN);
  magazzinoBot
    .start({ drop_pending_updates: false, onStart: (info) => {
      logger.info({ event: 'bot.magazzino.start', username: info.username }, `Magazzino bot @${info.username} started`);
    }})
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ event: 'bot.magazzino.start.error', err: msg }, 'Magazzino bot failed to start');
    });
} else {
  logger.warn({ event: 'bot.magazzino.skip' }, 'TELEGRAM_MAGAZZINO_BOT_TOKEN non configurato, magazzino bot disabilitato');
}

if (TELEGRAM_MANAGER_TOKEN) {
  managerBot = createManagerBot(TELEGRAM_MANAGER_TOKEN);
  setManagerBot(managerBot);
  managerBot
    .start({ drop_pending_updates: false, onStart: (info) => {
      logger.info({ event: 'bot.manager.start', username: info.username }, `Manager bot @${info.username} started`);
    }})
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ event: 'bot.manager.start.error', err: msg }, 'Manager bot failed to start');
    });
} else {
  logger.warn({ event: 'bot.manager.skip' }, 'TELEGRAM_MANAGER_BOT_TOKEN non configurato, manager bot disabilitato');
}

if (TELEGRAM_HOST_TOKEN) {
  hostBot = createHostBot(TELEGRAM_HOST_TOKEN);
  setHostBot(hostBot);
  hostBot
    .start({ drop_pending_updates: false, onStart: (info) => {
      logger.info({ event: 'bot.host.start', username: info.username }, `Host bot @${info.username} started`);
    }})
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ event: 'bot.host.start.error', err: msg }, 'Host bot failed to start');
    });
} else {
  logger.warn({ event: 'bot.host.skip' }, 'TELEGRAM_HOST_BOT_TOKEN non configurato, host bot disabilitato');
}

if (TELEGRAM_COURIER_TOKEN) {
  courierBot = createCourierBot(TELEGRAM_COURIER_TOKEN);
  setCourierBot(courierBot);
  courierBot
    .start({ drop_pending_updates: false, onStart: (info) => {
      logger.info({ event: 'bot.courier.start', username: info.username }, `Courier bot @${info.username} started`);
    }})
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ event: 'bot.courier.start.error', err: msg }, 'Courier bot failed to start');
    });
} else {
  logger.warn({ event: 'bot.courier.skip' }, 'TELEGRAM_COURIER_BOT_TOKEN non configurato, courier bot disabilitato');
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
  afternoonTask.stop();

  if (cleanerBot) {
    try {
      await cleanerBot.stop();
      logger.info({ event: 'bot.cleaner.stop' }, 'Cleaner bot stopped');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ event: 'bot.cleaner.stop.error', err: msg }, 'Cleaner bot stop error');
    }
  }
  if (magazzinoBot) {
    try {
      await magazzinoBot.stop();
      logger.info({ event: 'bot.magazzino.stop' }, 'Magazzino bot stopped');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ event: 'bot.magazzino.stop.error', err: msg }, 'Magazzino bot stop error');
    }
  }
  if (managerBot) {
    try {
      setManagerBot(null);
      await managerBot.stop();
      logger.info({ event: 'bot.manager.stop' }, 'Manager bot stopped');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ event: 'bot.manager.stop.error', err: msg }, 'Manager bot stop error');
    }
  }
  if (hostBot) {
    try {
      setHostBot(null);
      await hostBot.stop();
      logger.info({ event: 'bot.host.stop' }, 'Host bot stopped');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ event: 'bot.host.stop.error', err: msg }, 'Host bot stop error');
    }
  }
  if (courierBot) {
    try {
      setCourierBot(null);
      await courierBot.stop();
      logger.info({ event: 'bot.courier.stop' }, 'Courier bot stopped');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ event: 'bot.courier.stop.error', err: msg }, 'Courier bot stop error');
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
