import { TicketDesk } from '../components/TicketDesk'
import { BookingView } from '../components/BookingView'

export function LookupScreen() {
  return (
    <TicketDesk label="Booking lookup">
      <BookingView bookingRef="" initialEmail="" />
    </TicketDesk>
  )
}
