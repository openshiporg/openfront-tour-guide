import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { originFromHeaders } from '@/features/keystone/mcp-oauth/core'
import { getTours } from '@/features/storefront/lib/data'

export const dynamic = 'force-dynamic'

// The home page and every tour on sale, so search engines find the operator's tours.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const h = await headers()
  const base = originFromHeaders(h) || ''
  const tours = await getTours().catch(() => [])
  return [{ url: `${base}/`, changeFrequency: 'daily', priority: 1 }, ...tours.filter((t: any) => t?.slug).map((t: any) => ({ url: `${base}/tours/${t.slug}`, changeFrequency: 'daily' as const, priority: 0.8 }))]
}
