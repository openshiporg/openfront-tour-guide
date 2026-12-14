import Link from 'next/link'
import { TicketDesk } from './TicketDesk'

export function NotFoundBody() {
  return (
    <TicketDesk label="Page not found">
      <h1>This link isn’t available</h1>
      <p className="intro">Check the link in your confirmation, or use your booking code to look up a tour.</p>
      <Link className="ticket" href="/lookup">Find your booking</Link>
    </TicketDesk>
  )
}
