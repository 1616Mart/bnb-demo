import type { PrismaClient } from "@prisma/client"

import { createMockPrisma } from "@/lib/mock/engine"

/**
 * VERSIONE DEMO STATICA.
 *
 * Il client Prisma reale è sostituito da un mock in memoria che legge dati
 * finti (vedi `@/lib/mock/dataset`). Nessuna connessione al database, nessuna
 * variabile d'ambiente richiesta. L'interfaccia è castata a `PrismaClient`
 * così che tutti i call-site (pagine e route API) restino invariati e
 * type-safe.
 */
const globalForPrisma = global as unknown as { prisma: PrismaClient }

export const prisma =
  globalForPrisma.prisma ?? (createMockPrisma() as unknown as PrismaClient)

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma
}
