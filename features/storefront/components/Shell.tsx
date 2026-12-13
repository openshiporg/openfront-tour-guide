import Link from 'next/link'
import { Playfair_Display } from 'next/font/google'
import { operatorNameCached } from '../lib/cached'
import { StoreLogoMark } from './StoreLogoMark'
import '../storefront.css'

const display = Playfair_Display({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-display', display: 'swap' })

export async function Shell({ children }: { children: React.ReactNode }) {
  const name = await operatorNameCached()
  return (
    <div className={`shop ${display.variable} flex min-h-screen flex-col bg-[#fffdf7] text-[#103c36]`}>
      <header className="border-b border-black/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-8 sm:py-3">
          <Link href="/" className="flex min-h-11 items-center gap-2 font-display text-lg font-semibold leading-tight tracking-tight sm:text-2xl [&_[data-testid=store-logo-mark]]:size-6">
            <StoreLogoMark />{name}
          </Link>
          <nav className="flex shrink-0 items-center gap-8 text-sm font-medium" aria-label="Main">
            <Link className="hidden min-h-11 items-center hover:underline sm:flex" href="/#tours">Tours</Link>
            <Link className="hidden min-h-11 items-center hover:underline sm:flex" href="/#meet">Meeting points</Link>
            <Link className="inline-flex min-h-11 items-center text-xs underline decoration-current/40 underline-offset-4 sm:text-sm" href="/lookup">Find booking</Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-16 bg-[#103c36] text-white/75">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-8 text-sm sm:px-8">
          <p className="flex items-center gap-2.5 font-display text-lg font-semibold text-white [&_[data-testid=store-logo-mark]]:size-6"><StoreLogoMark />{name}</p>
          <nav className="flex flex-wrap gap-x-6" aria-label="Footer">
            <Link className="inline-flex min-h-11 items-center hover:text-white" href="/#tours">Tours</Link>
            <Link className="inline-flex min-h-11 items-center hover:text-white" href="/#meet">Meeting points</Link>
            <Link className="inline-flex min-h-11 items-center hover:text-white" href="/lookup">Change or cancel a booking</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
