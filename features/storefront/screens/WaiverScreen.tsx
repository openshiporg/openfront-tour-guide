import { notFound } from 'next/navigation'
import { getWaiver } from '../lib/data'
import { WaiverForm } from '../components/WaiverForm'

export async function WaiverScreen({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const r = await getWaiver(token)
  if (!r.ok) notFound()
  return <div><div className="bg-[#103c36] px-5 pb-24 pt-10 text-center sm:pb-28 sm:pt-14"><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#ffcfac]">Waiver</p></div><div className="mx-auto -mt-20 max-w-2xl px-4 pb-8 sm:-mt-24 sm:px-5"><div className="rounded-2xl bg-white p-5 shadow-[0_24px_60px_-30px_rgba(16,60,54,.5)] ring-1 ring-[#103c36]/10 sm:p-8"><WaiverForm token={token} waiver={r.waiver} /></div></div></div>
}
