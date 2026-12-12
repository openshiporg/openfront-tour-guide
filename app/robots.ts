import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { originFromHeaders } from '@/features/keystone/mcp-oauth/core'

export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers()
  const base = originFromHeaders(h) || ''
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api', '/checkout', '/manage', '/waiver', '/bookings'] }], sitemap: `${base}/sitemap.xml` }
}
