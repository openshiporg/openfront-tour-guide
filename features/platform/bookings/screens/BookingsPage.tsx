import { PageContainer } from '@/features/dashboard/components/PageContainer'
import { BookingsClient } from '../components/BookingsClient'
import { STATUSES } from '../statuses'
import { getBookings, getStatusCounts, getBookingOptions, getRefundApprovals, getRefundThreshold, getCanRefund } from '../actions/bookings'
import { RefundApprovals } from '../components/RefundApprovals'
import { OperatorBooking } from '../components/OperatorBooking'

export async function BookingsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status, q } = await searchParams
  const search = typeof q === 'string' ? q.trim().slice(0, 100) : ''
  const active = status && STATUSES.includes(status) ? status : null
  const [{ bookings, bookingsCount }, counts, options, approvals, threshold, canRefund] = await Promise.all([getBookings(active, search), getStatusCounts(STATUSES), getBookingOptions(), getRefundApprovals(), getRefundThreshold(), getCanRefund()])
  return (
    <PageContainer title="Bookings" breadcrumbs={[{ type: 'link', label: 'Dashboard', href: '/dashboard' }, { type: 'page', label: 'Bookings' }]}>
      <div className="p-4 pb-0"><OperatorBooking {...options} /></div>
      <div className="p-4 pb-0"><RefundApprovals rows={approvals.rows} me={approvals.me} /></div>
      <BookingsClient key={`${active}:${search}`} rows={bookings} total={bookingsCount} search={search} counts={counts} active={active} thresholdCents={threshold} canRefund={canRefund} />
    </PageContainer>
  )
}
export default BookingsPage
