import { notFound } from 'next/navigation'
import { bookingRefExists } from '../lib/data'
import { BookingView } from '../components/BookingView'

export async function ConfirmationScreen({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ email?: string }> }) {
  const { ref } = await params
  const { email } = await searchParams
  if (!(await bookingRefExists(ref))) notFound()
  return <div><div className="bg-[#0e1626] px-5 pb-24 pt-10 text-center sm:pb-28 sm:pt-14"><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#e3c27a]">Your booking</p></div><div className="mx-auto -mt-20 max-w-2xl px-4 pb-8 sm:-mt-24 sm:px-5"><div className="rounded-2xl bg-white p-5 shadow-[0_24px_60px_-30px_rgba(14,22,38,.5)] ring-1 ring-[#14213d]/10 sm:p-8"><BookingView bookingRef={ref} initialEmail={email || ''} /></div></div></div>
}
