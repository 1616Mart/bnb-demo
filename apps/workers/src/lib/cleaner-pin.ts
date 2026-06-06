import { prisma } from "../airtable-sync.js"

/**
 * Genera un PIN a 6 cifre univoco tra i cleaner attivi.
 * Riprova fino a 20 volte. Se fallisce, lancia errore.
 */
export async function generateUniqueCleanerPin(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000))
    const existing = await prisma.cleaner.findFirst({
      where: { pin, active: true },
      select: { id: true },
    })
    if (!existing) return pin
  }
  throw new Error("Impossibile generare PIN univoco dopo 20 tentativi")
}
