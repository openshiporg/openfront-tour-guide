'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { holdSeats, joinWaitlist } from '../lib/data'
import { dayOf, money, when } from '../lib/format'

// initialDate / initialGuests come from the home page booking bar: open on that day (or the next one with times) with the party filled in.
export function TourPicker({ tour, departures, initialDate = '', initialGuests = 0 }: { tour: any; departures: any[]; initialDate?: string; initialGuests?: number }) {
  const router = useRouter()
  const days = React.useMemo(() => new Set(departures.map((d) => dayOf(d.startAt))), [departures])
  const startDay = React.useMemo(() => { if (!/^\d{4}-\d{2}-\d{2}$/.test(initialDate)) return ''; return [...days].sort().find((d) => d >= initialDate) || '' }, [days, initialDate])
  const [day, setDay] = React.useState<Date | undefined>(() => { if (!startDay) return undefined; const [y, m, d] = startDay.split('-').map(Number); return new Date(y, m - 1, d) })
  const [calendarOpen, setCalendarOpen] = React.useState(false)
  const [departureId, setDepartureId] = React.useState<string>('')
  const [qty, setQty] = React.useState<Record<string, number>>(() => { const first = tour.ticketTypes[0]; if (!first || !(initialGuests > 0)) return {}; return { [first.id]: tour.kind === 'private_only' ? 1 : Math.min(initialGuests, 10) } })
  const [addOns, setAddOns] = React.useState<Record<string, number>>({})
  const [promo, setPromo] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const key = React.useRef(crypto.randomUUID())
  const slots = day ? departures.filter((d) => dayOf(d.startAt) === new Intl.DateTimeFormat('en-CA').format(day)) : []
  const selected = departures.find((d) => d.id === departureId)
  const chosen = tour.ticketTypes.filter((t: any) => (qty[t.id] || 0) > 0)
  // Prices can differ by date; the departure carries the price each ticket has on it.
  const price = (t: any) => selected?.prices?.[t.id] ?? t.priceCents
  const total = chosen.reduce((n: number, t: any) => n + price(t) * qty[t.id], 0) + tour.addOns.reduce((n: number, a: any) => n + a.priceCents * (addOns[a.id] || 0), 0)

  const reserve = async () => {
    setBusy(true); setError(null)
    const r = await holdSeats({ departureId, tickets: chosen.map((t: any) => ({ id: t.id, qty: qty[t.id] })), addOns: Object.entries(addOns).filter(([, q]) => q > 0).map(([id, q]) => ({ id, qty: q })), promoCode: promo || undefined }, key.current)
    setBusy(false)
    if (!r.ok) { key.current = crypto.randomUUID(); return setError(r.error) }
    router.push(`/checkout/${r.hold.holdId}`)
  }
  // Party larger than what is left (or the departure is full): offer the waitlist instead of a hold.
  const party = chosen.reduce((n: number, t: any) => n + qty[t.id], 0)
  const waitlist = !!selected && party > 0 && party > selected.remaining
  const [lead, setLead] = React.useState({ name: '', email: '', phone: '' })
  const [joined, setJoined] = React.useState<{ link: string; position: number } | null>(null)
  const join = async () => {
    setBusy(true); setError(null)
    const r = await joinWaitlist({ departureId, tickets: chosen.map((t: any) => ({ id: t.id, qty: qty[t.id] })), lead }, key.current)
    setBusy(false)
    if (!r.ok) { key.current = crypto.randomUUID(); return setError(r.error) }
    setJoined({ link: `${window.location.origin}${r.entry.link}`, position: r.entry.position })
  }
  const ymdOf = (d: Date) => new Intl.DateTimeFormat('en-CA').format(d)
  const nextDays = React.useMemo(() => [...days].sort().slice(0, 5), [days])
  const seatsOn = (ymd: string) => departures.filter((d) => dayOf(d.startAt) === ymd).reduce((n, d) => n + d.remaining, 0)
  // One tap on a day; a day with a single time that still has seats selects that time too.
  const pickDay = (d: Date) => { setDay(d); setJoined(null); setError(null); const s = departures.filter((x) => dayOf(x.startAt) === ymdOf(d)); setDepartureId(s.length === 1 && s[0].remaining > 0 ? s[0].id : '') }
  const step = (set: typeof setQty, id: string, delta: number) => set((s) => ({ ...s, [id]: Math.max(0, (s[id] || 0) + delta) }))

  return (
    <div className="min-w-0 space-y-5">
      <section className="min-w-0 space-y-2">
        <h2 className="text-base font-bold">{departures.length ? 'Choose a date' : 'No dates on sale'}</h2>
        {!departures.length && <p className="text-sm text-[#152c47]/75">No dates available in the next 60 days. <a href="/#departures" className="underline">Other departures</a></p>}
        {nextDays.length > 0 && <div className="grid grid-flow-col auto-cols-fr gap-1 pb-1" role="group" aria-label="Next dates">
          {nextDays.map((ymd) => { const [y, m, d] = ymd.split('-').map(Number); const date = new Date(y, m - 1, d); const left = seatsOn(ymd); const on = !!day && ymdOf(day) === ymd
            return <button key={ymd} type="button" data-day={ymd} aria-pressed={on} aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, ${left > 0 ? 'seats open' : 'full'}`} onClick={() => pickDay(date)} className={`flex min-h-[4.5rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0 transition-colors ${on ? 'border-[#152c47] bg-[#152c47] text-white' : left > 0 ? 'border-[#152c47]/20 bg-white hover:border-[#152c47]' : 'border-[#152c47]/10 bg-[#eef3f8] text-[#152c47]/45'}`}><span className="text-[11px] font-semibold uppercase tracking-wide opacity-75">{date.toLocaleDateString('en-US', { weekday: 'short' })}</span><span className="font-display text-xl font-semibold leading-none">{d}</span><span className="text-[11px] opacity-75">{left > 0 ? date.toLocaleDateString('en-US', { month: 'short' }) : 'Full'}</span></button> })}
        </div>}
        {departures.length > 0 && <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild><Button variant="outline" className="h-11">{day ? day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : 'Open calendar'}</Button></PopoverTrigger>
          <PopoverContent className="w-auto p-0"><Calendar classNames={{ day: 'size-11', day_button: 'size-11', weekday: 'size-11', button_previous: 'size-11', button_next: 'size-11', month_caption: 'h-11 mx-11' }} mode="single" defaultMonth={day} selected={day} onSelect={(d) => { setDay(d); setDepartureId(''); setJoined(null); setError(null); if (d) setCalendarOpen(false) }} disabled={(d) => !days.has(new Intl.DateTimeFormat('en-CA').format(d))} /></PopoverContent>
        </Popover>}
        {initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && !day && !startDay && departures.length > 0 && <p role="status" className="text-sm">No departures on or after that date in the next 60 days. Choose an earlier date.</p>}
        {day && startDay && initialDate && startDay !== initialDate && new Intl.DateTimeFormat('en-CA').format(day) === startDay && <p className="pt-1 text-sm text-[#152c47]/75">No times on the day you picked. This is the next day with times.</p>}
        {day && <p className="pt-1 text-sm text-[#152c47]/75">Times that day</p>}
        <div className="flex flex-wrap gap-2">
          {slots.map((d) => <Button key={d.id} aria-pressed={departureId === d.id} className="h-11" variant={departureId === d.id ? 'default' : 'outline'} onClick={() => { setDepartureId(d.id); setJoined(null); setError(null) }}>{when(d.startAt).split(', ').pop()} · {d.remaining > 0 ? (d.remaining <= 4 ? `Only ${d.remaining} left` : `${d.remaining} left`) : 'full'}</Button>)}
        </div>
      </section>
      {selected && (
        <section className="space-y-3">
          <h2 className="text-base font-bold">Tickets</h2>
          {tour.ticketTypes.map((t: any) => (
            <div key={t.id} className="flex items-center justify-between gap-2"><span className="text-sm">{t.name} · {money(price(t), t.currencyCode)}{price(t) !== t.priceCents && <s className="ml-1 text-[#152c47]/55">{money(t.priceCents, t.currencyCode)}</s>}</span><span className="flex items-center gap-2"><Button size="icon" className="size-11" variant="outline" aria-label={`Fewer ${t.name}`} onClick={() => step(setQty, t.id, -1)}>−</Button><span className="w-6 text-center font-mono">{qty[t.id] || 0}</span><Button size="icon" className="size-11" variant="outline" aria-label={`More ${t.name}`} onClick={() => step(setQty, t.id, 1)}>+</Button></span></div>
          ))}
          {tour.addOns.length > 0 && <h2 className="pt-2 text-base font-bold">Add-ons</h2>}
          {tour.addOns.map((a: any) => (
            <div key={a.id} className="flex items-center justify-between gap-2"><span className="text-sm">{a.name} · {money(a.priceCents)}{a.perPerson ? ' each' : ''}</span><span className="flex items-center gap-2"><Button size="icon" className="size-11" variant="outline" aria-label={`Fewer ${a.name}`} onClick={() => step(setAddOns, a.id, -1)}>−</Button><span className="w-6 text-center font-mono">{addOns[a.id] || 0}</span><Button size="icon" className="size-11" variant="outline" aria-label={`More ${a.name}`} onClick={() => step(setAddOns, a.id, 1)}>+</Button></span></div>
          ))}
          {!waitlist && <Input aria-label="Promo code" placeholder="Promo code (optional)" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} />}
          {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
          {!waitlist && <Button className="h-11 w-full" disabled={busy || !chosen.length} onClick={reserve}>{busy ? 'Holding seats…' : !chosen.length ? 'Select tickets to continue' : `Hold seats · ${money(total)}`}</Button>}
          {!waitlist && <p className="text-center text-xs text-[#152c47]/65">Held for 10 minutes. No charge yet.</p>}
          {waitlist && !joined && (
            <div className="space-y-2 border-t pt-3" aria-label="Waitlist">
              <h2 className="text-base font-bold">Join the waitlist</h2>
              <p className="text-sm">{selected.remaining > 0 ? `Only ${selected.remaining} seat${selected.remaining === 1 ? '' : 's'} left for a party of ${party}.` : 'This departure is full.'} If seats free up they are held for the next party on the list, in order, and you get a link to book them. Nothing is charged now.</p>
              <Input aria-label="Your name" placeholder="Your name" value={lead.name} onChange={(e) => setLead({ ...lead, name: e.target.value })} />
              <Input aria-label="Email" type="email" placeholder="Email" value={lead.email} onChange={(e) => setLead({ ...lead, email: e.target.value })} />
              <Input aria-label="Phone" placeholder="Phone (optional)" value={lead.phone} onChange={(e) => setLead({ ...lead, phone: e.target.value })} />
              <Button className="h-11 w-full" disabled={busy || !lead.name.trim() || !lead.email.includes('@')} onClick={join}>{busy ? 'Joining…' : `Join the waitlist for ${party}`}</Button>
            </div>
          )}
          {joined && (
            <div className="space-y-2 border-t pt-3" role="status" data-waitlist-joined>
              <p className="text-sm font-semibold text-emerald-800">You are on the waitlist, position {joined.position}.</p>
              <p className="text-sm">Keep this private link. It shows your place and, when seats are held for you, lets you book them:</p>
              <p className="break-all font-mono text-sm"><a className="underline" href={joined.link}>{joined.link}</a></p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
