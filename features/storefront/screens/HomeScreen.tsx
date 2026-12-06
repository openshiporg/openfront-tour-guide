import Link from 'next/link'
import { ArrowRight, Clock, CloudRain, Compass, CreditCard, MapPin, ShieldCheck } from 'lucide-react'
import { nextDeparture, operatorNameCached, toursCached } from '../lib/cached'
import { money, hoursText, kindText, when } from '../lib/format'
import { TourPhoto } from '../components/TourPhoto'
import { BookingBar } from '../components/BookingBar'

function meetingPoints(tours: any[]) {
  const m = new Map<string, { name: string; address: string; instructions: string; mapLink: string; tours: any[] }>()
  for (const t of tours) {
    const mp = t.meetingPoint
    if (!mp?.name) continue
    const e = m.get(mp.name) || { name: mp.name, address: mp.address || '', instructions: mp.instructions || '', mapLink: mp.mapLink || '', tours: [] as any[] }
    e.tours.push(t)
    m.set(mp.name, e)
  }
  return [...m.values()]
}
const fromPrice = (t: any) => (t.ticketTypes.length ? money(Math.min(...t.ticketTypes.map((x: any) => x.priceCents)), t.ticketTypes[0].currencyCode) : '')
const length = (t: any) => (t.durationDays > 1 ? `${t.durationDays} days` : hoursText(t.durationMinutes))
const privateOnly = (t: any) => t.kind === 'private_only'
// The city the tours start in, read from the meeting point addresses ("1 Vendue Range, Charleston, SC").
function cityOf(tours: any[]) {
  const counts = new Map<string, number>()
  for (const t of tours) { const parts = String(t.meetingPoint?.address || '').split(',').map((s) => s.trim()).filter(Boolean); const c = parts.length >= 2 ? parts[parts.length - 2] : ''; if (c) counts.set(c, (counts.get(c) || 0) + 1) }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

export async function HomeScreen() {
  const [tours, name] = await Promise.all([toursCached(), operatorNameCached()])
  const next = Object.fromEntries(await Promise.all(tours.map(async (t: any) => [t.id, await nextDeparture(t.id)] as const)))
  const points = meetingPoints(tours)
  const city = cityOf(tours)
  const kinds = [...new Set(tours.map((t) => (kindText[t.kind] || 'Tour').toLowerCase()))]
  const weather = tours.length > 0 && tours.every((t) => t.cancellationPolicy?.weatherFullRefund)
  const promises = [
    { icon: Compass, title: 'Local guides', text: city ? `Led by people who know ${city}` : 'Led by people who live here' },
    weather ? { icon: CloudRain, title: 'Weather promise', text: 'Full refund if we cancel for weather' } : { icon: Clock, title: 'Set times', text: 'Pick a time that suits you' },
    { icon: ShieldCheck, title: 'Change online', text: 'Move or cancel from your booking link' },
    { icon: CreditCard, title: 'Secure payment', text: 'Pay by card when you book' },
  ]
  return (
    <div>
      <section className="relative isolate overflow-hidden bg-[#0e1626] text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <picture><source type="image/webp" srcSet="/storefront/guide-hero-960.webp 960w, /storefront/guide-hero-1920.webp 1920w" sizes="100vw" /><img src="/storefront/guide-hero.jpg" alt="" width={1920} height={1280} loading="eager" fetchPriority="high" className="hero-photo absolute inset-0 -z-20 size-full object-cover object-[70%_center]" /></picture>
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(14,22,38,.9)_0%,rgba(14,22,38,.6)_45%,rgba(14,22,38,.05)_75%)] max-sm:bg-[linear-gradient(180deg,rgba(14,22,38,.55)_0%,rgba(14,22,38,.82)_45%,rgba(14,22,38,.9)_100%),linear-gradient(0deg,rgba(14,22,38,.7)_0%,rgba(14,22,38,0)_40%)]" />
        <div className="mx-auto max-w-7xl px-5 pb-10 pt-16 sm:px-8 sm:pb-14 sm:pt-24 lg:pt-28">
          <div className="rise max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#e3c27a]">{name}</p>
            <h1 className="mt-4 text-[2.6rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">{city ? <>See {city} with a <span className="italic text-[#e3c27a]">local guide</span></> : <>Tours with a <span className="italic text-[#e3c27a]">local guide</span></>}</h1>
            <p className="mt-5 max-w-lg text-base text-white/85 sm:text-lg">{tours.length ? `${tours.length} ${tours.length === 1 ? 'tour' : 'tours'}: ${kinds.join(', ')}` : 'No tours on sale right now'}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {tours.length > 0 && <a href="#tours" className="gold-btn inline-flex min-h-12 items-center gap-2 rounded-xl px-6 text-sm font-semibold">Explore tours <ArrowRight className="size-4" aria-hidden /></a>}
              <Link href="/lookup" className="inline-flex min-h-12 items-center rounded-xl border border-white/50 px-6 text-sm font-semibold text-white hover:bg-white/10">Find your booking</Link>
            </div>
          </div>
          {tours.length > 0 && <div className="rise mt-12 max-w-5xl [animation-delay:.15s] sm:mt-16"><BookingBar tours={tours.map((t) => ({ slug: t.slug, name: t.name }))} /></div>}
        </div>
      </section>

      <section aria-label="Why book with us" className="border-b border-[#14213d]/10 bg-white">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-6 px-5 py-8 sm:px-8 lg:grid-cols-4">
          {promises.map((p) => (
            <li key={p.title} className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#f4ead4] text-[#9a7420]"><p.icon className="size-5" aria-hidden /></span>
              <span><span className="block text-sm font-semibold">{p.title}</span><span className="block text-sm text-[#14213d]/65">{p.text}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {tours.length > 0 && (
        <section id="tours" className="mx-auto max-w-7xl scroll-mt-4 px-5 pt-14 sm:px-8 sm:pt-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9a7420]">On sale</p>
              <h2 className="display mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Our tours</h2>
            </div>
            <p className="text-sm text-[#14213d]/65">Prices per person, or per group where marked</p>
          </div>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {tours.map((t, i) => (
              <li key={t.id} className="rise" style={{ animationDelay: `${0.05 * i}s` }}>
                <Link href={`/tours/${t.slug}`} className="tour-card group flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-[#14213d]/10">
                  <div className="relative overflow-hidden">
                    <TourPhoto tour={t} eager={i < 3} className="aspect-[4/3] w-full" />
                    <span className="absolute left-3 top-3 rounded-full bg-[#0e1626]/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur">{kindText[t.kind] || 'Tour'}</span>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="font-display text-xl font-semibold leading-snug tracking-tight group-hover:underline group-hover:underline-offset-4">{t.name}</h3>
                    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#14213d]/70">
                      {t.meetingPoint?.name && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 text-[#9a7420]" aria-hidden />{t.meetingPoint.name}</span>}
                      <span className="inline-flex items-center gap-1.5"><Clock className="size-4 text-[#9a7420]" aria-hidden />{length(t)}</span>
                    </p>
                    {next[t.id] && <p className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-[#f4ead4] px-3 py-1 text-xs font-semibold text-[#6b5010]">Next: {when(next[t.id] as string)}</p>}
                    <div className="mt-auto flex items-end justify-between gap-3 pt-5">
                      <p><span className="block text-xs text-[#14213d]/60">From</span><span className="text-2xl font-semibold">{fromPrice(t)}</span><span className="text-sm text-[#14213d]/60"> {privateOnly(t) ? 'per group' : 'per person'}</span></p>
                      <span className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#9a7420]">See times <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {points.length > 0 && (
        <section id="meet" className="mx-auto max-w-7xl scroll-mt-4 px-5 pt-16 sm:px-8 sm:pt-20">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9a7420]">Meeting points</p>
          <h2 className="display mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Where tours start</h2>
          <ul className="mt-8 grid gap-5 md:grid-cols-3">
            {points.map((p) => (
              <li key={p.name} className="flex flex-col rounded-2xl bg-[#0e1626] p-6 text-white">
                <MapPin className="size-6 text-[#e3c27a]" aria-hidden />
                <h3 className="mt-3 font-display text-xl font-semibold">{p.name}</h3>
                <p className="mt-1 text-sm text-white/75">{p.address}</p>
                {p.instructions && <p className="mt-3 text-sm text-white/85">{p.instructions}</p>}
                <ul className="mt-4 space-y-1 border-t border-white/15 pt-3 text-sm">{p.tours.map((t) => <li key={t.id}><Link href={`/tours/${t.slug}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{t.name}</Link></li>)}</ul>
                {p.mapLink && <a href={p.mapLink} target="_blank" rel="noreferrer" className="mt-auto inline-flex min-h-11 items-center gap-1 pt-2 text-sm font-semibold text-[#e3c27a]">Open map <ArrowRight className="size-4" aria-hidden /></a>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
