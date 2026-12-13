import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Check, Clock, MapPin, ShieldCheck, Users } from 'lucide-react'
import { getAvailability } from '../lib/data'
import { toursCached } from '../lib/cached'
import { StickyBook } from '../components/StickyBook'
import { hoursText, kindText, lines, startingFare } from '../lib/format'
import { describePolicy } from '../../keystone/lib/tour-self-service'
import { TourPicker } from '../components/TourPicker'
import { TourPhoto } from '../components/TourPhoto'

function List({ title, items, mark = true }: { title: string; items: string[]; mark?: boolean }) {
  if (!items.length) return null
  return (
    <div>
      <h2 className="display text-2xl font-semibold tracking-tight">{title}</h2>
      <ul className="mt-3 space-y-2 text-[#103c36]/85">{items.map((x) => <li key={x} className="flex gap-2.5">{mark ? <Check className="mt-0.5 size-5 shrink-0 text-[#ae4026]" aria-hidden /> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#103c36]/40" />}<span>{x}</span></li>)}</ul>
    </div>
  )
}

export async function TourScreen({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<{ date?: string; guests?: string }> }) {
  const { slug } = await params
  const sp = (await searchParams) || {}
  const tour = (await toursCached()).find((t: any) => t.slug === slug)
  if (!tour) notFound()
  const from = new Date()
  const departures = await getAvailability(tour.id, from.toISOString(), new Date(from.getTime() + 60 * 86400000).toISOString())
  const mp = tour.meetingPoint
  const policy = tour.cancellationPolicy ? describePolicy(tour.cancellationPolicy.rules) : []
  const length = tour.durationDays > 1 ? `${tour.durationDays} days` : hoursText(tour.durationMinutes)
  const lowest = tour.ticketTypes.length ? Math.min(...tour.ticketTypes.map((x: any) => x.priceCents)) : 0
  const facts = [
    tour.minAge > 0 && { icon: Users, k: 'Minimum age', v: String(tour.minAge) },
    tour.fitnessLevel && { icon: Users, k: 'Fitness', v: tour.fitnessLevel },
    tour.requiresWaiverId && { icon: ShieldCheck, k: 'Waiver', v: 'Each guest signs one after booking' },
  ].filter(Boolean) as { icon: any; k: string; v: string }[]
  const guests = Math.max(0, Math.min(10, parseInt(sp.guests || '', 10) || 0))
  const fare = startingFare(tour)
  const prices = tour.ticketTypes.map((x: any) => x.priceCents)
  // Structured data so search engines can show the tour with its price range and whether seats are open.
  const ld = { '@context': 'https://schema.org', '@type': 'TouristTrip', name: tour.name, ...(tour.description ? { description: tour.description } : {}), ...(lowest > 0 ? { offers: { '@type': 'AggregateOffer', priceCurrency: tour.ticketTypes[0].currencyCode || 'USD', lowPrice: (lowest / 100).toFixed(2), highPrice: (Math.max(...prices) / 100).toFixed(2), offerCount: prices.length, availability: departures.some((d: any) => d.remaining > 0) ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' } } : {}) }
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).split('<').join(String.fromCharCode(92) + 'u003c') }} />
      {fare && departures.length > 0 && <StickyBook price={fare.price} unit={fare.unit} note={fare.note} />}
      <section className="cover relative isolate md:min-h-80 lg:min-h-[25rem]">
        <div className="cover-image relative aspect-[3/2] md:aspect-auto">
          <TourPhoto tour={tour} eager className="absolute inset-0 size-full" />
        </div>
        <div className="cover-copy flex w-full flex-col justify-end px-5 py-6 md:justify-center md:py-10 md:pr-10">
          <Link href="/#tours" className="absolute top-4 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full bg-[#103c36]/90 px-3 text-sm hover:underline md:static md:mb-6 md:px-0"><ArrowLeft className="size-4" aria-hidden />All tours</Link>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffcfac]">{kindText[tour.kind] || 'Tour'}</p>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.08] tracking-tight lg:text-5xl">{tour.name}</h1>
          <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <span className="inline-flex items-center gap-2"><Clock className="size-4" aria-hidden />{length}</span>
            {tour.maxParticipants > 0 && <span className="inline-flex items-center gap-2"><Users className="size-4" aria-hidden />Up to {tour.maxParticipants} guests</span>}
            {mp?.name && <span className="inline-flex w-full items-center gap-2"><MapPin className="size-4" aria-hidden />{mp.name}</span>}
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-10 px-5 pt-8 sm:px-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14">
        <div className="min-w-0 space-y-10">
          {tour.description && <p className="max-w-prose font-display text-xl leading-relaxed text-[#103c36] sm:text-2xl">{tour.description}</p>}
          <dl className="space-y-3 empty:hidden">
            {facts.map(({ icon: Icon, k, v }) => (
              <div key={k} className="flex items-start gap-2 text-sm">
                <Icon className="mt-0.5 size-4 shrink-0 text-[#ae4026]" aria-hidden />
                <dt className="font-semibold">{k}:</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <List title="Highlights" items={lines(tour.highlights)} />
          <List title="Included" items={lines(tour.inclusions)} />
          <List title="Not included" items={lines(tour.exclusions)} mark={false} />
          {tour.whatToBring && <div><h2 className="display text-2xl font-semibold tracking-tight">What to bring</h2><p className="mt-3 max-w-prose whitespace-pre-line text-[#103c36]/85">{tour.whatToBring}</p></div>}
          {mp && (
            <div className="rounded-2xl bg-[#103c36] p-6 text-white">
              <MapPin className="size-6 text-[#ffcfac]" aria-hidden />
              <h2 className="display mt-3 text-2xl font-semibold tracking-tight">Where to meet</h2>
              <p className="mt-2"><span className="font-semibold">{mp.name}</span>{mp.address ? <span className="text-white/75">, {mp.address}</span> : ''}</p>
              {mp.instructions && <p className="mt-2 text-sm text-white/85">{mp.instructions}</p>}
              {mp.mapLink && <a href={mp.mapLink} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#ffcfac] underline-offset-4 hover:underline">Open map</a>}
            </div>
          )}
          {policy.length > 0 && (
            <div>
              <h2 className="display text-2xl font-semibold tracking-tight">Cancelling</h2>
              <ul className="mt-3 space-y-2 text-[#103c36]/85">
                {policy.map((p) => <li key={p} className="flex gap-2.5"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#ae4026]" aria-hidden /><span>{p}</span></li>)}
                {tour.cancellationPolicy.weatherFullRefund && <li className="flex gap-2.5"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#ae4026]" aria-hidden /><span>Full refund if we cancel for weather</span></li>}
              </ul>
            </div>
          )}
        </div>
        <aside id="book" className="min-w-0 scroll-mt-4 lg:sticky lg:top-6 lg:self-start">
          <div className="overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-30px_rgba(16,60,54,.5)] ring-1 ring-[#103c36]/10">
            <div className="bg-[#103c36] px-5 py-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffcfac]">Book this tour</p>
              {fare && <p className="mt-1">From <strong className="font-display text-3xl font-semibold lining-nums">{fare.price}</strong> {fare.unit}</p>}
              {fare?.note && <p className="mt-1 text-sm">{fare.note}</p>}
            </div>
            <div className="p-5"><TourPicker tour={tour} departures={departures} initialDate={sp.date || ''} initialGuests={guests} /></div>
          </div>
        </aside>
      </div>
    </div>
  )
}
