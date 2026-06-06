"use client"

import L from "leaflet"
import "leaflet/dist/leaflet.css"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMapEvents,
} from "react-leaflet"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type GeocodeStatus =
  | "OK"
  | "MANUAL"
  | "NEEDS_REVIEW"
  | "FAILED"
  | "PENDING"

type ApartmentMap = {
  id: string
  name: string
  address: string
  latitude: number | null
  longitude: number | null
  geocodeStatus: GeocodeStatus
  maxGuests: number
  host: { name: string } | null
  zone: { name: string } | null
}

type SearchHit = {
  displayName: string
  latitude: number
  longitude: number
  type?: string
}

type PendingPick = {
  aptId: string
  aptName: string
  lat: number
  lon: number
}

const STATUS_COLOR: Record<GeocodeStatus, string> = {
  OK: "#16a34a",
  MANUAL: "#16a34a",
  NEEDS_REVIEW: "#eab308",
  FAILED: "#dc2626",
  PENDING: "#ea580c",
}

function makeIcon(color: string): L.DivIcon {
  const html = `<div style="background:${color};width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid white;box-shadow:0 0 4px rgba(0,0,0,0.45);"></div>`
  return L.divIcon({
    className: "map-pin",
    html,
    iconSize: [22, 22],
    iconAnchor: [11, 20],
    popupAnchor: [0, -18],
  })
}

const PENDING_ICON = L.divIcon({
  className: "map-pin-pending",
  html: `<div style="background:#3b82f6;width:24px;height:24px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid white;box-shadow:0 0 6px rgba(0,0,0,0.5);animation:pulse 1.2s infinite;"></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 22],
  popupAnchor: [0, -20],
})

function MapClickListener({
  onClick,
}: {
  onClick: (lat: number, lon: number) => void
}) {
  useMapEvents({
    click(e) {
      onClick(e.latlng.lat, e.latlng.lng)
    },
  })
  return null
}

export function MapView() {
  const [apts, setApts] = useState<ApartmentMap[]>([])
  const [loading, setLoading] = useState(true)
  const [pickerTargetId, setPickerTargetId] = useState<string | null>(null)
  const [pendingPick, setPendingPick] = useState<PendingPick | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState<Record<string, string>>({})
  const [searchResults, setSearchResults] = useState<
    Record<string, SearchHit[]>
  >({})
  const [searchingId, setSearchingId] = useState<string | null>(null)

  const pendingMarkerRef = useRef<L.Marker | null>(null)

  useEffect(() => {
    fetch("/api/apartments/map")
      .then(async (r) => {
        const j = (await r.json()) as {
          success: boolean
          data?: ApartmentMap[]
          error?: string
        }
        if (!j.success || !j.data) {
          toast.error(j.error ?? "Errore caricamento mappa")
          return
        }
        setApts(j.data)
      })
      .catch(() => toast.error("Errore di rete"))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (pendingPick) {
      pendingMarkerRef.current?.openPopup()
    }
  }, [pendingPick])

  const withCoords = useMemo(
    () => apts.filter((a) => a.latitude !== null && a.longitude !== null),
    [apts],
  )
  const withoutCoords = useMemo(
    () => apts.filter((a) => a.latitude === null || a.longitude === null),
    [apts],
  )

  const okCount = apts.filter(
    (a) => a.geocodeStatus === "OK" || a.geocodeStatus === "MANUAL",
  ).length
  const needsReviewCount = apts.filter(
    (a) => a.geocodeStatus === "NEEDS_REVIEW",
  ).length
  const failedCount = apts.filter(
    (a) =>
      a.geocodeStatus === "FAILED" ||
      (a.geocodeStatus === "PENDING" && a.latitude === null),
  ).length

  async function saveCoords(
    aptId: string,
    latitude: number,
    longitude: number,
  ) {
    setSavingId(aptId)
    try {
      const res = await fetch(`/api/apartments/${aptId}/coordinates`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude, longitude }),
      })
      const j = (await res.json()) as {
        success: boolean
        data?: ApartmentMap
        error?: string
      }
      if (!j.success || !j.data) {
        toast.error(j.error ?? "Errore salvataggio")
        return
      }
      const updated = j.data
      toast.success("Coordinate salvate")
      setApts((prev) => prev.map((a) => (a.id === aptId ? updated : a)))
      setPickerTargetId((current) => (current === aptId ? null : current))
      setPendingPick((current) =>
        current && current.aptId === aptId ? null : current,
      )
      setSearchQuery((prev) => {
        const next = { ...prev }
        delete next[aptId]
        return next
      })
      setSearchResults((prev) => {
        const next = { ...prev }
        delete next[aptId]
        return next
      })
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSavingId(null)
    }
  }

  function handleMapClick(lat: number, lon: number) {
    if (!pickerTargetId) return
    const apt = apts.find((a) => a.id === pickerTargetId)
    if (!apt) return
    setPendingPick({
      aptId: apt.id,
      aptName: apt.name,
      lat,
      lon,
    })
  }

  async function runSearch(aptId: string) {
    const q = (searchQuery[aptId] ?? "").trim()
    if (q.length < 3) {
      toast.error("Query troppo corta (min 3 caratteri)")
      return
    }
    setSearchingId(aptId)
    try {
      const res = await fetch(
        `/api/geocode/search?q=${encodeURIComponent(q)}`,
      )
      const j = (await res.json()) as {
        success: boolean
        data?: SearchHit[]
        error?: string
      }
      if (!j.success || !j.data) {
        toast.error(j.error ?? "Ricerca fallita")
        return
      }
      setSearchResults((prev) => ({ ...prev, [aptId]: j.data ?? [] }))
      if ((j.data ?? []).length === 0) {
        toast.info("Nessun risultato")
      }
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSearchingId(null)
    }
  }

  return (
    <div className="flex h-[calc(100vh-14rem)] gap-4">
      <div className="relative flex-1 overflow-hidden rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Caricamento mappa…
          </div>
        ) : (
          <MapContainer
            center={[45.4642, 9.19]}
            zoom={11}
            style={{ height: "100%", width: "100%" }}
            scrollWheelZoom
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {pickerTargetId && !pendingPick && (
              <MapClickListener onClick={handleMapClick} />
            )}
            {withCoords.map((apt) => (
              <Marker
                key={apt.id}
                position={[apt.latitude!, apt.longitude!]}
                icon={makeIcon(STATUS_COLOR[apt.geocodeStatus])}
              >
                <Popup>
                  <div className="space-y-0.5 text-xs">
                    <div className="text-sm font-semibold">🏠 {apt.name}</div>
                    <div>📍 {apt.address}</div>
                    <div>👤 Host: {apt.host?.name ?? "—"}</div>
                    <div>📍 Zona: {apt.zone?.name ?? "—"}</div>
                    <div>🛏 Max ospiti: {apt.maxGuests}</div>
                    {apt.geocodeStatus === "NEEDS_REVIEW" && (
                      <div className="mt-1 inline-block rounded bg-yellow-100 px-1.5 py-0.5 text-[11px] text-yellow-800">
                        ⚠️ Da rivedere
                      </div>
                    )}
                    <Link
                      href={`/apartments/${apt.id}`}
                      className="mt-1 block text-blue-600 underline"
                    >
                      Dettaglio →
                    </Link>
                  </div>
                </Popup>
              </Marker>
            ))}
            {pendingPick && (
              <Marker
                position={[pendingPick.lat, pendingPick.lon]}
                icon={PENDING_ICON}
                ref={(ref) => {
                  pendingMarkerRef.current = ref
                }}
              >
                <Popup
                  closeButton={false}
                  closeOnClick={false}
                  autoClose={false}
                >
                  <div className="space-y-2 text-xs">
                    <div className="text-sm font-semibold">
                      Salvare <span className="text-blue-600">{pendingPick.aptName}</span> qui?
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      lat {pendingPick.lat.toFixed(6)} · lon {pendingPick.lon.toFixed(6)}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        disabled={savingId === pendingPick.aptId}
                        onClick={() =>
                          void saveCoords(
                            pendingPick.aptId,
                            pendingPick.lat,
                            pendingPick.lon,
                          )
                        }
                      >
                        ✅ Conferma
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setPendingPick(null)}
                      >
                        ❌ Annulla
                      </Button>
                    </div>
                  </div>
                </Popup>
              </Marker>
            )}
          </MapContainer>
        )}

        <div className="pointer-events-none absolute right-4 top-4 z-[1000] flex flex-col gap-1 rounded-lg bg-white/95 p-3 text-xs font-medium shadow">
          <div className="flex items-center gap-2">
            <span
              className="size-2 rounded-full"
              style={{ background: STATUS_COLOR.OK }}
            />
            ✅ OK {okCount}
          </div>
          <div className="flex items-center gap-2">
            <span
              className="size-2 rounded-full"
              style={{ background: STATUS_COLOR.NEEDS_REVIEW }}
            />
            ⚠️ Da rivedere {needsReviewCount}
          </div>
          <div className="flex items-center gap-2">
            <span
              className="size-2 rounded-full"
              style={{ background: STATUS_COLOR.FAILED }}
            />
            🚫 Da sistemare {failedCount}
          </div>
        </div>

        {pickerTargetId && !pendingPick && (
          <div className="absolute left-4 top-4 z-[1000] flex items-center gap-2 rounded-lg bg-white/95 px-3 py-2 text-xs shadow">
            <span>👆 Clicca un punto sulla mappa per impostare le coordinate</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPickerTargetId(null)}
            >
              Annulla
            </Button>
          </div>
        )}
      </div>

      <aside className="flex w-96 shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">
            Senza coordinate ({withoutCoords.length})
          </h2>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {withoutCoords.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Tutti gli apt hanno coordinate 🎉
            </p>
          ) : (
            <ul className="space-y-3">
              {withoutCoords.map((apt) => {
                const query = searchQuery[apt.id] ?? apt.address
                const results = searchResults[apt.id] ?? []
                const isPicker = pickerTargetId === apt.id
                const isSearching = searchingId === apt.id
                return (
                  <li
                    key={apt.id}
                    className={cn(
                      "rounded-lg border p-3 text-sm transition-colors",
                      isPicker
                        ? "border-blue-500 bg-blue-50/60"
                        : "border-border",
                    )}
                  >
                    <div className="font-medium">{apt.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {apt.address}
                    </div>
                    <div className="mt-1">
                      <Badge variant="warning">{apt.geocodeStatus}</Badge>
                    </div>

                    {isPicker && (
                      <div className="mt-2 rounded-md border border-blue-300 bg-white px-2 py-1 text-[11px] text-blue-700">
                        👆 Clicca un punto sulla mappa per impostare le coordinate
                      </div>
                    )}

                    <div className="mt-3 flex gap-2">
                      <Input
                        placeholder="Indirizzo da cercare…"
                        value={query}
                        onChange={(e) =>
                          setSearchQuery((prev) => ({
                            ...prev,
                            [apt.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            void runSearch(apt.id)
                          }
                        }}
                      />
                      <Button
                        size="sm"
                        disabled={isSearching}
                        onClick={() => void runSearch(apt.id)}
                      >
                        🔍 Cerca
                      </Button>
                    </div>

                    {results.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {results.map((hit, idx) => (
                          <li key={`${apt.id}:${idx}`}>
                            <button
                              type="button"
                              disabled={savingId === apt.id}
                              onClick={() =>
                                void saveCoords(
                                  apt.id,
                                  hit.latitude,
                                  hit.longitude,
                                )
                              }
                              className="w-full rounded-md border border-border px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-accent disabled:opacity-50"
                            >
                              <div className="line-clamp-2">
                                {hit.displayName}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                lat {hit.latitude.toFixed(5)} · lon{" "}
                                {hit.longitude.toFixed(5)}
                                {hit.type ? ` · ${hit.type}` : ""}
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant={isPicker ? "secondary" : "outline"}
                        onClick={() => {
                          if (isPicker) {
                            setPickerTargetId(null)
                            setPendingPick(null)
                          } else {
                            setPickerTargetId(apt.id)
                            setPendingPick(null)
                          }
                        }}
                      >
                        📍 {isPicker ? "Annulla picker" : "Clicca sulla mappa"}
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  )
}
