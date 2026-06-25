import { toast } from "sonner"

/**
 * VERSIONE DEMO STATICA.
 *
 * Helper condiviso per le azioni di scrittura disattivate: i bottoni restano
 * visibili e cliccabili ma, invece di eseguire la mutation reale, mostrano un
 * toast informativo.
 */
export const DEMO_MESSAGE = "Funzione disponibile nella versione completa"

export function demoAction(): void {
  toast(DEMO_MESSAGE)
}
