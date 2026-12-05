'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, Compass, Search, Users } from 'lucide-react'

// The hero's booking bar: pick a tour, a day and a party size, land on that tour's times with them filled in.
export function BookingBar({ tours }: { tours: { slug: string; name: string }[] }) {
  const router = useRouter()
  const [slug, setSlug] = React.useState(tours[0]?.slug || '')
  const [date, setDate] = React.useState('')
  const [guests, setGuests] = React.useState('2')
  const today = new Intl.DateTimeFormat('en-CA').format(new Date())
  const go = (e: React.FormEvent) => {
    e.preventDefault()
    if (!slug) return
    const q = new URLSearchParams()
    if (date) q.set('date', date)
    q.set('guests', guests)
    router.push(`/tours/${slug}?${q.toString()}#book`)
  }
  const field = 'flex min-h-16 flex-1 items-center gap-3 px-4 py-1'
  const label = 'block text-xs font-semibold uppercase tracking-wide text-[#14213d]/60'
  const control = 'block w-full min-h-11 bg-transparent text-base font-medium text-[#14213d] outline-none sm:text-sm'
  return (
    <form onSubmit={go} aria-label="Find a tour" className="grid overflow-hidden rounded-2xl bg-white text-[#14213d] shadow-[0_24px_60px_-24px_rgba(14,22,38,.55)] sm:flex sm:items-stretch sm:p-2">
      <label className={`${field} border-b border-[#14213d]/10 sm:border-b-0 sm:border-r`}>
        <Compass className="size-5 shrink-0 text-[#c79a3c]" aria-hidden />
        <span className="min-w-0 flex-1"><span className={label}>Tour</span>
          <select className={control} value={slug} onChange={(e) => setSlug(e.target.value)}>{tours.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}</select>
        </span>
      </label>
      <label className={`${field} border-b border-[#14213d]/10 sm:max-w-56 sm:border-b-0 sm:border-r`}>
        <CalendarDays className="size-5 shrink-0 text-[#c79a3c]" aria-hidden />
        <span className="min-w-0 flex-1"><span className={label}>When</span>
          <input type="date" className={control} min={today} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        </span>
      </label>
      <label className={`${field} sm:max-w-44`}>
        <Users className="size-5 shrink-0 text-[#c79a3c]" aria-hidden />
        <span className="min-w-0 flex-1"><span className={label}>Guests</span>
          <select className={control} value={guests} onChange={(e) => setGuests(e.target.value)}>{Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => <option key={n} value={n}>{n} {n === '1' ? 'guest' : 'guests'}</option>)}</select>
        </span>
      </label>
      <button type="submit" className="gold-btn m-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold sm:m-0"><Search className="size-4" aria-hidden />See times</button>
    </form>
  )
}
