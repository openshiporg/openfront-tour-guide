import { notFound, redirect } from 'next/navigation'
import { getHold, getTours } from '../lib/data'
import { CheckoutForm } from '../components/CheckoutForm'
import { TourPhoto } from '../components/TourPhoto'

export async function CheckoutScreen({ params }: { params: Promise<{ holdId: string }> }) {
  const { holdId } = await params
  const hold = await getHold(holdId)
  if (!hold) notFound()
  if (hold.bookingRef && hold.status === 'converted') redirect(`/bookings/${hold.bookingRef}`)
  const tour = (await getTours()).find((t) => t.id === hold.quote?.tour?.id)
  // Tours that travel by vehicle can collect guests on the way; the guide's pickup sheet groups by this.
  const pickup = ['vehicle_day_trip', 'multi_day'].includes(tour?.kind)
  return <div><div className="bg-[#0e1626] px-5 pb-24 pt-10 text-center sm:pb-28 sm:pt-14"><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#e3c27a]">Checkout</p></div><div className="mx-auto -mt-20 max-w-2xl px-4 pb-8 sm:-mt-24 sm:px-5"><div className="rounded-2xl bg-white p-5 shadow-[0_24px_60px_-30px_rgba(14,22,38,.5)] ring-1 ring-[#14213d]/10 sm:p-8"><CheckoutForm holdId={holdId} hold={hold} pickup={pickup} photo={tour ? <TourPhoto tour={tour} eager className="size-20 shrink-0 rounded-xl sm:size-24" /> : null} publishableKey={process.env.NEXT_PUBLIC_STRIPE_KEY || ''} /></div></div></div>
}
