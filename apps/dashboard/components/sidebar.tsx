"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Building2,
  Calendar,
  Home,
  LogOut,
  MapPin,
  Package,
  Users,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

type NavItem = {
  href: string
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/apartments", label: "Appartamenti", icon: Building2 },
  { href: "/calendar", label: "Calendario", icon: Calendar },
  { href: "/cleaners", label: "Cleaner", icon: Users },
  { href: "/zones", label: "Zone", icon: MapPin },
  { href: "/linen", label: "Biancheria", icon: Package },
]

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/"
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function Sidebar() {
  const pathname = usePathname()

  async function handleLogout() {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" })
      if (!res.ok) {
        toast.error("Errore durante il logout")
        return
      }
      window.location.href = "/login"
    } catch {
      toast.error("Errore di rete")
    }
  }

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r bg-slate-50">
      <div className="px-6 py-5">
        <Link href="/" className="text-xl font-bold tracking-tight">
          bnb-ops
        </Link>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = isActive(pathname, item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-slate-200 text-slate-900"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          )
        })}
      </nav>
      <div className="border-t p-3">
        <Button
          variant="ghost"
          className="w-full justify-start gap-3 text-slate-600"
          onClick={handleLogout}
        >
          <LogOut className="size-4" />
          Esci
        </Button>
      </div>
    </aside>
  )
}
