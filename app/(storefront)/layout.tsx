import type { Metadata } from 'next'
import { Shell } from '@/features/storefront/components/Shell'
import { operatorNameCached } from '@/features/storefront/lib/cached'

export async function generateMetadata(): Promise<Metadata> {
  const name = await operatorNameCached()
  const description = `Book tours and activities with ${name}`
  return { title: name, description, openGraph: { title: name, description, type: 'website', siteName: name } }
}

export default function StorefrontLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>
}
