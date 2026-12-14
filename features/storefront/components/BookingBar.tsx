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
  const field = 'flex min-w-0 items-center gap-2 px-2 py-2 sm:px-4'
  const label = 'block text-xs font-semibold text-[#415367]'
  const control = 'block h-8 w-full min-w-0 bg-transparent text-base font-medium text-[#152c47]'
  return (
    <form onSubmit={go} aria-label="Find a tour" className="finder grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-center rounded-xl border border-black/15 bg-white p-2 shadow-sm lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
      <label className={`${field} col-span-2 border-b border-black/10 lg:col-span-1 lg:border-r lg:border-b-0`}>
        <Compass className="size-5 shrink-0 text-[#164bba]" aria-hidden />
        <span className="min-w-0 flex-1"><span className={label}>Tour</span>
          <select className={control} value={slug} onChange={(e) => setSlug(e.target.value)}>{tours.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}</select>
        </span>
      </label>
      <label className={`${field} border-r border-black/10`}>
        <CalendarDays className="hidden sm:block size-5 shrink-0 text-[#164bba]" aria-hidden />
        <span className="min-w-0 flex-1"><span className={label}>When</span>
          <input type="date" className={control} min={today} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        </span>
      </label>
      <label className={field}>
        <Users className="hidden sm:block size-5 shrink-0 text-[#164bba]" aria-hidden />
        <span className="min-w-0 flex-1"><span className={label}>Guests</span>
          <select className={control} value={guests} onChange={(e) => setGuests(e.target.value)}>{Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => <option key={n} value={n}>{n} {n === '1' ? 'guest' : 'guests'}</option>)}</select>
        </span>
      </label>
      <button type="submit" className="col-span-2 mt-1 inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#164bba] px-7 font-semibold text-white hover:bg-[#11398a] lg:col-span-1 lg:mt-0 lg:min-h-14"><Search className="size-4" aria-hidden />See times</button>
    </form>
  )
}
