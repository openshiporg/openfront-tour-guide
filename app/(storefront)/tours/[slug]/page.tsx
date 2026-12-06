import type { Metadata } from 'next'
import { TourScreen } from '@/features/storefront/screens/TourScreen'
import { operatorNameCached, toursCached } from '@/features/storefront/lib/cached'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const [tours, name] = await Promise.all([toursCached(), operatorNameCached()])
  const tour = tours.find((t: any) => t.slug === slug)
  if (!tour) return { title: name }
  const description = tour.description || `Book ${tour.name} with ${name}`
  return { title: `${tour.name} | ${name}`, description, openGraph: { title: tour.name, description, type: 'website', siteName: name } }
}

export default TourScreen
