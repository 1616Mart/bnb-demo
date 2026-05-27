"use client"

import { RefreshCw } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

export function Header() {
  return (
    <header className="flex h-14 items-center justify-between border-b bg-background px-6">
      <div className="text-base font-semibold tracking-tight">bnb-ops</div>
      <div className="flex items-center gap-3">
        <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
          Sync OK · 2 min fa
        </Badge>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            // collegato in una fase successiva
          }}
        >
          <RefreshCw className="size-4" />
          Sincronizza ora
        </Button>
      </div>
    </header>
  )
}
