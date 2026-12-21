import Link from 'next/link'
import { ArrowDown, ArrowUpRight, Clock, MapPin, Sunrise } from 'lucide-react'
import { nextDeparture, toursCached } from '../lib/cached'
import { startingFare, hoursText, kindText, when, dayOf } from '../lib/format'
import { TourPhoto } from '../components/TourPhoto'
import { TourIndex } from '../components/TourIndex'
import { BookingBar } from '../components/BookingBar'

function meetingPoints(tours: any[]) {
  const m = new Map<string, { key: string; name: string; address: string; instructions: string; mapLink: string; tours: any[] }>()
  for (const t of tours) {
    const mp = t.meetingPoint
    if (!mp?.name) continue
    // The public catalog has no meeting point ID. A shared name alone does not imply the same directions.
    const point = { name: mp.name, address: mp.address || '', instructions: mp.instructions || '', mapLink: mp.mapLink || '' }
    const key = JSON.stringify(point)
    const e = m.get(key) || { key, ...point, tours: [] as any[] }
    e.tours.push(t)
    m.set(key, e)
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
  const soon = tours.filter(t => next[t.id]).sort((a,b) => String(next[a.id]).localeCompare(String(next[b.id])))
  const coast = tours.some(t => t.kind === 'water') && tours.some(t => t.kind === 'walking')
  return <>
    <section className="harbor">
      <div className="frame">
        <p className="kicker"><Sunrise aria-hidden size={23} /> Guided tours</p>
        <h1>{city || 'Explore'}<br/><em>{coast ? 'by land & sea' : 'with a local'}</em></h1>
        {!!tours.length && <a className="sun" href="#tours">Browse tours <ArrowDown size={19} aria-hidden /></a>}
      </div>
    </section>
    {!tours.length ? <p className="p-10 text-center">No tours on sale right now. <Link className="underline" href="/lookup">Find an existing booking</Link></p> : <>
      <TourIndex items={tours.map((t,i) => {
        const fare = startingFare(t)
        const kind = kindText[t.kind] || 'Tour'
        return { id: t.id, kind, card: (
          <Link href={'/tours/' + t.slug} className="trip">
            <div className="shot"><TourPhoto tour={t} eager={i < 3}/><span><Clock size={15} aria-hidden/>{length(t)}</span></div>
            <p className="kicker">{kind}</p>
            <h3>{t.name}</h3>
            {t.meetingPoint?.name && <p className="dock"><MapPin size={16} aria-hidden/>{t.meetingPoint.name}</p>}
            <div className="fare">
              {fare ? <div>From <strong>{fare.price}</strong> {fare.unit}{fare.note && <small>{fare.note}</small>}</div> : 'View tour'}
              <ArrowUpRight aria-hidden/>
            </div>
          </Link>
        )}
      })}/>
      <section id="departures" className="sailing"><div className="frame">
        <h2>Departures</h2>
        <BookingBar tours={tours.map(t => ({ slug: t.slug, name: t.name }))} />
        {!!soon.length && <><h3 className="kicker">Next available by tour</h3>
          {soon.map(t => <Link key={t.id} href={'/tours/' + t.slug + '?date=' + dayOf(next[t.id]!) + '#book'}>
            <time dateTime={next[t.id]!}>{when(next[t.id]!)}</time><strong>{t.name}</strong><ArrowUpRight size={21} aria-hidden/>
          </Link>)}</>}
      </div></section>
    </>}
    {!!points.length && <section id="meet" className="frame">
      <h2>Meeting points</h2>
      <ol>{points.map(p => <li key={p.key}>
        <MapPin aria-hidden/><h3>{p.name}</h3><p>{p.address}</p>
        {p.instructions && <p>{p.instructions}</p>}
        {p.mapLink && <a href={p.mapLink} target="_blank" rel="noreferrer">Open map ↗</a>}
        <div>{p.tours.map(t => <Link key={t.id} href={'/tours/' + t.slug}>{t.name}</Link>)}</div>
      </li>)}</ol>
    </section>}
  </>
}
