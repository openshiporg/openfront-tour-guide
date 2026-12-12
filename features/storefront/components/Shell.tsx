import Link from 'next/link'
import { Playfair_Display } from 'next/font/google'
import { operatorNameCached } from '../lib/cached'
import { StoreLogoMark } from './StoreLogoMark'
import '../storefront.css'

const display = Playfair_Display({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-display', display: 'swap' })

export async function Shell({ children }: { children: React.ReactNode }) {
  const name = await operatorNameCached()
  return (
    <div className={`shop ${display.variable} flex min-h-screen flex-col bg-[#f7f4ee] text-[#14213d]`}>
      <header className="site-header relative z-20 bg-[#0e1626] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-1 px-5 py-2 sm:px-8">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 font-display text-xl font-semibold tracking-tight [&_[data-testid=store-logo-mark]]:size-6">
            <StoreLogoMark />{name}
          </Link>
          <nav className="order-3 flex w-full gap-6 text-sm font-medium text-white/85 sm:order-none sm:w-auto sm:gap-8" aria-label="Main">
            <Link className="flex min-h-11 items-center hover:text-white" href="/#tours">Tours</Link>
            <Link className="flex min-h-11 items-center hover:text-white" href="/#meet">Meeting points</Link>
            <Link className="flex min-h-11 items-center hover:text-white" href="/lookup">Find booking</Link>
          </nav>
          <Link href="/#tours" className="gold-btn inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold">Book a tour</Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-16 bg-[#0e1626] text-white/75">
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
