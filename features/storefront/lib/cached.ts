import { cache } from 'react'
import { getAvailability, getOperatorName, getTours } from './data'

// One read per request: the page, its metadata and the header all ask for the same tours and operator name.
export const toursCached = cache(() => getTours())
export const operatorNameCached = cache(() => getOperatorName())

// The first time with seats in the next two weeks, per tour. Kept for a minute so the home page does not ask on every view.
const nextTimes = new Map<string, { at: number; value: string | null }>()
export async function nextDeparture(tourId: string): Promise<string | null> {
  const hit = nextTimes.get(tourId)
  if (hit && Date.now() - hit.at < 60000) return hit.value
  const from = new Date()
  const rows = await getAvailability(tourId, from.toISOString(), new Date(from.getTime() + 14 * 86400000).toISOString()).catch(() => [] as any[])
  const first = rows.find((r: any) => r.remaining > 0)?.startAt
  const value = first ? new Date(first).toISOString() : null
  nextTimes.set(tourId, { at: Date.now(), value })
  return value
}
