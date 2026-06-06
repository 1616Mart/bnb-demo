export const DEMO_MODE = process.env.DEMO_MODE === "true"

if (DEMO_MODE) {
  console.log(
    "🧪 DEMO_MODE attivo: nessuna scrittura su DB per LinenMovement/LinenStock/Cleaning.status",
  )
}
