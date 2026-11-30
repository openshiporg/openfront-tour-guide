import { Shell } from "@/features/storefront/components/Shell"
import { NotFoundBody } from "@/features/storefront/components/NotFoundBody"

// Any unknown address outside the storefront gets the operator page with a way back, not the bare framework 404.
export default function NotFound() {
  return <Shell><NotFoundBody /></Shell>
}
