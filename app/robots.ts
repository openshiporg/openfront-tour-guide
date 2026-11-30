import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'

export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers()
  const base = `${h.get('x-forwarded-proto') || 'https'}://${h.get('x-forwarded-host') || h.get('host')}`
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api', '/checkout', '/manage', '/waiver', '/bookings'] }], sitemap: `${base}/sitemap.xml` }
}
