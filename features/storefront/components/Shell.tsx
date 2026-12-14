import Link from 'next/link'
import { Barlow_Condensed } from 'next/font/google'
import { Ticket } from 'lucide-react'
import { operatorNameCached } from '../lib/cached'
import { StoreLogoMark } from './StoreLogoMark'
import '../storefront.css'

const display = Barlow_Condensed({ subsets: ['latin'], weight: '700', variable: '--guide-type', display: 'swap' })

export async function Shell({ children }: { children: React.ReactNode }) {
  const name = await operatorNameCached()
  const brand = <Link href="/" className="mast"><StoreLogoMark />{name}</Link>
  return (
    <div className={`shop ${display.variable}`}>
      <header className="topline">
        <div className="frame">
          {brand}
          <nav aria-label="Main">
            <Link href="/#tours">All tours</Link>
            <Link href="/#departures">Departures</Link>
            <Link href="/#meet">Meeting points</Link>
          </nav>
          <Link href="/lookup" className="ticket"><Ticket size={19} aria-hidden />Find booking</Link>
        </div>
      </header>
      <main>{children}</main>
      <footer>
        <div className="frame">
          {brand}
          <nav aria-label="Footer">
            <Link href="/#tours">All tours</Link>
            <Link href="/#departures">Departures</Link>
            <Link href="/#meet">Meeting points</Link>
            <Link href="/lookup">Change or cancel a booking</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
