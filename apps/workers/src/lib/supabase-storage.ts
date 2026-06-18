import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const BUCKET = process.env.SUPABASE_BUCKET ?? "cleaning-photos"

let cachedClient: SupabaseClient | null = null

function getClient(): SupabaseClient {
  if (cachedClient) return cachedClient
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY devono essere configurati",
    )
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cachedClient
}

export type CleaningPhotoKind = "bathroom" | "kitchen"

export type UploadedPhoto = {
  publicUrl: string
  path: string
}

/**
 * Carica una foto di pulizia sul bucket Supabase Storage e ritorna il public
 * URL. Il bucket "cleaning-photos" deve essere già creato con accesso public
 * read e RLS configurata di conseguenza.
 */
export async function uploadCleaningPhoto(
  cleaningId: string,
  kind: CleaningPhotoKind,
  buffer: Buffer,
  contentType = "image/jpeg",
): Promise<UploadedPhoto> {
  const path = `cleanings/${cleaningId}/${kind}-${Date.now()}.jpg`
  const client = getClient()

  const { error } = await client.storage
    .from(BUCKET)
    .upload(path, buffer, {
      contentType,
      cacheControl: "2592000", // 30 giorni
      upsert: false,
    })
  if (error) {
    throw new Error(`Supabase upload fallito: ${error.message}`)
  }

  const { data } = client.storage.from(BUCKET).getPublicUrl(path)
  if (!data.publicUrl) {
    throw new Error("Supabase non ha ritornato publicUrl")
  }
  return { publicUrl: data.publicUrl, path }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  )
}
