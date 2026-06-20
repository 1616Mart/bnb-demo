/**
 * Patterns that identify a calendar event as a *block* / owner-use / maintenance
 * entry rather than a real guest booking. Matched case-insensitively as a
 * substring against the event summary + description.
 *
 * Shared between the live iCal parser (ical-sync.ts) and the backfill script
 * (scripts/fix-block-bookings.ts) so both classify identically.
 */
export const BLOCK_PATTERNS = [
  "bloccata",
  "blocco",
  "blocked",
  "closed period",
  "closed",
  "not available",
  "unavailable",
  "proprietario",
  "owner",
  "parenti",
  "cugino",
  "cugina",
  "amici",
  "famiglia",
  "family",
  "manutenzione",
  "maintenance",
] as const

export function isBlockEvent(
  summary: string | null | undefined,
  description: string | null | undefined,
): boolean {
  const text = `${summary ?? ""} ${description ?? ""}`.toLowerCase()
  return BLOCK_PATTERNS.some((p) => text.includes(p))
}
