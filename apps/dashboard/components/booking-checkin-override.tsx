"use client"

import { useId, useState } from "react"
import { Loader2 } from "lucide-react"

import { demoAction } from "@/lib/demo"
import { cn } from "@/lib/utils"

type OverrideChoice = "default" | "yes" | "no"

type Props = {
  bookingId: string
  apartmentDefault: boolean
  currentOverride: boolean | null
}

function choiceFrom(o: boolean | null): OverrideChoice {
  if (o === null) return "default"
  return o ? "yes" : "no"
}

function valueFromChoice(c: OverrideChoice): boolean | null {
  if (c === "default") return null
  return c === "yes"
}

export function BookingCheckinOverride({
  bookingId,
  apartmentDefault,
  currentOverride,
}: Props) {
  const groupName = useId()
  const [choice, setChoice] = useState<OverrideChoice>(() =>
    choiceFrom(currentOverride),
  )
  const [saving] = useState(false)

  function persist(next: OverrideChoice) {
    // VERSIONE DEMO: nessuna scrittura reale. La selezione è solo locale.
    setChoice(next)
    demoAction()
  }

  const options: Array<{ value: OverrideChoice; label: string }> = [
    {
      value: "default",
      label: `Default apt (${apartmentDefault ? "SI" : "NO"})`,
    },
    { value: "yes", label: "SI di persona" },
    { value: "no", label: "NO" },
  ]

  return (
    <div className="inline-flex items-center gap-1.5">
      <div className="inline-flex overflow-hidden rounded-md border border-border text-xs">
        {options.map((opt, i) => {
          const active = choice === opt.value
          return (
            <label
              key={opt.value}
              className={cn(
                "cursor-pointer px-2.5 py-1 transition-colors",
                i > 0 && "border-l border-border",
                active
                  ? "bg-brand-red text-white"
                  : "bg-card text-muted-foreground hover:bg-accent",
                saving && "pointer-events-none opacity-60",
              )}
            >
              <input
                type="radio"
                className="sr-only"
                name={groupName}
                value={opt.value}
                checked={active}
                onChange={() => persist(opt.value)}
                disabled={saving}
              />
              {opt.label}
            </label>
          )
        })}
      </div>
      {saving ? (
        <Loader2 className="size-3 animate-spin text-muted-foreground" />
      ) : null}
    </div>
  )
}
