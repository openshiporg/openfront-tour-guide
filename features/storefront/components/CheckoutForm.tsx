'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { completeCheckout, giftCardBalance, startCheckout } from '../lib/data'
import { money, when } from '../lib/format'

function Pay({ bookingRef, email, amount, onError }: { bookingRef: string; email: string; amount: string; onError: (m: string) => void }) {
  const stripe = useStripe(); const elements = useElements()
  const [busy, setBusy] = React.useState(false)
  const pay = async () => {
    if (!stripe || !elements) return
    setBusy(true); onError('')
    const result = await stripe.confirmPayment({ elements, redirect: 'if_required' })
    if (result.error) { setBusy(false); return onError(result.error.message || 'Payment failed') }
    const done = await completeCheckout(bookingRef, `complete:${bookingRef}`)
    setBusy(false)
    sessionStorage.setItem('tg_email', email)
    if (!done.ok) return onError(done.error)
    // A full page load, so the card form and its background requests do not follow the guest onto the confirmation page.
    window.location.assign(`/bookings/${bookingRef}`)
  }
  return <div className="space-y-3"><PaymentElement options={{ paymentMethodOrder: ['card'], layout: { type: 'accordion', defaultCollapsed: false, radios: false, spacedAccordionItems: false }, wallets: { applePay: 'never', googlePay: 'never', link: 'never' } }} /><Button className="h-11 w-full" disabled={busy || !stripe} onClick={pay}>{busy ? 'Paying' : `Pay ${amount}`}</Button><p className="text-center text-xs text-[#152c47]/65">Card details go straight to Stripe</p></div>
}

export function CheckoutForm({ holdId, hold, publishableKey, photo, pickup }: { holdId: string; hold: any; publishableKey: string; photo?: React.ReactNode; pickup?: boolean }) {
  const router = useRouter()
  const quote = hold.quote
  const tickets = quote.lines.filter((l: any) => l.kind === 'ticket')
  const people: { ticketTypeId: string; label: string; minAge?: number | null; maxAge?: number | null }[] = tickets.flatMap((l: any) => Array.from({ length: l.qty }, () => ({ ticketTypeId: l.catalogId as string, label: l.name as string, minAge: l.minAge, maxAge: l.maxAge })))
  const [lead, setLead] = React.useState({ name: '', email: '', phone: '', specialRequests: '', pickupLocation: '' })
  const [names, setNames] = React.useState<string[]>(people.map(() => ''))
  const [ages, setAges] = React.useState<string[]>(people.map(() => ''))
  const [notes, setNotes] = React.useState<{ open: boolean; dietary: string; medicalNotes: string }[]>(people.map(() => ({ open: false, dietary: '', medicalNotes: '' })))
  const note = (i: number, patch: Partial<{ open: boolean; dietary: string; medicalNotes: string }>) => setNotes(notes.map((n, j) => (j === i ? { ...n, ...patch } : n)))
  const [error, setError] = React.useState('')
  const [checkout, setCheckout] = React.useState<any>(null)
  const [giftCode, setGiftCode] = React.useState(''), [gift, setGift] = React.useState<any>(null), [giftError, setGiftError] = React.useState(''), [giftOpen, setGiftOpen] = React.useState(false)
  const giftCents = gift ? Math.min(gift.balanceCents, quote.totalCents) : 0
  const applyGift = async () => {
    setGiftError(''); setGift(null)
    const r = await giftCardBalance(giftCode)
    if (!r.ok) return setGiftError(r.error)
    if (r.card.currencyCode !== quote.currencyCode) return setGiftError(`This gift card is in ${r.card.currencyCode}`)
    setGift({ ...r.card, code: giftCode })
  }
  // Starts unknown so the server and the first client render match (a clock read here caused hydration error 418 on reload).
  const [left, setLeft] = React.useState<number | null>(null)
  const key = React.useRef(crypto.randomUUID())
  const stripePromise = React.useMemo(() => (publishableKey ? loadStripe(publishableKey) : null), [publishableKey])
  React.useEffect(() => { const tick = () => setLeft(Math.max(0, new Date(hold.expiresAt).getTime() - Date.now())); tick(); const t = setInterval(tick, 1000); return () => clearInterval(t) }, [hold.expiresAt])

  // Names the first guest field that is blank (a name, or an age when the ticket has an age limit) or out of range and moves focus to it, instead of the server's generic refusal.
  const missingGuest = () => {
    if (!lead.name.trim()) return { id: 'lead-name', message: 'Enter the full name of the person booking.' }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email.trim())) return { id: 'lead-email', message: 'Enter a valid email address, like name@example.com. Your booking code is sent there.' }
    for (let i = 0; i < people.length; i++) {
      const p = people[i]
      if (!(names[i] || (i === 0 ? lead.name : '')).trim()) return { id: `guest-${i}-name`, message: `Enter guest ${i + 1}'s name.` }
      const age = ages[i].trim()
      const limited = !!p.minAge || p.maxAge != null
      if (!age) { if (limited) return { id: `guest-${i}-age`, message: `Enter guest ${i + 1}'s age.` }; continue }
      if (!/^\d{1,3}$/.test(age) || Number(age) > 120) return { id: `guest-${i}-age`, message: `Enter guest ${i + 1}'s age as a whole number.` }
      if ((p.minAge != null && Number(age) < p.minAge) || (p.maxAge != null && Number(age) > p.maxAge)) return { id: `guest-${i}-age`, message: `Guest ${i + 1} must be ${p.minAge != null && p.maxAge != null ? `${p.minAge} to ${p.maxAge}` : p.minAge != null ? `${p.minAge} or older` : `${p.maxAge} or younger`} for a ${p.label} ticket.` }
    }
    return null
  }
  const begin = async () => {
    setError('')
    const missing = missingGuest()
    if (missing) { setError(missing.message); document.getElementById(missing.id)?.focus(); return }
    const r = await startCheckout({ holdId, lead: { name: lead.name, email: lead.email, phone: lead.phone || undefined, specialRequests: lead.specialRequests.trim() || undefined, pickupLocation: lead.pickupLocation.trim() || undefined }, giftCardCode: gift?.code || undefined, participants: people.map((p, i) => ({ ticketTypeId: p.ticketTypeId, fullName: names[i] || (i === 0 ? lead.name : ''), age: ages[i] ? Number(ages[i]) : undefined, dietary: notes[i].dietary.trim() || undefined, medicalNotes: notes[i].medicalNotes.trim() || undefined, email: i === 0 ? lead.email : undefined })) }, key.current)
    if (!r.ok) return setError(r.error)
    if (!r.checkout.clientSecret) { const done = await completeCheckout(r.checkout.bookingRef, `complete:${r.checkout.bookingRef}`); sessionStorage.setItem('tg_email', lead.email); return done.ok ? router.push(`/bookings/${r.checkout.bookingRef}`) : setError(done.error) }
    setCheckout(r.checkout)
  }
  const ms = left ?? 0
  const hh = Math.floor(ms / 3600000), mm = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0'), ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')
  return (
    <div className="purchase space-y-5">
      <ol className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wide" aria-label="Checkout steps">
        <li aria-current={!checkout ? 'step' : undefined} className={!checkout ? 'text-[#164bba]' : 'text-[#152c47]/50'}>1 Your details</li>
        <li aria-hidden className="h-px flex-1 bg-[#152c47]/15" />
        <li aria-current={checkout ? 'step' : undefined} className={checkout ? 'text-[#164bba]' : 'text-[#152c47]/50'}>2 Payment</li>
      </ol>
      <header className="flex items-start gap-4">{photo}<div className="min-w-0"><h1 className="text-3xl font-semibold tracking-tight">{quote.tour.name}</h1><p className="mt-1 text-sm">{when(quote.tour.startAt, quote.tour.timezone)}</p>{quote.tour.meetingPoint && <p className="text-sm text-[#152c47]/75">Meet at {quote.tour.meetingPoint.name}{quote.tour.meetingPoint.address ? `, ${quote.tour.meetingPoint.address}` : ''}</p>}<p className="mt-1 text-sm text-[#152c47]/75" aria-live="off">{left === null ? 'Your seats are held' : left === 0 ? 'The hold has ended' : `Your seats are held for ${hh > 0 ? `${hh} h ${mm} min` : `${mm}:${ss}`}`}</p></div></header>
      <ul className="space-y-1 rounded-xl border border-[#152c47]/15 bg-white p-4 text-sm">{quote.lines.map((l: any, i: number) => <li key={i} className="flex justify-between gap-2"><span>{l.qty} × {l.name}</span><span className="font-mono">{money(l.unitPriceCents * l.qty, quote.currencyCode)}</span></li>)}
        {quote.discountCents > 0 && <li className="flex justify-between"><span>Discount</span><span className="font-mono">−{money(quote.discountCents, quote.currencyCode)}</span></li>}
        {quote.taxCents > 0 && <li className="flex justify-between"><span>Tax</span><span className="font-mono">{money(quote.taxCents, quote.currencyCode)}</span></li>}
        <li className="flex justify-between border-t pt-1 font-semibold"><span>Total</span><span className="font-mono">{money(quote.totalCents, quote.currencyCode)}</span></li>
        {(checkout?.giftCents || giftCents) > 0 && <>
          <li className="flex justify-between gap-2" data-gift-applied><span>Gift card ····{checkout?.giftLast4 || gift?.last4}</span><span className="font-mono">−{money(checkout?.giftCents ?? giftCents, quote.currencyCode)}</span></li>
          <li className="flex justify-between gap-2 font-semibold"><span>To pay by card</span><span className="font-mono">{money(checkout ? checkout.cardCents : quote.totalCents - giftCents, quote.currencyCode)}</span></li>
        </>}</ul>
      {left === 0 && <p className="text-sm text-rose-700" role="alert">The hold on these seats has ended. <Link href="/#departures" className="underline">Choose a new departure</Link>.</p>}
      {!checkout ? (
        <div className="space-y-3">
          <h2 className="text-base font-bold">Booking contact</h2>
          <Input id="lead-name" aria-invalid={/full name of the person/.test(error) || undefined} aria-label="Full name" autoComplete="name" placeholder="Full name" value={lead.name} onChange={(e) => setLead({ ...lead, name: e.target.value })} />
          <Input id="lead-email" aria-invalid={/valid email/.test(error) || undefined} aria-label="Email" type="email" autoComplete="email" placeholder="Email" value={lead.email} onChange={(e) => setLead({ ...lead, email: e.target.value })} />
          <Input aria-label="Phone" type="tel" autoComplete="tel" placeholder="Phone (optional)" value={lead.phone} onChange={(e) => setLead({ ...lead, phone: e.target.value })} />
          <h2 className="pt-2 text-base font-bold">Guests</h2>
          {people.map((p, i) => (
            <div key={i} className="space-y-2">
              <div className="grid grid-cols-[1fr_5rem] gap-2"><Input id={`guest-${i}-name`} aria-label={`Guest ${i + 1} name`} placeholder={`Guest ${i + 1} (${p.label}) name`} value={names[i]} onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)))} /><Input id={`guest-${i}-age`} aria-label={`Guest ${i + 1} age`} inputMode="numeric" placeholder="Age" value={ages[i]} onChange={(e) => setAges(ages.map((n, j) => (j === i ? e.target.value : n)))} /></div>
              {!notes[i].open ? <button type="button" className="flex min-h-11 items-center text-sm underline underline-offset-4" onClick={() => note(i, { open: true })}>Add dietary or medical notes for guest {i + 1}</button> : (
                <div className="grid gap-2 sm:grid-cols-2"><Input aria-label={`Guest ${i + 1} dietary needs`} placeholder="Dietary needs" value={notes[i].dietary} onChange={(e) => note(i, { dietary: e.target.value })} /><Input aria-label={`Guest ${i + 1} medical notes`} placeholder="Medical notes for the guide" value={notes[i].medicalNotes} onChange={(e) => note(i, { medicalNotes: e.target.value })} /></div>
              )}
            </div>
          ))}
          {pickup && <Input aria-label="Pickup location" placeholder="Pickup location, if you want to be collected (optional)" value={lead.pickupLocation} onChange={(e) => setLead({ ...lead, pickupLocation: e.target.value })} />}
          <textarea aria-label="Requests for the guide" placeholder="Anything the guide should know? (optional)" rows={2} maxLength={1000} className="w-full rounded-xl border px-4 py-2.5 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-[#152c47]/50 sm:text-sm" value={lead.specialRequests} onChange={(e) => setLead({ ...lead, specialRequests: e.target.value })} />
          <div className="space-y-2 border-t border-[#152c47]/15 pt-3">
            {!giftOpen && !gift ? <button type="button" className="flex h-11 items-center text-sm underline underline-offset-4" onClick={() => setGiftOpen(true)}>Have a gift card?</button> : gift ? (
              <p className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>Gift card ····{gift.last4} pays {money(giftCents, quote.currencyCode)}{gift.balanceCents > giftCents ? `, ${money(gift.balanceCents - giftCents, quote.currencyCode)} stays on the card` : ''}</span><button type="button" className="underline underline-offset-4" onClick={() => { setGift(null); setGiftCode('') }}>Remove</button></p>
            ) : (
              <div className="flex gap-2"><Input aria-label="Gift card code" placeholder="GC-XXXX-XXXX-XXXX" autoCapitalize="characters" value={giftCode} onChange={(e) => setGiftCode(e.target.value)} /><Button className="h-11" type="button" variant="outline" disabled={giftCode.replace(/[^A-Za-z0-9]/g, '').length < 12} onClick={applyGift}>Apply</Button></div>
            )}
            {giftError && <p role="alert" className="text-sm text-rose-700">{giftError}</p>}
          </div>
          {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
          <Button className="h-11 w-full" disabled={left === 0 || !lead.name || !lead.email} onClick={begin}>{giftCents >= quote.totalCents && quote.totalCents > 0 ? 'Book with gift card' : 'Continue to payment'}</Button>
        </div>
      ) : stripePromise ? (
        <Elements stripe={stripePromise} options={{ clientSecret: checkout.clientSecret }}><Pay bookingRef={checkout.bookingRef} email={lead.email} amount={money(checkout.cardCents ?? quote.totalCents, quote.currencyCode)} onError={setError} />{error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}</Elements>
      ) : <p className="text-sm text-rose-700">Payments are not configured.</p>}
    </div>
  )
}
