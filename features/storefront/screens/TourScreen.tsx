import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Activity, ArrowLeft, Check, Clock, MapPin, ShieldCheck, Users } from 'lucide-react'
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
      <ul className="mt-3 space-y-2 text-[#152c47]/85">{items.map((x) => <li key={x} className="flex gap-2.5">{mark ? <Check className="mt-0.5 size-5 shrink-0 text-[#164bba]" aria-hidden /> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#152c47]/40" />}<span>{x}</span></li>)}</ul>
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
    tour.fitnessLevel && { icon: Activity, k: 'Fitness', v: tour.fitnessLevel },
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
      <div className="frame excursion">
        <div className="trail"><Link href="/#tours"><ArrowLeft size={17} aria-hidden/>All tours</Link><span>/</span>{kindText[tour.kind] || 'Tour'}</div>
        <h1>{tour.name}</h1>
        <div className="quick">
          <span><Clock aria-hidden/>{length}</span>
          {tour.maxParticipants > 0 && <span><Users aria-hidden/>Up to {tour.maxParticipants} guests</span>}
          {mp?.name && <a href="#start"><MapPin aria-hidden/>{mp.name}</a>}
        </div>
        <div className="spread">
          <article>
            <TourPhoto tour={tour} eager className="panorama"/>
            {tour.description && <p className="lede">{tour.description}</p>}
            <dl>{facts.map(({ icon: Icon, k, v }) => <div key={k}><dt><Icon aria-hidden size={17}/>{k}</dt><dd>{v}</dd></div>)}</dl>
          <List title="Highlights" items={lines(tour.highlights)} />
          <List title="Included" items={lines(tour.inclusions)} />
          <List title="Not included" items={lines(tour.exclusions)} mark={false} />
          {tour.whatToBring && <div><h2 className="display text-2xl font-semibold tracking-tight">What to bring</h2><p className="mt-3 max-w-prose whitespace-pre-line text-[#152c47]/85">{tour.whatToBring}</p></div>}
          {mp && (
            <div className="rendezvous" id="start">
              <MapPin className="size-6 text-[#ffda71]" aria-hidden />
              <h2 className="display mt-3 text-2xl font-semibold tracking-tight">Where to meet</h2>
              <p className="mt-2"><span className="font-semibold">{mp.name}</span>{mp.address ? <span className="text-white/75">, {mp.address}</span> : ''}</p>
              {mp.instructions && <p className="mt-2 text-sm text-white/85">{mp.instructions}</p>}
              {mp.mapLink && <a href={mp.mapLink} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#ffda71] underline-offset-4 hover:underline">Open map</a>}
            </div>
          )}
          {policy.length > 0 && (
            <div>
              <h2 className="display text-2xl font-semibold tracking-tight">Cancellation policy</h2>
              <ul className="mt-3 space-y-2 text-[#152c47]/85">
                {policy.map((p) => <li key={p} className="flex gap-2.5"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#164bba]" aria-hidden /><span>{p}</span></li>)}
                {tour.cancellationPolicy.weatherFullRefund && <li className="flex gap-2.5"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#164bba]" aria-hidden /><span>Full refund if we cancel for weather</span></li>}
              </ul>
            </div>
          )}
          </article>
          <aside id="book">
            <div className="stub">
              <h2 className="kicker">{tour.kind === 'private_only' ? 'Book a private tour' : 'Book this tour'}</h2>
              {fare && <p>From <strong>{fare.price}</strong> {fare.unit}</p>}
              {fare?.note && <small>{fare.note}</small>}
            </div>
            <TourPicker key={`${tour.id}:${sp.date || ''}:${guests}`} tour={tour} departures={departures} initialDate={sp.date || ''} initialGuests={guests}/>
          </aside>
        </div>
      </div>
    </div>
  )
}
