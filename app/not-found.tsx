import Link from 'next/link'
import { Shell } from '@/features/storefront/components/Shell'

// Any unknown address gets the operator's own page with a way back, not the bare framework 404.
export default function NotFound() {
  return (
    <Shell>
      <div className="mx-auto max-w-2xl space-y-3 px-5 py-12">
        <h1 className="text-2xl font-extrabold tracking-tight">Page not found</h1>
        <p className="text-sm">That address does not lead anywhere. The tour or page may have moved.</p>
        <p className="flex flex-wrap gap-x-6 text-sm"><Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/#tours">See all tours</Link><Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/lookup">Find your booking</Link></p>
      </div>
    </Shell>
  )
}
