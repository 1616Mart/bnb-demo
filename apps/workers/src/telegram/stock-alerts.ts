import { AlertSeverity, AlertType, LinenType } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"
import { createAlert } from "../alerts/alert-service.js"

const LINEN_LABELS: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrimoniale",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "Asciugamano doccia",
  ASCIUGAMANO_VISO: "Asciugamano viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asciugamano viso piccolo",
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

export type StockAlertResult = {
  checked: number
  lowStock: number
  alertsCreated: number
  warnings: string[]
}

/**
 * Calcola lo stock distribuito vs residuo per ogni LinenType e instrada gli
 * alert via createAlert(). L'alert-service ha il dedup di 6h per STOCK_LOW.
 */
export async function checkStockAndAlert(): Promise<StockAlertResult> {
  const warnings: string[] = []
  const stocks = await prisma.warehouseStock.findMany({
    orderBy: { linenType: "asc" },
  })

  const distributedByType = await prisma.kitItem.groupBy({
    by: ["linenType"],
    _sum: { quantity: true },
  })
  const distMap = new Map<LinenType, number>()
  for (const r of distributedByType) {
    distMap.set(r.linenType, r._sum.quantity ?? 0)
  }

  let lowStock = 0
  let alertsCreated = 0

  for (const stock of stocks) {
    const distributed = distMap.get(stock.linenType) ?? 0
    const residual = stock.total - distributed
    if (residual >= stock.minThreshold) continue
    lowStock++

    const alert = await createAlert({
      type: AlertType.STOCK_LOW,
      severity: AlertSeverity.WARNING,
      title: `Stock basso: ${LINEN_LABELS[stock.linenType]}`,
      message: `Residuo ${residual} su ${stock.total} totali. Soglia: ${stock.minThreshold}.`,
      contextJson: {
        linenType: stock.linenType,
        total: stock.total,
        distributed,
        residual,
        minThreshold: stock.minThreshold,
      },
      dedupKey: `stock:${stock.linenType}`,
    })
    if (alert) {
      alertsCreated++
      await prisma.warehouseStock.update({
        where: { id: stock.id },
        data: { lastAlertSent: new Date() },
      })
    }
  }

  return { checked: stocks.length, lowStock, alertsCreated, warnings }
}
