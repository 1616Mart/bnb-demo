"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Bell,
  Building2,
  Calendar,
  CalendarCheck,
  Home,
  KeyRound,
  LogOut,
  Map,
  MapPin,
  Package,
  Truck,
  Users,
  UserCog,
  Warehouse,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"

type NavItem = {
  href: string
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/apartments", label: "Appartamenti", icon: Building2 },
  { href: "/map", label: "Mappa", icon: Map },
  { href: "/calendar", label: "Calendario", icon: Calendar },
  { href: "/tomorrow", label: "Pulizie domani", icon: CalendarCheck },
  { href: "/cleaners", label: "Cleaner", icon: Users },
  { href: "/zones", label: "Zone", icon: MapPin },
  { href: "/linen", label: "Biancheria", icon: Package },
  { href: "/warehouse", label: "Magazzino", icon: Warehouse },
  { href: "/deliveries", label: "Consegne", icon: Truck },
  { href: "/couriers", label: "Fattorini", icon: Truck },
  { href: "/alerts", label: "Alert", icon: Bell },
  { href: "/managers", label: "Manager", icon: UserCog },
  { href: "/hosts", label: "Host", icon: KeyRound },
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
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-sidebar text-sidebar-foreground">
      <Link href="/" className="block px-6 py-6">
        <div className="text-2xl font-black uppercase leading-none tracking-tight text-brand-red">
          Mister Help
        </div>
        <div className="mt-1 text-[10px] font-medium uppercase tracking-[0.3em] text-white">
          Group
        </div>
      </Link>

      <nav className="flex-1 space-y-1 px-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = isActive(pathname, item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-active text-white"
                  : "text-white/70 hover:bg-white/10 hover:text-white",
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-red transition-colors hover:bg-brand-red hover:text-white"
        >
          <LogOut className="size-4" />
          Esci
        </button>
      </div>
    </aside>
  )
}
