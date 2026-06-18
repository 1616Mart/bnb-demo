"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Bell,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Crown,
  Home,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Sparkles,
  Truck,
  Warehouse,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"

type NavLink = {
  kind: "link"
  href: string
  label: string
  icon: LucideIcon
}

type NavGroup = {
  kind: "group"
  key: string
  label: string
  icon: LucideIcon
  children: Array<{ href: string; label: string; icon: LucideIcon }>
}

type NavItem = NavLink | NavGroup

const NAV_ITEMS: NavItem[] = [
  { kind: "link", href: "/", label: "Home", icon: Home },
  { kind: "link", href: "/apartments", label: "Appartamenti", icon: Building2 },
  { kind: "link", href: "/calendar", label: "Calendario", icon: Calendar },
  { kind: "link", href: "/tomorrow", label: "Pulizie domani", icon: CalendarCheck },
  { kind: "link", href: "/zones", label: "Zone", icon: MapPin },
  { kind: "link", href: "/linen", label: "Biancheria", icon: Package },
  { kind: "link", href: "/warehouse", label: "Magazzino", icon: Warehouse },
  { kind: "link", href: "/deliveries", label: "Consegne", icon: Truck },
  { kind: "link", href: "/alerts", label: "Alert", icon: Bell },
  {
    kind: "group",
    key: "pin-telegram",
    label: "PIN Telegram",
    icon: KeyRound,
    children: [
      { href: "/cleaners", label: "Cleaner", icon: Sparkles },
      { href: "/managers", label: "Manager", icon: Crown },
      { href: "/couriers", label: "Fattorini", icon: Truck },
      { href: "/hosts", label: "Host", icon: Home },
    ],
  },
]

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/"
  return pathname === href || pathname.startsWith(`${href}/`)
}

const STORAGE_KEY = "sidebar-group-state"

export function Sidebar() {
  const pathname = usePathname()
  // Explicit toggle state per group, hydrated from localStorage on mount.
  // When a group has no explicit value, default = open iff a child route is active.
  const [explicit, setExplicit] = useState<Record<string, boolean>>({})
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setHydrated(true)
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
          setExplicit(parsed as Record<string, boolean>)
        }
      }
    } catch {
      // ignore — localStorage unavailable or bad JSON
    }
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(explicit))
    } catch {
      // ignore
    }
  }, [explicit, hydrated])

  function groupIsOpen(group: NavGroup): boolean {
    const hasActiveChild = group.children.some((c) =>
      isActive(pathname, c.href),
    )
    const e = explicit[group.key]
    if (e !== undefined) return e
    return hasActiveChild
  }

  function toggleGroup(group: NavGroup) {
    setExplicit((prev) => ({ ...prev, [group.key]: !groupIsOpen(group) }))
  }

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

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {NAV_ITEMS.map((item) => {
          if (item.kind === "link") {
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
          }

          const GroupIcon = item.icon
          const open = groupIsOpen(item)
          const groupHasActive = item.children.some((c) =>
            isActive(pathname, c.href),
          )

          return (
            <div key={item.key}>
              <button
                type="button"
                onClick={() => toggleGroup(item)}
                aria-expanded={open}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  groupHasActive
                    ? "text-white"
                    : "text-white/70 hover:bg-white/10 hover:text-white",
                )}
              >
                <GroupIcon className="size-4" />
                <span className="flex-1 text-left">{item.label}</span>
                <ChevronDown
                  className={cn(
                    "size-4 transition-transform duration-200",
                    open && "rotate-180",
                  )}
                />
              </button>
              <div
                className={cn(
                  "grid transition-[grid-template-rows] duration-200 ease-out",
                  open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div className="overflow-hidden">
                  <div className="space-y-0.5 pt-1">
                    {item.children.map((child) => {
                      const ChildIcon = child.icon
                      const active = isActive(pathname, child.href)
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          tabIndex={open ? 0 : -1}
                          className={cn(
                            "flex items-center gap-3 rounded-lg py-1.5 pl-8 pr-3 text-sm font-medium transition-colors",
                            active
                              ? "bg-sidebar-active text-white"
                              : "text-white/60 hover:bg-white/10 hover:text-white",
                          )}
                        >
                          <ChildIcon className="size-3.5" />
                          {child.label}
                        </Link>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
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
