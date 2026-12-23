'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { StatusLabel } from '../../components/StatusLabel'
import { dayIn, money, timeIn } from '../../lib/format'
import { archiveBookingAction, refundAction, requestApprovalAction, resetGuestLinkAction } from '../actions/bookings'

import { STATUSES } from '../statuses'
import { MoveBooking } from './MoveBooking'
import { ChangeParty } from './ChangeParty'

export function BookingsClient({ rows, total, search, counts, active, thresholdCents, canRefund, canArchive = false, showArchived = false }: { rows: any[]; total: number; search: string; counts: Record<string, number>; active: string | null; thresholdCents: number; canRefund: boolean; canArchive?: boolean; showArchived?: boolean }) {
  const router = useRouter()
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [amount, setAmount] = React.useState('')
  const [reason, setReason] = React.useState('')
  const [newLink, setNewLink] = React.useState<{ ref: string; url: string } | null>(null)
  const [linkReason, setLinkReason] = React.useState('')
  const [resetting, setResetting] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)
  const [archiveReason, setArchiveReason] = React.useState('')
  const [archiving, setArchiving] = React.useState<string | null>(null)
  // Owner/manager hide a test or junk booking from these lists, or bring it back. Payments and refunds are untouched.
  const setArchived = async (b: any, archived: boolean) => {
    setError(null); setNotice(null); setArchiving(b.id)
    try {
      const r: any = await archiveBookingAction(b.id, archived, archiveReason.trim())
      if (r.success) { setArchiveReason(''); setNotice(`${b.bookingRef} ${archived ? 'archived. It no longer shows in the booking lists' : 'restored to the booking lists'}.`); router.refresh() } else setError(r.error || 'Could not archive the booking')
    } catch { setError('Could not archive the booking') } finally { setArchiving(null) }
  }
  // Show a page at a time: a phone should not have to scroll through every booking to reach the end of the list.
  const PAGE = 20
  const [shown, setShown] = React.useState(PAGE)
  const visible = rows.slice(0, shown)
  const tabHref = (s: string | null) => { const p = new URLSearchParams(); if (s) p.set('status', s); if (search) p.set('q', search); if (showArchived) p.set('archived', '1'); const qs = p.toString(); return `/dashboard/platform/bookings${qs ? `?${qs}` : ''}` }
  const resetLink = async (b: any) => {
    setError(null); setNotice(null); setNewLink(null); setCopied(false); setResetting(b.id)
    try {
      const r: any = await resetGuestLinkAction(b.id, linkReason.trim())
      if (r.success) { setLinkReason(''); setNewLink({ ref: b.bookingRef, url: `${window.location.origin}${r.link}` }) } else setError(r.error || 'Could not reset the link')
    } catch { setError('Could not reset the link') } finally { setResetting(null) }
  }
  const copyLink = async () => { if (!newLink) return; try { await navigator.clipboard.writeText(newLink.url); setCopied(true) } catch { setCopied(false) } }
  const refund = async (b: any, cancel: boolean) => {
    setError(null); setNotice(null)
    const cents = Math.round(Number(amount || (b.totalCents - b.refundedCents) / 100) * 100)
    try {
      const r = await refundAction(b.id, cents, reason, cancel)
      if (r.success) {
        const receipt = (r.data as any)?.refundBooking
        setAmount(''); setReason('')
        setNotice(receipt?.refundId && receipt.refundedCents > 0
          ? `Refunded ${money(receipt.refundedCents, b.currencyCode)} on ${b.bookingRef}`
          : 'No payment refund recorded. Check the booking and any reseller credit.')
        router.refresh(); return
      }
      if (/over the approval threshold/.test(r.error || '')) {
        // Over the threshold: file (or find) the approval request for this exact booking, amount and reason; no ids to paste.
        const req = await requestApprovalAction(b.id, cents, reason.trim())
        const lapsed = /approval expired/.test(r.error || '') ? 'The earlier approval expired before the refund was issued. ' : ''
        if (req.success) setNotice(`${lapsed}Approval requested for ${money(cents, b.currencyCode)} on ${b.bookingRef}. Another manager approves it under Refund approvals, then press Refund again within 2 hours.`)
        else setError(req.error || 'Could not request approval')
        router.refresh(); return
      }
      if (r.error?.startsWith('Partial refund:')) { setAmount(''); router.refresh() }
      setError(r.error || 'Refund failed')
    } catch { setError('Refund failed') }
  }
  return (
    <div className="space-y-3 p-4">
      <div className="overflow-x-auto"><div role="tablist" className="inline-flex gap-1 rounded-lg bg-muted p-1">
        {[null, ...STATUSES].map((s) => (
          <Link key={s || 'all'} role="tab" aria-selected={active === s} href={tabHref(s)} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${active === s ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}>
            {s ? s.replaceAll('_', ' ') : 'all'} <span className="font-mono">{counts[s || 'all'] ?? 0}</span>
          </Link>
        ))}
      </div></div>
      {(showArchived || (counts.archived ?? 0) > 0) && <p className="text-sm text-muted-foreground">{showArchived ? <>Showing archived bookings. <Link className="inline-flex min-h-11 items-center underline" href="/dashboard/platform/bookings">Back to bookings</Link></> : <Link className="inline-flex min-h-11 items-center underline" href="/dashboard/platform/bookings?archived=1">Archived bookings ({counts.archived})</Link>}</p>}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {notice && <p role="status" className="font-mono text-xs uppercase tracking-wide text-emerald-700">{notice}</p>}
      {newLink && (
        <div role="status" className="space-y-2 rounded-xl border p-3 text-sm" data-new-link>
          <p className="font-mono text-xs uppercase tracking-wide text-emerald-700">Guest link reset · {newLink.ref}</p>
          <p>The old link no longer works. Give the guest this one:</p>
          <p className="break-all font-mono">{newLink.url}</p>
          <Button size="sm" variant="outline" onClick={copyLink}>{copied ? 'Copied' : 'Copy link'}</Button>
        </div>
      )}
      <form action="/dashboard/platform/bookings" className="flex max-w-xl gap-2" role="search">
        {active && <input type="hidden" name="status" value={active} />}
        <Input type="search" name="q" aria-label="Search bookings" placeholder="Search by guest, booking code or email" defaultValue={search} />
        <Button type="submit" variant="outline" className="h-11 shrink-0">Search</Button>
      </form>
      {search && <p className="text-sm text-muted-foreground">{total} {total === 1 ? 'booking matches' : 'bookings match'} “{search}”. <Link className="underline" href={active ? `/dashboard/platform/bookings?status=${active}` : '/dashboard/platform/bookings'}>Clear search</Link></p>}
      <ul className="space-y-2">
        {visible.map((b) => (
          <li key={b.id} className="rounded-xl border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-sm font-semibold">{b.guestName} <span className="font-mono text-muted-foreground">{b.bookingRef}</span></p><p className="truncate text-sm text-muted-foreground">{b.departure?.tour?.name} · {b.departure && `${dayIn(b.departure.startAt)} ${timeIn(b.departure.startAt)}`}</p></div>
              <StatusLabel status={b.status} />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-mono">{money(b.totalCents, b.currencyCode)}{b.refundedCents ? ` (−${money(b.refundedCents, b.currencyCode)})` : ''} · {b.seats} seats · {String(b.source).replaceAll('_', ' ')}</span>
              <span className="flex flex-wrap gap-2">
              {b.status === 'confirmed' && b.source !== 'reseller' && b.departure && new Date(b.departure.startAt).getTime() > Date.now() && (
                <MoveBooking booking={b} onDone={(m) => { setNewLink(null); if (m.kind === 'ok') { setError(null); setNotice(m.text) } else { setNotice(null); setError(m.text) } }} />
              )}
              {b.status === 'confirmed' && b.source !== 'reseller' && b.departure && new Date(b.departure.startAt).getTime() > Date.now() && (
                <ChangeParty booking={b} onDone={(m) => { setNewLink(null); if (m.kind === 'ok') { setError(null); setNotice(m.text) } else { setNotice(null); setError(m.text) } }} />
              )}
              {b.status === 'confirmed' && b.source !== 'reseller' && (
                <Popover>
                  <PopoverTrigger asChild><Button size="sm" variant="outline">Reset guest link</Button></PopoverTrigger>
                  <PopoverContent className="w-72 space-y-2">
                    <p className="text-sm text-muted-foreground">The current manage link for {b.bookingRef} stops working at once. You get a new one to give the guest.</p>
                    <Input placeholder="Reason" value={linkReason} onChange={(e) => setLinkReason(e.target.value)} />
                    <Button size="sm" className="w-full" disabled={!linkReason.trim() || resetting === b.id} onClick={() => resetLink(b)}>{resetting === b.id ? 'Resetting…' : 'Reset link'}</Button>
                  </PopoverContent>
                </Popover>
              )}
              {canRefund && ['confirmed', 'checked_in', 'completed', 'no_show', 'partially_refunded'].includes(b.status) && (
                <Popover>
                  <PopoverTrigger asChild><Button size="sm" variant="outline">Refund</Button></PopoverTrigger>
                  <PopoverContent className="w-72 space-y-2">
                    <p className="text-sm text-muted-foreground">Refunds that take a booking over {money(thresholdCents, 'USD')} in total need another manager&apos;s approval.</p>
                    <Input inputMode="decimal" placeholder={`Amount (max ${((b.totalCents - b.refundedCents) / 100).toFixed(2)})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
                    <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                    <Button size="sm" className="w-full" disabled={!reason.trim()} onClick={() => refund(b, false)}>Refund</Button>
                    <Button size="sm" variant="outline" className="w-full" disabled={!reason.trim()} onClick={() => refund(b, true)}>Refund and cancel</Button>
                  </PopoverContent>
                </Popover>
              )}
              {canArchive && (
                <Popover>
                  <PopoverTrigger asChild><Button size="sm" variant="outline">{showArchived ? 'Restore' : 'Archive'}</Button></PopoverTrigger>
                  <PopoverContent className="w-72 space-y-2">
                    <p className="text-sm text-muted-foreground">{showArchived ? `${b.bookingRef} goes back into the booking lists.` : `${b.bookingRef} leaves the booking lists. Its payments, refunds and history are kept, and it can be restored.`}</p>
                    <Input placeholder="Reason" value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)} />
                    <Button size="sm" className="w-full" disabled={!archiveReason.trim() || archiving === b.id} onClick={() => setArchived(b, !showArchived)}>{archiving === b.id ? 'Saving…' : showArchived ? 'Restore booking' : 'Archive booking'}</Button>
                  </PopoverContent>
                </Popover>
              )}
              </span>
            </div>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-muted-foreground">{search ? 'No bookings match that search.' : 'No bookings.'}</li>}
      </ul>
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>Showing {visible.length} of {total}, newest first.</span>
          {shown < rows.length && <Button variant="outline" className="h-11" onClick={() => setShown((n) => n + PAGE)}>Show more</Button>}
          {shown >= rows.length && rows.length < total && <span>Search to find an older booking.</span>}
        </div>
      )}
    </div>
  )
}
