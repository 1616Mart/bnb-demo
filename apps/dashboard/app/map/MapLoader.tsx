"use client"

import dynamic from "next/dynamic"

const MapView = dynamic(
  () => import("./MapView").then((m) => m.MapView),
  {
    ssr: false,
    loading: () => (
      <div className="h-[calc(100vh-14rem)] animate-pulse rounded-xl border border-border bg-card-muted" />
    ),
  },
)

export default function MapLoader() {
  return <MapView />
}
