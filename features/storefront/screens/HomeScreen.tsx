import Link from 'next/link'
import { ArrowRight, Clock, MapPin, Users, Waves } from 'lucide-react'
import { nextDeparture, toursCached } from '../lib/cached'
import { startingFare, hoursText, kindText, when } from '../lib/format'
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
const length = (t: any) => (t.durationDays > 1 ? `${t.durationDays} days` : hoursText(t.durationMinutes))
// The city the tours start in, read from the meeting point addresses ("1 Vendue Range, Charleston, SC").
function cityOf(tours: any[]) {
  const counts = new Map<string, number>()
  for (const t of tours) { const parts = String(t.meetingPoint?.address || '').split(',').map((s) => s.trim()).filter(Boolean); const c = parts.length >= 2 ? parts[parts.length - 2] : ''; if (c) counts.set(c, (counts.get(c) || 0) + 1) }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

export async function HomeScreen() {
  const tours = await toursCached()
  const next = Object.fromEntries(await Promise.all(tours.map(async (t: any) => [t.id, await nextDeparture(t.id)] as const)))
  const points = meetingPoints(tours)
  const city = cityOf(tours)
  return (
    <div>
      <section className="cover relative isolate flex min-h-60 items-end md:min-h-80 md:items-stretch lg:min-h-96">
        <picture className="cover-image absolute inset-0 -z-10 md:relative md:z-auto">
          <source type="image/webp" srcSet="/storefront/guide-hero-960.webp 960w, /storefront/guide-hero-1920.webp 1920w" sizes="(min-width: 768px) 57vw, 100vw" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/storefront/guide-hero.jpg" alt="" width={1920} height={1280} fetchPriority="high" className="absolute inset-0 size-full object-cover" />
        </picture>
        <div className="cover-copy home-copy flex w-full flex-col justify-center px-5 pt-16 pb-5 md:py-10 md:pr-10">
          <Waves className="mb-6 hidden size-10 text-[#ffb38d] md:block" strokeWidth={1.4} aria-hidden />
          <h1 className="text-[2.4rem] font-semibold leading-[1.04] tracking-tight md:text-5xl lg:text-[4.25rem]">
            {city || 'Explore'} <span className="block italic text-[#ffcfac]">with a local</span>
          </h1>
        </div>
      </section>
      {!tours.length && <p className="p-10 text-center">No tours on sale right now</p>}
      {tours.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-8 sm:pt-6">
          <BookingBar tours={tours.map(t => ({ slug: t.slug, name: t.name }))} />
          <div id="tours" className="flex items-baseline justify-between gap-3 pt-7 sm:pt-10">
            <h2 className="display text-3xl font-semibold tracking-tight sm:text-4xl">Our tours</h2>
            {points.length > 0 && <a href="#meet" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium hover:underline"><MapPin className="size-4" aria-hidden />Meeting points</a>}
          </div>
          <ul className="mt-3 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {tours.map((t, i) => {
              const fare = startingFare(t)
              return (
                <li key={t.id}>
                  <Link href={`/tours/${t.slug}`} className="tour-card group flex h-full flex-col">
                    <div className="overflow-hidden rounded-xl">
                      <TourPhoto tour={t} eager={i < 3} className="aspect-[1.65] w-full" />
                    </div>
                    <p className="mt-4 text-xs font-semibold tracking-[0.14em] text-[#a73d24] uppercase">{kindText[t.kind] || 'Tour'}</p>
                    <h3 className="mt-1 font-display text-2xl font-semibold leading-tight tracking-tight">{t.name}</h3>
                    <div className="mt-3 mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#405f59]">
                      <span className="inline-flex items-center gap-2"><Clock className="size-4" aria-hidden />{length(t)}</span>
                      {t.maxParticipants > 0 && <span className="inline-flex items-center gap-2"><Users className="size-4" aria-hidden />Up to {t.maxParticipants} guests</span>}
                      {t.meetingPoint?.name && <span className="inline-flex w-full items-center gap-2"><MapPin className="size-4" aria-hidden />{t.meetingPoint.name}</span>}
                      {next[t.id] && <span>Next: {when(next[t.id] as string)}</span>}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-black/15 pt-3 text-sm">
                      {fare ? <div>From <strong className="text-xl">{fare.price}</strong> {fare.unit}
                        <p className="mt-1 text-[#405f59] sm:min-h-5">{fare.note}</p>
                      </div> : <span>View details</span>}
                      <ArrowRight className="size-6 text-[#ae4026]" aria-hidden />
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {points.length > 0 && (
        <section id="meet" className="mx-auto max-w-7xl scroll-mt-4 px-5 pt-16 sm:px-8 sm:pt-20">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ae4026]">Meeting points</p>
          <h2 className="display mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Where tours start</h2>
          <ul className="mt-8 grid gap-5 md:grid-cols-3">
            {points.map((p) => (
              <li key={p.name} className="flex flex-col rounded-2xl bg-[#103c36] p-6 text-white">
                <MapPin className="size-6 text-[#ffcfac]" aria-hidden />
                <h3 className="mt-3 font-display text-xl font-semibold">{p.name}</h3>
                <p className="mt-1 text-sm text-white/75">{p.address}</p>
                {p.instructions && <p className="mt-3 text-sm text-white/85">{p.instructions}</p>}
                <ul className="mt-4 space-y-1 border-t border-white/15 pt-3 text-sm">{p.tours.map((t) => <li key={t.id}><Link href={`/tours/${t.slug}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{t.name}</Link></li>)}</ul>
                {p.mapLink && <a href={p.mapLink} target="_blank" rel="noreferrer" className="mt-auto inline-flex min-h-11 items-center gap-1 pt-2 text-sm font-semibold text-[#ffcfac]">Open map <ArrowRight className="size-4" aria-hidden /></a>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
