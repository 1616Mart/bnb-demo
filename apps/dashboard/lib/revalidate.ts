import { revalidatePath } from "next/cache"

export function revalidateApartments() {
  revalidatePath("/apartments")
  revalidatePath("/apartments/[id]", "page")
}
