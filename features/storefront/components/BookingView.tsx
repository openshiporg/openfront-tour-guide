'use client'

import React from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cancelBooking, lookup } from '../lib/data'
import { CalendarPlus, CheckCircle2, MapPin, Printer } from 'lucide-react'
import { money, when } from '../lib/format'

const stamp = (v: string | number | Date) => new Date(v).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const endOf = (b: any) => b.endAt || new Date(new Date(b.startAt).getTime() + 2 * 3600000)
const place = (b: any) => (b.meetingPoint ? [b.meetingPoint.name, b.meetingPoint.address].filter(Boolean).join(', ') : '')
const notes = (b: any) => ['Booking code ' + b.bookingRef, b.meetingPoint?.instructions, b.whatToBring].filter(Boolean).join('\n')
const timeOf = (value: string | Date, zone = 'America/New_York') => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(value))
function googleCalendarUrl(b: any) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: b.tourName, dates: stamp(b.startAt) + '/' + stamp(endOf(b)), location: place(b), details: notes(b) })
  return 'https://calendar.google.com/calendar/render?' + q.toString()
}
// A calendar file every calendar app opens (Apple, Outlook, Google).
function saveCalendarFile(b: any) {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n')
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Openfront//Tours//EN', 'BEGIN:VEVENT', 'UID:' + b.bookingRef + '@' + window.location.host, 'DTSTAMP:' + stamp(Date.now()), 'DTSTART:' + stamp(b.startAt), 'DTEND:' + stamp(endOf(b)), 'SUMMARY:' + esc(b.tourName), 'LOCATION:' + esc(place(b)), 'DESCRIPTION:' + esc(notes(b)), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }))
  const a = document.createElement('a'); a.href = url; a.download = b.bookingRef + '.ics'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

const STATUS: Record<string, string> = { confirmed: 'Booking confirmed', pending_payment: 'Waiting for payment', cancelled: 'Cancelled', checked_in: 'Checked in', completed: 'Completed', no_show: 'Marked as no-show', partially_refunded: 'Partly refunded', refunded: 'Refunded' }

export function BookingView({ bookingRef, initialEmail }: { bookingRef: string; initialEmail: string }) {
  const [ref, setRef] = React.useState(bookingRef)
  const [email, setEmail] = React.useState(initialEmail)
  const [booking, setBooking] = React.useState<any>(null)
  const [error, setError] = React.useState('')
  const live = booking && ['confirmed', 'checked_in'].includes(booking.status)
  const find = async () => { setError(''); const r = await lookup(ref.trim(), email.trim()); if (r.ok) setBooking(r.booking); else setError(r.error) }
  const cancel = async () => { setError(''); const r = await cancelBooking(ref.trim(), email.trim(), crypto.randomUUID()); if (!r.ok) return setError(r.error); await find() }
  React.useEffect(() => {
    const saved = initialEmail || sessionStorage.getItem('tg_email') || ''
    if (bookingRef && saved) { setEmail(saved); void lookup(bookingRef, saved).then((r) => { if (r.ok) setBooking(r.booking) }) }
  }, [])
  return (
    <div className="max-w-xl space-y-4">
      {!booking && (
        <div className="space-y-3">
          {bookingRef && <><h1 className="text-3xl font-semibold tracking-tight">Booking {bookingRef}</h1><p className="text-sm text-[#14213d]/75">Enter the email used to book to open it.</p></>}
          <Input aria-label="Booking code" placeholder="Booking code" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} />
          <Input aria-label="Email used to book" type="email" autoComplete="email" placeholder="Email used to book" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button className="h-11" onClick={find} disabled={!ref || !email}>Find booking</Button>
        </div>
      )}
      {error && <p className="text-sm text-rose-700">{error}</p>}
      {booking && (
        <section className="space-y-4">
          <header><p className="inline-flex items-center gap-2 text-sm font-semibold" data-booking-status={booking.status}>{live && <CheckCircle2 className="size-5 text-emerald-700" aria-hidden />}{STATUS[booking.status] || booking.status.replaceAll('_', ' ')}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">{booking.tourName}</h1></header>
          <dl className="grid gap-px overflow-hidden rounded-xl bg-[#14213d]/10 text-sm ring-1 ring-[#14213d]/10 sm:grid-cols-2">
            <div className="bg-white p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-[#14213d]/60">When</dt><dd className="mt-1 font-medium">{when(booking.startAt, booking.timezone)}{booking.endAt && <span className="font-normal text-[#14213d]/75"> to {timeOf(booking.endAt, booking.timezone)}</span>}</dd></div>
            <div className="bg-white p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-[#14213d]/60">Booking code</dt><dd className="mt-1 font-mono font-semibold tracking-wide">{booking.bookingRef}</dd></div>
            <div className="bg-white p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-[#14213d]/60">Party</dt><dd className="mt-1">{booking.seats} {booking.seats === 1 ? 'seat' : 'seats'}</dd></div>
            <div className="bg-white p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-[#14213d]/60">Total</dt><dd className="mt-1 font-mono">{money(booking.totalCents, booking.currencyCode)}</dd></div>
            {booking.meetingPoint && <div className="bg-white p-4 sm:col-span-2"><dt className="text-xs font-semibold uppercase tracking-wider text-[#14213d]/60">Meet at</dt><dd className="mt-1"><span className="font-medium">{booking.meetingPoint.name}</span>, {booking.meetingPoint.address}. {booking.meetingPoint.instructions}{booking.meetingPoint.mapLink && <> <a className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4" href={booking.meetingPoint.mapLink} target="_blank" rel="noreferrer"><MapPin className="size-4" aria-hidden />Open map</a></>}</dd></div>}
          </dl>
          {live && booking.startAt && <div className="flex flex-wrap gap-2 print:hidden" data-calendar-actions><Button className="h-11" variant="outline" onClick={() => saveCalendarFile(booking)}><CalendarPlus className="size-4" aria-hidden />Add to calendar</Button><Button asChild className="h-11" variant="outline"><a href={googleCalendarUrl(booking)} target="_blank" rel="noreferrer">Google Calendar</a></Button><Button className="h-11" variant="outline" onClick={() => window.print()}><Printer className="size-4" aria-hidden />Print</Button></div>}
          {booking.whatToBring && <div><h2 className="text-base font-bold">What to bring</h2><p className="mt-1 whitespace-pre-line text-sm">{booking.whatToBring}</p></div>}
          <ul className="space-y-1 text-sm">{booking.lines.map((l: any, i: number) => <li key={i}>{l.qty} × {l.name}</li>)}</ul>
          {booking.participants?.length > 0 && <div><h2 className="text-base font-bold">Guests</h2><ul className="space-y-1 text-sm">{booking.participants.map((p: any) => <li key={p.participantId}>{p.fullName}{p.waiverStatus === 'signed' ? ' · waiver signed' : ''}{p.checkInStatus === 'checked_in' ? ' · checked in' : ''}</li>)}</ul></div>}
          {booking.waivers.length > 0 && <div><h2 className="text-base font-bold">Waivers</h2><ul className="space-y-1 text-sm">{booking.waivers.map((w: any) => <li key={w.participantId}><Link className="inline-flex min-h-11 items-center underline" href={`/waiver/${w.token}`}>Sign for {w.fullName}</Link></li>)}</ul></div>}
          {booking.status === 'confirmed' && booking.manageToken && <p className="border-t pt-3 text-sm"><Link className="inline-flex min-h-11 items-center underline" href={`/manage#${booking.bookingRef}.${booking.manageToken}`}>Change the date or cancel under the policy</Link></p>}
          {booking.status === 'confirmed' && <div className="space-y-2 border-t pt-3"><p className="text-sm">Refund if cancelled now: <span className="font-mono">{money(booking.refundIfCancelledCents, booking.currencyCode)}</span></p><Button className="h-11" variant="outline" onClick={cancel}>Cancel booking</Button></div>}
        </section>
      )}
    </div>
  )
}
