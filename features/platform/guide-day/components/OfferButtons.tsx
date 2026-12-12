'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { guideAction } from '../../guides/actions/guides'

export function OfferButtons({ assignmentId }: { assignmentId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  async function answer(status: 'accepted' | 'declined') {
    setBusy(true); setMsg('')
    try { const r = await guideAction('respondToAssignment', { assignmentId, status }); if (!r.success) setMsg(r.error || 'Could not save your answer'); else router.refresh() } catch { setMsg('Could not save your answer') } finally { setBusy(false) }
  }
  return <div className="mt-2 flex flex-wrap items-center gap-2">
    <Button className="h-11" disabled={busy} onClick={() => answer('accepted')}>Accept</Button>
    <Button className="h-11" variant="outline" disabled={busy} onClick={() => answer('declined')}>Decline</Button>
    {msg && <p role="alert" className="text-sm text-rose-600">{msg}</p>}
  </div>
}
