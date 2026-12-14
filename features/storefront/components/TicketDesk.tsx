import Link from 'next/link'
import { ArrowLeft, Ticket } from 'lucide-react'

export function TicketDesk({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="counter">
      <div className="desk frame">
        <div className="postcard" aria-hidden="true" />
        <section>
          <p className="kicker"><Ticket size={22} aria-hidden />{label}</p>
          {children}
          <Link className="return" href="/#tours"><ArrowLeft size={17} aria-hidden />All tours</Link>
        </section>
      </div>
    </div>
  )
}
