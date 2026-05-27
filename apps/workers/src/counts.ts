import { PrismaClient } from '@bnb-ops/db';
import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

async function main() {
  const [zones, hosts, apts, kit, stock, ical, cleaners, cz] = await Promise.all([
    prisma.zone.count(),
    prisma.host.count(),
    prisma.apartment.count(),
    prisma.kitItem.count(),
    prisma.linenStock.count(),
    prisma.icalUrl.count(),
    prisma.cleaner.count(),
    prisma.cleanerZone.count(),
  ]);
  console.log(`Zone:         ${zones}`);
  console.log(`Host:         ${hosts}`);
  console.log(`Apartment:    ${apts}`);
  console.log(`KitItem:      ${kit}`);
  console.log(`LinenStock:   ${stock}`);
  console.log(`IcalUrl:      ${ical}`);
  console.log(`Cleaner:      ${cleaners}`);
  console.log(`CleanerZone:  ${cz}`);
}

main().finally(() => prisma.$disconnect());
