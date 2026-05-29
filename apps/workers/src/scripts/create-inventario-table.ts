import { config as loadEnv } from "dotenv"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"

import Airtable from "airtable"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const { AIRTABLE_TOKEN, AIRTABLE_BASE_ID } = process.env
if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID) {
  console.error("Missing AIRTABLE_TOKEN or AIRTABLE_BASE_ID")
  process.exit(1)
}

const LINEN_LABELS = [
  "Lenzuolo matrimoniale",
  "Lenzuolo francese",
  "Lenzuolo singolo",
  "Federa",
  "Copripiumino matrimoniale",
  "Copripiumino singolo",
  "Asciugamano doccia",
  "Asciugamano viso",
  "Asciugamano bidet",
  "Scendibagno",
  "Torcione cucina",
  "Carta igienica",
] as const

async function createTable(): Promise<string> {
  const url = `https://api.airtable.com/v0/meta/bases/${AIRTABLE_BASE_ID}/tables`
  const body = {
    name: "Inventario",
    description: "Stock magazzino centrale biancheria",
    fields: [
      // Primary field deve essere testo (Airtable non accetta singleSelect come primary)
      {
        name: "Nome",
        type: "singleLineText",
      },
      {
        name: "Totale",
        type: "number",
        options: { precision: 0 },
      },
      {
        name: "Soglia minima",
        type: "number",
        options: { precision: 0 },
      },
    ],
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${AIRTABLE_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => "")
    if (res.status === 403 || res.status === 401) {
      console.error("\n❌ Permessi insufficienti sul token Airtable.")
      console.error("   Il PAT deve avere gli scope: schema.bases:read + schema.bases:write")
      console.error("   Crea un nuovo PAT con questi scope qui: https://airtable.com/create/tokens")
      console.error("   Aggiorna AIRTABLE_TOKEN in apps/workers/.env\n")
    }
    throw new Error(`Airtable Meta API HTTP ${res.status}: ${text}`)
  }
  const data = (await res.json()) as { id: string; name: string }
  return data.id
}

async function populateTable(tableId: string) {
  const base = new Airtable({ apiKey: AIRTABLE_TOKEN }).base(AIRTABLE_BASE_ID!)
  for (const label of LINEN_LABELS) {
    await base(tableId).create(
      {
        Nome: label,
        Totale: 100,
        "Soglia minima": 20,
      },
      { typecast: true },
    )
    console.log(`  + ${label}`)
  }
}

async function main() {
  console.log("Creazione tabella Inventario su Airtable...")
  const tableId = await createTable()
  console.log(`✅ Tabella creata: id=${tableId}`)
  console.log("\nPopolamento iniziale (12 righe, Totale=100, Soglia=20):")
  await populateTable(tableId)
  console.log("\n🎯 Setup completato.")
  console.log(`\nAggiungi a apps/workers/.env:`)
  console.log(`AIRTABLE_TABLE_INVENTARIO=${tableId}\n`)
}

main().catch((err) => {
  console.error("Errore:", err instanceof Error ? err.message : err)
  process.exit(1)
})
