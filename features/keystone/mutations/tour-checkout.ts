import { createHash } from 'node:crypto';
import { command, audit, authorize, hashToken, assertProof, humanCode, derivedToken, manageToken, lockTransactionKey, departureOccupancy, occupancyNumbers, userFacingError } from '../lib/tour-command';
import { fastOperatorBooking } from './tour-operator-booking';
import { sendBookingConfirmationEmail } from '../lib/mail';
import { placeHold } from './tour-catalog';
import { createPayment, getPaymentStatus, refundPayment } from '../utils/paymentProviderAdapter';
import { getPublicPaymentProviderConfig } from '../utils/paymentProviderConfig';
import { refundPolicyAmount, basisPoints, minimumDecision } from '../lib/tour-money';
import { promoteWaitlist, markWaitlistConverted, closeWaitlist } from './tour-waitlist';
import { allocateRefund, legKey, legWhere, refundRequestRefusal } from '../lib/tour-tender';
import { findCardByCode, debitCard, returnToCard } from './tour-gift-cards';
import { unusable, applyCard } from '../lib/tour-gift-card';
import { assertMove } from '../lib/stateMachines';
import { expireStaleHolds, releaseHoldPromos } from './tour-catalog';
import { consumeManagerApproval, requestManagerApproval, approveManagerApproval } from '../utils/managerApproval';

const LIVE = ['confirmed', 'checked_in', 'completed', 'no_show', 'partially_refunded', 'refunded'];
const norm = (s: string) => String(s || '').trim().toLowerCase();

async function provider(prisma: any) {
  const p = await prisma.paymentProvider.findFirst({ where: { code: 'pp_stripe', isInstalled: true } });
  if (!p) throw new Error('Payment provider is not configured');
  return p;
}
export async function refreshDepartureStatus(tx: any, departureId: string) {
  const o = await departureOccupancy(tx, departureId);
  const d = o.departure;
  if (!['scheduled', 'on_sale', 'min_not_met', 'confirmed', 'full'].includes(d.status)) return;
  const next = o.booked >= d.capacity ? 'full' : o.booked >= d.tour.minParticipants ? 'confirmed' : d.status === 'min_not_met' ? 'min_not_met' : 'on_sale';
  if (next !== d.status) await tx.departure.update({ where: { id: d.id }, data: { status: next } });
  // The minimum is met again: the 'run or cancel' decision the sweep raised no longer needs anyone.
  if (next === 'confirmed' || next === 'full') await tx.operationalTask.updateMany({ where: { taskKey: `min:${d.id}`, status: 'open' }, data: { status: 'resolved' } });
}
export function buildParticipants(quote: any, input: any[]) {
  const tickets = quote.lines.filter((l: any) => l.kind === 'ticket');
  const total = tickets.reduce((n: number, l: any) => n + l.qty, 0);
  if (!Array.isArray(input) || input.length !== total) throw new Error('Provide one participant per ticket');
  const remaining = new Map<string, number>(tickets.map((l: any) => [l.catalogId, l.qty]));
  return input.map(p => {
    const line = tickets.find((l: any) => l.catalogId === p.ticketTypeId);
    if (!line || !(remaining.get(line.catalogId)! > 0)) throw new Error('Participants do not match selected tickets');
    remaining.set(line.catalogId, remaining.get(line.catalogId)! - 1);
    const name = String(p.fullName || '').trim();
    if (!name || name.length > 120) throw new Error('Participant name required');
    if (p.age !== undefined && p.age !== null && (line.minAge != null && p.age < line.minAge || line.maxAge != null && p.age > line.maxAge)) throw new Error(`${name} does not meet the age range for ${line.name}`);
    return { fullName: name, age: p.age ?? null, email: String(p.email || '').trim(), dietary: String(p.dietary || ''), medicalNotes: String(p.medicalNotes || ''), snapshot: { ticketTypeId: line.catalogId, name: line.name, unitPriceCents: line.unitPriceCents } };
  });
}
export async function newBooking(tx: any, a: { quote: any; lead: any; participants: any[]; source: string; channel?: any; holdId: string; customerId?: string | null; status: string }) {
  const q = a.quote;
  const commission = a.channel ? basisPoints(q.totalCents, a.channel.commissionBps) : 0;
  let bookingRef = '';
  for (let i = 0; i < 5; i++) { bookingRef = `TG-${humanCode(8)}`; if (!await tx.booking.findUnique({ where: { bookingRef } })) break; }
  const booking = await tx.booking.create({ data: {
    bookingRef, departureId: q.departureId, customerId: a.customerId || undefined, guestName: String(a.lead.name || '').trim(), guestEmail: norm(a.lead.email), guestPhone: String(a.lead.phone || ''),
    status: a.status, channelId: a.channel?.id, source: a.source, subtotalCents: q.subtotalCents, addOnsCents: q.addOnsCents, discountCents: q.discountCents, taxCents: q.taxCents, totalCents: q.totalCents, channelCommissionCents: commission,
    currencyCode: q.currencyCode, seats: 0, policySnapshot: q.policy, tourSnapshot: { ...q.tour, promo: q.promo }, holdId: a.holdId, specialRequests: String(a.lead.specialRequests || ''), pickupLocation: String(a.lead.pickupLocation || ''),
    lines: { create: q.lines.map((l: any) => ({ name: l.name, unitPriceCents: l.unitPriceCents, qty: l.qty, seatsUsed: l.seatsUsed, kind: l.kind, totalCents: l.unitPriceCents * l.qty, currencyCode: q.currencyCode, catalogId: l.catalogId })) },
  } });
  if (!booking.guestName || !booking.guestEmail.includes('@')) throw new Error('Lead booker name and email required');
  for (const p of a.participants) {
    const row = await tx.participant.create({ data: { bookingId: booking.id, fullName: p.fullName, age: p.age, email: p.email, dietary: p.dietary, medicalNotes: p.medicalNotes, ticketTypeSnapshot: p.snapshot, waiverStatus: q.tour.waiverTemplateId ? 'required' : 'not_required' } });
    if (q.tour.waiverTemplateId) await tx.participant.update({ where: { id: row.id }, data: { waiverTokenHash: hashToken(derivedToken('waiver', row.id)) } });
  }
  return booking;
}
// Converts a held reservation into confirmed seats. Caller holds departure:<id> lock.

export async function confirmBooking(tx: any, bookingId: string, actorId: string | null, requestId: string) {
  const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { hold: true } });
  if (booking.status === 'confirmed') return booking;
  const hold = booking.hold;
  const o = await departureOccupancy(tx, booking.departureId, hold?.id, booking.channelId);
  const seats = hold.quantity;
  const lateHold = hold.status !== 'active' || hold.expiresAt <= new Date();
  if (hold.status === 'released' || (lateHold && seats > o.remaining)) return null;
  await tx.inventoryHold.update({ where: { id: hold.id }, data: { status: 'converted' } });
  await tx.booking.update({ where: { id: booking.id }, data: { status: 'confirmed', seats } });
  const redemptions = await tx.promoRedemption.findMany({ where: { holdId: hold.id, status: 'reserved' } });
  for (const r of redemptions) {
    await tx.promoRedemption.update({ where: { id: r.id }, data: { status: 'committed', bookingId: booking.id } });
    await tx.promoCode.update({ where: { id: r.promoCodeId }, data: { usedCount: { increment: 1 } } });
  }
  await markWaitlistConverted(tx, hold.id, booking.bookingRef);
  await refreshDepartureStatus(tx, booking.departureId);
  await audit(tx, actorId, 'booking.confirmed', 'Booking', booking.id, { status: booking.status }, { status: 'confirmed', seats }, '', requestId);
  return tx.booking.findUnique({ where: { id: booking.id } });
}
async function waiverLinks(prisma: any, bookingId: string) {
  const ps = await prisma.participant.findMany({ where: { bookingId, waiverStatus: 'required' }, select: { id: true, fullName: true } });
  return ps.map((p: any) => ({ participantId: p.id, fullName: p.fullName, token: derivedToken('waiver', p.id) }));
}

export async function startBookingCheckout(_r: any, args: any, context: any) {
  const i = args.input; if (!i.token) throw new Error('Booking not found');
  const hold = await context.prisma.inventoryHold.findUnique({ where: { id: i.holdId } });
  if (!hold) throw new Error('Booking not found');
  assertProof(i.token, hold.cartTokenHash);
  const prov = await provider(context.prisma);
  // A gift card is checked here and its share fixed on the payment session; it is debited only when the booking confirms
  // (finalizeBookingPayment), so an abandoned checkout never holds gift value.
  const gift = i.giftCardCode ? await findCardByCode(context.prisma, i.giftCardCode) : null;
  if (i.giftCardCode) { const why = unusable(gift, hold.quote?.currencyCode || 'USD'); if (why) throw userFacingError(new Error(why === 'This gift card is no longer valid' ? 'Gift card not found' : why)); }
  const b = await context.prisma.$transaction(async (tx: any) => {
    await lockTransactionKey(tx, `departure:${hold.departureId}`);
    const h = await tx.inventoryHold.findUnique({ where: { id: hold.id } });
    const existing = await tx.booking.findUnique({ where: { holdId: h.id }, include: { paymentCollection: { include: { paymentSessions: true } } } });
    if (existing) return existing;
    if (h.status !== 'active' || h.expiresAt <= new Date()) throw new Error('Hold expired; choose seats again');
    const quote = { ...h.quote, departureId: h.departureId };
    const participants = buildParticipants(quote, i.participants);
    const booking = await newBooking(tx, { quote, lead: i.lead, participants, source: 'online', holdId: h.id, customerId: context.session?.itemId, status: 'pending_payment' });
    await tx.inventoryHold.update({ where: { id: h.id }, data: { expiresAt: new Date(Math.max(h.expiresAt.getTime(), Date.now() + 15 * 60000)) } }); // a waitlist offer keeps its longer window
    const split = gift ? applyCard(gift.balanceCents, quote.totalCents) : { giftCents: 0, cardCents: quote.totalCents };
    const collection = await tx.paymentCollection.create({ data: { amount: quote.totalCents, description: 'default' } });
    await tx.booking.update({ where: { id: booking.id }, data: { paymentCollectionId: collection.id } });
    await tx.paymentSession.create({ data: { paymentCollectionId: collection.id, paymentProviderId: prov.id, amount: split.cardCents, isSelected: true, idempotencyKey: createHash('sha256').update(`tour-checkout:${h.id}`).digest('hex'), data: { state: 'initializing', ...(gift ? { giftCardId: gift.id, giftCents: split.giftCents, giftLast4: gift.last4 } : {}) } } });
    await audit(tx, context.session?.itemId || null, 'booking.checkout_started', 'Booking', booking.id, null, { totalCents: quote.totalCents }, '', args.idempotencyKey);
    return tx.booking.findUnique({ where: { id: booking.id }, include: { paymentCollection: { include: { paymentSessions: true } } } });
  }, { timeout: 20000 });
  const session = b.paymentCollection.paymentSessions[0];
  let data = session.data || {};
  const giftCents = data.giftCents || 0, cardCents = b.totalCents - giftCents;
  const shares = { totalCents: b.totalCents, giftCents, cardCents, giftLast4: data.giftLast4 || null, currencyCode: b.currencyCode };
  if (cardCents === 0) return { bookingRef: b.bookingRef, clientSecret: null, publishableKey: null, ...shares };
  if (!data.paymentIntentId) {
    const created = await createPayment({ provider: prov, order: { id: b.id, orderNumber: b.bookingRef }, amount: cardCents, currency: b.currencyCode, idempotencyKey: session.idempotencyKey });
    data = { ...data, state: 'ready', paymentIntentId: created.paymentIntentId, clientSecret: created.clientSecret };
    await context.prisma.paymentSession.update({ where: { id: session.id }, data: { isInitiated: true, data } });
  }
  return { bookingRef: b.bookingRef, clientSecret: data.clientSecret, publishableKey: getPublicPaymentProviderConfig(prov.code)?.publishableKey || null, ...shares };
}

export async function finalizeBookingPayment(prisma: any, bookingId: string, actorId: string | null, requestId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { paymentCollection: { include: { paymentSessions: { include: { paymentProvider: true } } } } } });
  if (!booking) throw new Error('Booking not found');
  const session = booking.paymentCollection?.paymentSessions?.find((s: any) => s.isSelected);
  const giftCardId: string | null = session?.data?.giftCardId || null, giftCents: number = session?.data?.giftCents || 0;
  const cardCents = booking.totalCents - giftCents;
  // A card payment can land after the hold lapsed and the lapse cancelled the booking. The money is real, so the booking is revived and
  // decided like any late payment: confirmed if the seats are still free, otherwise cancelled with the payment refunded.
  let revive = false;
  if (booking.status !== 'pending_payment') {
    if (booking.status === 'cancelled' && cardCents > 0 && booking.holdId && session?.data?.paymentIntentId) {
      const lapsed = await prisma.inventoryHold.findUnique({ where: { id: booking.holdId }, select: { status: true } });
      revive = lapsed?.status === 'expired' && !await prisma.payment.findUnique({ where: { idempotencyKey: `tour-payment:${booking.id}` }, select: { id: true } });
    }
    if (!revive) return booking;
  }
  let observed: any = null;
  if (cardCents > 0) {
    if (!session?.data?.paymentIntentId) throw new Error('Payment has not started');
    try {
      observed = await getPaymentStatus({ provider: session.paymentProvider, paymentId: session.data.paymentIntentId });
      if (observed.status !== 'succeeded') throw new Error('Payment not completed');
    } catch (e) { if (revive) return booking; throw e; }
    if (observed.amount !== cardCents || String(observed.currencyCode).toUpperCase() !== booking.currencyCode) throw new Error('Payment amount does not match the booking; operator reconciliation required');
  }
  let failure = '';
  const confirmed = await prisma.$transaction(async (tx: any) => {
    await lockTransactionKey(tx, `departure:${booking.departureId}`);
    if (revive) {
      assertMove('booking', 'cancelled', 'pending_payment');
      const back = await tx.booking.updateMany({ where: { id: booking.id, status: 'cancelled' }, data: { status: 'pending_payment' } });
      if (back.count !== 1) return booking;
      await audit(tx, actorId, 'booking.revived_by_late_payment', 'Booking', booking.id, { status: 'cancelled' }, { status: 'pending_payment' }, 'Card payment arrived after the hold lapsed', requestId);
    }
    // Lock order: departure, then gift card. The card is checked before seats are confirmed, so a balance spent elsewhere in the
    // meantime cancels this booking (and refunds the bank card part) instead of confirming it short.
    if (giftCardId) {
      await lockTransactionKey(tx, `giftcard:${giftCardId}`);
      const card = await tx.giftCard.findUnique({ where: { id: giftCardId } });
      const why = unusable(card, booking.currencyCode) || (card.balanceCents < giftCents ? 'The gift card balance changed before payment finished' : null);
      if (why) failure = `${why}; ${cardCents > 0 ? 'card payment refunded' : 'nothing was charged'}`;
    }
    const result = failure ? null : await confirmBooking(tx, booking.id, actorId, requestId);
    if (!result) {
      failure ||= `Seats were no longer available; ${cardCents > 0 ? 'payment refunded' : 'nothing was charged'}`;
      await tx.booking.update({ where: { id: booking.id }, data: { status: 'cancelled' } });
      await tx.inventoryHold.updateMany({ where: { id: booking.holdId, status: 'active' }, data: { status: 'released' } });
    }
    // Refunds go newest payment first, so the gift card part is recorded a millisecond after the bank card part: a refund puts value
    // back on the gift card first and reaches the bank card only for what the gift card did not cover (no cash-out of gift value).
    const paidAt = new Date();
    if (cardCents > 0) {
      await tx.payment.create({ data: { createdAt: paidAt, idempotencyKey: `tour-payment:${booking.id}`, amount: cardCents, currencyCode: booking.currencyCode, status: 'succeeded', paymentMethod: 'credit_card', cardBrand: observed?.cardBrand || '', cardLast4: observed?.cardLast4 || '', paymentProviderId: session.paymentProviderId, providerPaymentId: session.data.paymentIntentId, orderId: booking.id, paymentCollectionId: booking.paymentCollectionId, processedAt: new Date(), isSplitPayment: giftCents > 0, data: { paymentIntentId: session.data.paymentIntentId } } });
      await tx.paymentCollection.update({ where: { id: booking.paymentCollectionId }, data: { authorizedAmount: result ? booking.totalCents : cardCents } });
      await tx.paymentSession.update({ where: { id: session.id }, data: { paymentAuthorizedAt: new Date(), data: { ...session.data, state: 'captured' } } });
    }
    if (result && giftCents > 0) {
      const pay = await tx.payment.create({ data: { createdAt: new Date(paidAt.getTime() + 1), idempotencyKey: `tour-gift:${booking.id}`, amount: giftCents, currencyCode: booking.currencyCode, status: 'succeeded', paymentMethod: 'gift_card', orderId: booking.id, paymentCollectionId: booking.paymentCollectionId, processedAt: new Date(), isSplitPayment: cardCents > 0, data: { giftCardId } } });
      await debitCard(tx, { cardId: giftCardId!, amount: giftCents, currencyCode: booking.currencyCode, key: `gift-redeem:${booking.id}`, booking, paymentId: pay.id, actorId });
    }
    return result;
  }, { timeout: 20000 });
  if (failure) {
    if (cardCents > 0) await issueRefund(prisma, { bookingId: booking.id, amount: cardCents, reason: failure, key: `late-pay:${booking.id}`, actorId: null, cancel: true });
    throw new Error(failure);
  }
  if (confirmed?.status === 'confirmed') void emailBookingConfirmation(prisma, booking.id);
  return confirmed;
}
// One confirmation email per booking. The audit row is the claim: it is written under a lock before sending, so the webhook and the
// browser finishing the same payment cannot both send. A mail failure never undoes a paid booking.
export async function emailBookingConfirmation(prisma: any, bookingId: string) {
  try {
    const claimed = await prisma.$transaction(async (tx: any) => {
      await lockTransactionKey(tx, `booking-mail:${bookingId}`);
      if (await tx.auditEvent.findFirst({ where: { action: 'booking.confirmation_emailed', targetId: bookingId }, select: { id: true } })) return false;
      await audit(tx, null, 'booking.confirmation_emailed', 'Booking', bookingId, null, null);
      return true;
    });
    if (!claimed) return false;
    const b = await prisma.booking.findUnique({ where: { id: bookingId }, include: { lines: true, departure: { include: { tour: { include: { meetingPoint: true } } } } } });
    if (!b || b.status !== 'confirmed' || !b.guestEmail) return false;
    const store = (await prisma.storeSettings.findFirst({ select: { name: true } }))?.name || 'Tours';
    const zone = b.tourSnapshot?.timezone || 'America/New_York', code = b.currencyCode;
    const cash = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format((cents || 0) / 100);
    const start: Date = b.departure.startAt, end: Date = b.departure.endAt || new Date(start.getTime() + 2 * 3600000);
    const base = (process.env.SMTP_STORE_LINK || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
    const meeting = b.departure?.tour?.meetingPoint || b.tourSnapshot?.meetingPoint || null;
    return await sendBookingConfirmationEmail({
      to: b.guestEmail, storeName: store, guestName: String(b.guestName || '').split(' ')[0], bookingRef: b.bookingRef, tourName: b.tourSnapshot?.name || b.departure?.tour?.name,
      whenText: new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(start),
      startAt: start, endAt: end, seats: b.seats,
      lines: b.lines.map((l: any) => ({ name: l.name, qty: l.qty, amount: cash(l.totalCents) })),
      totals: [...(b.discountCents > 0 ? [{ label: 'Discount', value: '-' + cash(b.discountCents) }] : []), ...(b.taxCents > 0 ? [{ label: 'Tax', value: cash(b.taxCents) }] : []), { label: 'Total paid', value: cash(b.totalCents) }],
      meetingPoint: meeting ? { name: meeting.name, address: meeting.address, instructions: meeting.instructions, mapLink: meeting.mapLink } : null,
      whatToBring: b.departure?.tour?.whatToBring || '',
      viewUrl: `${base}/bookings/${b.bookingRef}?email=${encodeURIComponent(b.guestEmail)}`, manageUrl: `${base}/manage#${b.bookingRef}.${manageToken(b.id, b.manageTokenVersion)}`,
    });
  } catch (error) { console.error('Booking confirmation email failed', bookingId, error); return false; }
}
export async function completeBookingCheckout(_r: any, args: any, context: any) {
  const i = args.input;
  const booking = await context.prisma.booking.findUnique({ where: { bookingRef: String(i.bookingRef) }, include: { hold: true } });
  if (!booking?.hold) throw new Error('Booking not found');
  assertProof(i.token, booking.hold.cartTokenHash);
  const done = await finalizeBookingPayment(context.prisma, booking.id, context.session?.itemId || null, args.idempotencyKey);
  return { bookingRef: done.bookingRef, status: done.status, waivers: await waiverLinks(context.prisma, done.id) };
}

async function bookingView(prisma: any, booking: any) {
  const full = await prisma.booking.findUnique({ where: { id: booking.id }, include: { departure: { include: { tour: { include: { meetingPoint: true } } } }, lines: true, participants: { select: { id: true, fullName: true, waiverStatus: true, checkInStatus: true } } } });
  const meeting = full.departure?.tour?.meetingPoint;
  return {
    bookingRef: full.bookingRef, manageToken: manageToken(full.id, full.manageTokenVersion), status: full.status, totalCents: full.totalCents, refundedCents: full.refundedCents, currencyCode: full.currencyCode, seats: full.seats,
    tourName: full.tourSnapshot?.name || full.departure?.tour?.name, startAt: full.departure?.startAt, endAt: full.departure?.endAt, timezone: full.tourSnapshot?.timezone, whatToBring: full.departure?.tour?.whatToBring || '',
    meetingPoint: meeting ? { name: meeting.name, address: meeting.address, instructions: meeting.instructions, mapLink: meeting.mapLink } : full.tourSnapshot?.meetingPoint || null,
    lines: full.lines.map((l: any) => ({ name: l.name, qty: l.qty, unitPriceCents: l.unitPriceCents, kind: l.kind })),
    participants: full.participants.map((p: any) => ({ participantId: p.id, fullName: p.fullName, waiverStatus: p.waiverStatus, checkInStatus: p.checkInStatus })),
    refundIfCancelledCents: ['confirmed'].includes(full.status) ? refundPolicyAmount(full.totalCents - full.refundedCents, full.policySnapshot?.rules || [], (full.departure.startAt.getTime() - Date.now()) / 3600000) : 0,
    waivers: ['confirmed', 'checked_in'].includes(full.status) ? await waiverLinks(prisma, full.id) : [],
  };
}
export async function lookupBooking(_r: any, args: any, context: any) {
  const booking = await context.prisma.booking.findUnique({ where: { bookingRef: String(args.bookingRef || '').trim().toUpperCase() } });
  if (!booking || norm(booking.guestEmail) !== norm(args.email)) throw new Error('Booking not found');
  return bookingView(context.prisma, booking);
}

// Money path shared by cancel, refund, departure cancellation and party changes. A refund is split across the booking's captured payments
// (newest first, see allocateRefund), one Refund row per leg. Reserving happens under the departure lock, in the caller's transaction when
// the refund is part of a bigger change (reserveRefund), and the provider calls happen after it commits (settleRefund).
type RefundArgs = { bookingId: string; originDepartureId?: string; amount: number; reason: string; key: string; actorId: string | null; cancel?: boolean; approvalId?: string | null; requestedById?: string | null; approvalThresholdCents?: number; tenderOnly?: boolean };
// Money already returned or on its way back on this booking (failed legs gave nothing back). The approval threshold is checked against
// this plus the new refund, so splitting a large refund into small ones still needs a second manager.
export async function refundedSoFar(db: any, bookingId: string) {
  const r = await db.refund.aggregate({ where: { orderId: bookingId, status: { not: 'failed' } }, _sum: { amount: true } });
  const b = await db.booking.findUnique({ where: { id: bookingId }, select: { tourSnapshot: true } });
  return (r._sum.amount || 0) + (b?.tourSnapshot?.weatherCredit?.priorRefundCents ?? 0);
}
export async function issueRefund(prisma: any, a: RefundArgs) {
  const reservation = await prisma.$transaction(async (tx: any) => {
    const b = await tx.booking.findUnique({ where: { id: a.bookingId }, select: { departureId: true } });
    const lockedDepartureId = b?.departureId;
    if (!lockedDepartureId) throw new Error('Booking departure not found');
    await lockTransactionKey(tx, `departure:${lockedDepartureId}`);
    return reserveRefund(tx, a, lockedDepartureId);
  }, { timeout: 20000 });
  const result = await settleRefund(prisma, a, reservation);
  if (result.status !== 'succeeded') {
    const { status, amount, requested } = result;
    throw Object.assign(new Error(refundNotDone(result)), { refundOutcome: { status, amount, requested } });
  }
  return result;
}
// Original payments keep their provider and collection links. Include any new
// top-ups on this booking; the existing allocator still orders and caps every leg.
export async function refundTenders(tx: any, booking: any) {
  const inherited = booking.tourSnapshot?.weatherCredit?.paymentIds ?? [];
  return tx.payment.findMany({ where: {
    OR: [{ orderId: booking.id }, { id: { in: inherited } }],
    status: { in: ['succeeded', 'partially_refunded'] },
  } });
}
// Caller holds the booking's departure lock. A replay (same key) returns the legs already reserved and reserves nothing new.
export async function reserveRefund(tx: any, a: RefundArgs, lockedDepartureId: string) {
  const existing = await tx.refund.findMany({ where: { orderId: a.bookingId, ...legWhere(a.key) }, orderBy: { createdAt: 'asc' } });
  if (existing.length) return { legs: existing, replay: true };
  const live = await tx.booking.findUnique({ where: { id: a.bookingId } });
  // A move can commit between the probe and the lock. Only existing receipts may replay across a move.
  // A bulk cancellation may already be stale when issueRefund first probes the booking.
  if (!lockedDepartureId || !live || live.departureId !== lockedDepartureId ||
      (a.originDepartureId !== undefined && a.originDepartureId !== lockedDepartureId)) {
    throw new Error('Booking departure changed; reload before refunding');
  }
  // A stale request may have passed the staff/guest checks before the rebook committed.
  if (live.creditUsedAt && !a.tenderOnly) throw new Error('Credit already used; refund the replacement booking');
  if (live.rebookCreditHash) throw new Error('Rebooking credit already issued; reconcile before refunding');
  if (await tx.refund.findFirst({ where: { orderId: live.id, status: { in: ['processing', 'unknown'] } } })) {
    throw new Error('An earlier refund is unconfirmed. Reconcile it before starting another refund.');
  }
  const payments = await refundTenders(tx, live);
  if (!Number.isSafeInteger(a.amount) || a.amount < 0) throw new Error('Refund exceeds captured amount');
  if (!payments.length) { if (a.amount === 0 || live.channelId) return { legs: [], replay: false }; throw new Error('No captured payment to refund'); }
  if (a.amount === 0) return { legs: [], replay: false };
  if (!a.tenderOnly && a.amount > live.totalCents - live.refundedCents) throw new Error('Refund exceeds booking balance');
  const plan = allocateRefund(payments, a.amount);
  // The approval is consumed only after the lock, the replay check and amount validation, in this same transaction,
  // so a failed or replayed request never burns it.
  let approvedById: string | null = null;
  if (a.approvalThresholdCents !== undefined && a.amount > 0 && await refundedSoFar(tx, live.id) + a.amount > a.approvalThresholdCents) {
    const approval = await consumeManagerApproval(tx, { actionType: 'refund_booking', targetId: live.id, reason: a.reason, amount: a.amount, approvalId: a.approvalId, actorId: a.actorId, entityType: 'Booking', entityId: live.id });
    approvedById = approval.approvedById;
  }
  const legs: any[] = [];
  for (const [i, leg] of plan.entries()) {
    const payment = payments.find((x: any) => x.id === leg.paymentId);
    legs.push(await tx.refund.create({ data: { idempotencyKey: legKey(a.key, i), amount: leg.amount, currencyCode: payment.currencyCode, status: 'processing', reason: a.reason || 'Refund', paymentId: payment.id, orderId: live.id, requestedById: a.requestedById || a.actorId, approvedById } }));
  }
  await audit(tx, a.actorId, 'refund.reserved', 'Refund', legs[0].id, null, { amount: a.amount, cancel: !!a.cancel, tenderOnly: !!a.tenderOnly, legs: legs.map((l: any) => ({ id: l.id, paymentId: l.paymentId, amount: l.amount })) }, a.reason, a.key);
  return { legs, replay: false };
}
// Report only confirmed money. A failed or unknown sibling never erases a success.
function refundSummary(rows: any[]) {
  const requested = rows.reduce((n, row) => n + row.amount, 0);
  const amount = rows.reduce((n, row) => n + (row.status === 'succeeded' ? row.amount : 0), 0);
  const status = rows.every(row => row.status === 'succeeded') ? 'succeeded'
    : rows.some(row => !['succeeded', 'failed'].includes(row.status)) ? 'unknown' : 'failed';
  return { ...rows[0], amount, requested, status, legs: rows.length };
}
export function refundNotDone(result: { status: string; amount: number; requested: number; currencyCode?: string }) {
  const progress = result.amount > 0
    ? 'Partial refund: ' + (result.amount / 100).toFixed(2) + ' of ' + (result.requested / 100).toFixed(2) + ' ' + result.currencyCode + ' confirmed. '
    : 'No refund amount confirmed for this request. ';
  return progress + (result.status === 'failed' ? 'A refund leg failed. ' : 'A refund leg is unconfirmed. ')
    + 'Check the booking and reconcile the outstanding amount. Do not resubmit.';
}

// Only the owner of a fresh reservation submits it. Replays are read-only, including
// interrupted/unknown operations: reconciliation must establish the provider outcome.
export async function settleRefund(prisma: any, a: RefundArgs, reservation: { legs: any[]; replay: boolean }) {
  const legs = reservation.legs;
  if (reservation.replay) return refundSummary(legs);
  const outcomes = new Map<string, any>();
  for (const leg of legs) {
    if (leg.status !== 'processing') continue;
    const payment = await prisma.payment.findUnique({ where: { id: leg.paymentId }, include: { paymentProvider: true } });
    if (payment.paymentMethod === 'gift_card' && payment.data?.giftCardId) { outcomes.set(leg.id, { status: 'succeeded', id: `giftcard:${leg.id}`, giftCardId: payment.data?.giftCardId }); continue; }
    if (payment.paymentMethod === 'cash') { outcomes.set(leg.id, { status: 'succeeded', id: `manual:${leg.id}` }); continue; }
    if (payment.paymentMethod === 'gift_card' || !payment.providerPaymentId) {
      outcomes.set(leg.id, { status: 'unknown' }); continue;
    }
    try {
      const prov = payment.paymentProvider || await provider(prisma);
      const result = await refundPayment({ provider: prov, paymentId: payment.providerPaymentId, amount: leg.amount, currency: leg.currencyCode, idempotencyKey: leg.idempotencyKey });
      outcomes.set(leg.id, { status: result.status === 'succeeded' ? 'succeeded' : result.status === 'failed' ? 'failed' : 'unknown', id: result.id || result.refundId });
    } catch { outcomes.set(leg.id, { status: 'unknown', id: '' }); }
  }
  return recordRefundOutcomes(prisma, a, legs, outcomes);
}

// Internal accounting boundary only. No provider calls here. Count the delta of
// successful transitions under the same lock as the refund/payment/gift writes.
async function recordRefundOutcomes(prisma: any, a: RefundArgs, legs: any[], outcomes: Map<string, any>) {
  return prisma.$transaction(async (tx: any) => {
    const probe = await tx.booking.findUnique({ where: { id: a.bookingId }, select: { departureId: true } });
    await lockTransactionKey(tx, `departure:${probe.departureId}`);
    const b = await tx.booking.findUnique({ where: { id: a.bookingId } });
    if (!b || b.departureId !== probe.departureId ||
        (a.originDepartureId !== undefined && a.originDepartureId !== b.departureId)) {
      throw new Error('Booking moved during refund; reconcile before continuing');
    }
    const rows: any[] = [];
    let delta = 0;
    for (const leg of legs) {
      const current = await tx.refund.findUnique({ where: { id: leg.id } });
      if (!current || current.orderId !== b.id || current.paymentId !== leg.paymentId || current.amount !== leg.amount ||
          current.currencyCode !== b.currencyCode || current.idempotencyKey !== leg.idempotencyKey) throw new Error('Refund evidence changed');
      const outcome = outcomes.get(leg.id);
      if (current.status === 'succeeded' || current.status === 'failed' || !outcome) { rows.push(current); continue; }
      if (!['processing', 'unknown'].includes(current.status) || !['succeeded', 'failed', 'unknown'].includes(outcome.status)) throw new Error('Unexpected refund status');
      if (current.providerRefundId && outcome.id && current.providerRefundId !== outcome.id) throw new Error('Refund reference changed');
      rows.push(await tx.refund.update({ where: { id: leg.id }, data: { status: outcome.status, providerRefundId: outcome.id || current.providerRefundId || '', processedAt: outcome.status === 'succeeded' ? new Date() : null } }));
      if (outcome.status !== 'succeeded') continue;
      delta += current.amount;
      if (outcome.giftCardId) await returnToCard(tx, { cardId: outcome.giftCardId, amount: leg.amount, key: `gift-return:${leg.id}`, booking: b, paymentId: leg.paymentId, reason: a.reason, actorId: a.actorId });
      const p = await tx.payment.findUnique({ where: { id: leg.paymentId } });
      const refunded = (p.refundedAmount || 0) + leg.amount;
      await tx.payment.update({ where: { id: p.id }, data: { refundedAmount: refunded, status: refunded >= p.amount ? 'refunded' : 'partially_refunded' } });
      if (p.paymentCollectionId) await tx.paymentCollection.update({ where: { id: p.paymentCollectionId }, data: { refundedAmount: { increment: leg.amount } } });
    }
    const result = refundSummary(rows);
    const settled = result.status === 'succeeded';
    const evidence = { amount: result.amount, requested: result.requested, delta, cancel: !!a.cancel, tenderOnly: !!a.tenderOnly,
      legs: rows.map(row => ({ id: row.id, paymentId: row.paymentId, amount: row.amount, status: row.status })) };
    if (!settled) await audit(tx, a.actorId, 'refund.unresolved', 'Refund', rows[0].id, null, evidence, 'Reconcile outstanding refund legs', a.key);
    else if (delta && !a.tenderOnly) await audit(tx, a.actorId, 'refund.succeeded', 'Refund', rows[0].id, null, evidence, a.reason, a.key);
    // Party changes already reduced the booking price in their own command.
    if (a.tenderOnly) {
      if (settled && delta) await audit(tx, a.actorId, 'refund.settled', 'Booking', b.id, null, evidence, a.reason, a.key);
    } else if (!legs.length || delta) {
      // A reseller that collected the money holds no payment here: the refund is the reseller's to return, so the amount is credited
      // to the booking (refundedCents) and leaves the reseller statement, instead of the reseller being billed for a cancelled booking.
      const channelCredit = !legs.length && b.channelId ? Math.min(Math.max(a.amount, 0), b.totalCents - (b.refundedCents || 0)) : 0;
      const refunded = (b.refundedCents || 0) + delta + channelCredit;
      const data: any = { refundedCents: refunded };
      if (settled && a.cancel) { data.status = refunded >= b.totalCents && b.totalCents > 0 ? 'refunded' : 'cancelled'; data.seats = 0; if (b.totalCents === 0) data.status = 'cancelled'; }
      // A partial refund is money only (refundedCents): the booking keeps its operational status, so its seats stay counted and the guest can still check in or cancel.
      else if (settled && refunded > 0 && refunded >= b.totalCents) data.status = 'refunded';
      if (data.status && data.status !== b.status) assertMove('booking', b.status, data.status);
      await tx.booking.update({ where: { id: b.id }, data });
      // The guest is out (cancelled or fully refunded): the promo use is given back, and the seats go back on sale and to the waitlist.
      if (data.status === 'cancelled' || data.status === 'refunded') {
        const used = await tx.promoRedemption.findMany({ where: { bookingId: b.id, status: 'committed' }, select: { id: true, promoCodeId: true } });
        for (const r of used) { await tx.promoRedemption.update({ where: { id: r.id }, data: { status: 'released' } }); await tx.promoCode.updateMany({ where: { id: r.promoCodeId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } }); }
        await refreshDepartureStatus(tx, b.departureId); await promoteWaitlist(tx, b.departureId, a.actorId);
      }
      await audit(tx, a.actorId, settled && a.cancel ? 'booking.cancelled' : 'booking.refunded', 'Booking', b.id, { status: b.status, refundedCents: b.refundedCents }, data, a.reason, a.key);
    }
    return result;
  }, { timeout: 20000 });
}
export async function cancelMyBooking(_r: any, args: any, context: any) {
  const booking = await context.prisma.booking.findUnique({ where: { bookingRef: String(args.bookingRef || '').trim().toUpperCase() }, include: { departure: true } });
  if (!booking || norm(booking.guestEmail) !== norm(args.email)) throw userFacingError(new Error('Booking not found'));
  if (booking.status === 'pending_payment') {
    // An unpaid checkout the guest walked away from: nothing was charged, so cancel it and free its seats and promo.
    await context.prisma.$transaction(async (tx: any) => {
      await lockTransactionKey(tx, `departure:${booking.departureId}`);
      const gone = await tx.booking.updateMany({ where: { id: booking.id, status: 'pending_payment' }, data: { status: 'cancelled' } });
      if (!gone.count) return;
      await audit(tx, null, 'booking.cancelled', 'Booking', booking.id, { status: 'pending_payment' }, { status: 'cancelled' }, 'Guest cancelled an unpaid checkout', `cancel-unpaid:${booking.id}`);
      if (!booking.holdId) return;
      await tx.inventoryHold.updateMany({ where: { id: booking.holdId, status: 'active' }, data: { status: 'released' } });
      await releaseHoldPromos(tx, [booking.holdId]);
    }, { timeout: 20000 });
    return bookingView(context.prisma, await context.prisma.booking.findUnique({ where: { id: booking.id } }));
  }
  if (booking.status !== 'confirmed') throw userFacingError(new Error('Only confirmed bookings can be cancelled'));
  if (booking.departure.startAt <= new Date()) throw userFacingError(new Error('Departure has started'));
  if (booking.departure.startAt.getTime() - (booking.departure.bookingCutoffMinutes ?? 0) * 60000 <= Date.now()) throw userFacingError(new Error('Online cancellation closed before the start. Contact the operator.'));
  const refundable = booking.totalCents - booking.refundedCents;
  const amount = refundPolicyAmount(refundable, booking.policySnapshot?.rules || [], (booking.departure.startAt.getTime() - Date.now()) / 3600000);
  // A repeated cancellation reads the recorded outcome without resubmitting it.
  try { await issueRefund(context.prisma, { bookingId: booking.id, amount, reason: 'Guest cancellation per policy', key: `cancel:${booking.id}`, actorId: null, cancel: true }); }
  catch (error) { throw userFacingError(error); }
  return bookingView(context.prisma, booking);
}
// Whether a booking reference exists at all (no guest details), so an unknown /bookings/<ref> can be a real 404.
export async function bookingRefExists(_r: any, args: any, context: any) {
  return !!await context.prisma.booking.findUnique({ where: { bookingRef: String(args.bookingRef || '').trim().toUpperCase() }, select: { id: true } });
}
export async function requestRefundApproval(root: any, args: any, context: any) { await authorize(context, 'canIssueRefunds'); const booking = await context.prisma.booking.findUnique({ where: { id: args.bookingId } }); if (!booking || !LIVE.includes(booking.status)) throw userFacingError(new Error('Booking cannot be refunded')); if (!Number.isSafeInteger(args.amount) || args.amount < 1 || args.amount > booking.totalCents - booking.refundedCents) throw userFacingError(new Error('Amount must be between 1 cent and the unrefunded balance')); const reason = String(args.reason || '').trim(); const open = await context.prisma.managerApproval.findFirst({ where: { actionType: 'refund_booking', targetId: booking.id, amount: args.amount, reason, requestedById: context.session.itemId, status: { in: ['pending', 'approved'] }, expiresAt: { gt: new Date() } } }); if (open) return open; try { return await requestManagerApproval(root, { actionType: 'refund_booking', targetId: args.bookingId, reason: args.reason, amount: args.amount }, context); } catch (e) { throw userFacingError(e); } }
export async function approveRefund(root: any, args: any, context: any) { await authorize(context, 'canIssueRefunds'); try { return await approveManagerApproval(root, { approvalId: args.approvalId }, context); } catch (e) { throw userFacingError(e); } }
export async function refundBooking(_r: any, args: any, context: any) {
  try { return await refundBookingInner(_r, args, context); } catch (e) { throw userFacingError(e); }
}
async function refundBookingInner(_r: any, args: any, context: any) {
  const user = await authorize(context, 'canIssueRefunds'); const i = args.input;
  const booking = await context.prisma.booking.findUnique({ where: { id: i.bookingId } });
  if (!booking || !LIVE.includes(booking.status)) throw new Error('Booking cannot be refunded');
  const settings = await context.prisma.storeSettings.findFirst();
  if (!i.reason?.trim()) throw new Error('Reason required');
  // Show the existing outcome without dispatching any unresolved leg again.
  const unsettled = await context.prisma.refund.findFirst({ where: { orderId: booking.id, status: { in: ['processing', 'unknown'] }, idempotencyKey: { startsWith: 'refund:' } }, orderBy: { createdAt: 'asc' }, select: { idempotencyKey: true } });
  if (unsettled) {
    const key = unsettled.idempotencyKey.replace(/~\d+$/, '');
    const legs = await context.prisma.refund.findMany({ where: { orderId: booking.id, ...legWhere(key) }, orderBy: { createdAt: 'asc' } });
    if (!legs.length) throw new Error('Refund evidence missing; reconcile before continuing');
    throw new Error(refundNotDone(refundSummary(legs)));
  }
  const priorLegs = await context.prisma.refund.findMany({ where: { orderId: booking.id, ...legWhere(`refund:${args.idempotencyKey}`) }, select: { amount: true } });
  const refusal = refundRequestRefusal(i.amountCents, !!i.cancelBooking, priorLegs);
  if (refusal) throw new Error(refusal);
  // Above the threshold the refund needs a second manager's approval. The requester does not paste an id: the newest approved,
  // unexpired request for this exact booking, amount and reason that THEY filed is used (consumeManagerApproval re-checks it all).
  let approvalId = i.approvalId;
  const replayed = !approvalId && await context.prisma.refund.findUnique({ where: { idempotencyKey: `refund:${args.idempotencyKey}` }, select: { id: true } }); // a retry of a committed refund: its approval is already consumed
  if (!approvalId && !replayed && i.amountCents > 0 && await refundedSoFar(context.prisma, booking.id) + i.amountCents > (settings?.refundApprovalThresholdCents ?? 10000)) {
    const match = await context.prisma.managerApproval.findFirst({ where: { actionType: 'refund_booking', targetId: booking.id, amount: i.amountCents, reason: String(i.reason).trim(), requestedById: user.id, status: 'approved', expiresAt: { gt: new Date() } }, orderBy: { approvedAt: 'desc' }, select: { id: true } });
    approvalId = match?.id;
    if (!approvalId) {
      // Say so when this exact request was approved but the window to use it has passed, instead of silently asking again.
      const lapsed = await context.prisma.managerApproval.findFirst({ where: { actionType: 'refund_booking', targetId: booking.id, amount: i.amountCents, reason: String(i.reason).trim(), requestedById: user.id, status: 'approved', expiresAt: { lte: new Date() } }, select: { id: true } });
      if (lapsed) throw new Error('This refund takes the booking over the approval threshold, and its earlier approval expired. Request approval again: another manager must approve this exact amount and reason.');
      throw new Error('This refund takes the booking over the approval threshold. Request approval first: another manager must approve this exact amount and reason.');
    }
  }
  const result: any = await issueRefund(context.prisma, { bookingId: booking.id, amount: i.amountCents, reason: i.reason, key: `refund:${args.idempotencyKey}`, actorId: user.id, cancel: !!i.cancelBooking, approvalId, approvalThresholdCents: settings?.refundApprovalThresholdCents ?? 10000 });
  const refund = await context.prisma.refund.findUnique({ where: { idempotencyKey: `refund:${args.idempotencyKey}` } });
  return { bookingRef: booking.bookingRef, refundId: refund?.id || null, refundedCents: result.amount };
}

export async function cancelDeparture(_r: any, args: any, context: any) {
  const user = await authorize(context, 'canManageDepartures');
  return cancelDepartureCore(context.prisma, user.id, args.input, args.idempotencyKey);
}
export async function cancelDepartureCore(prisma: any, actorId: string, i: any, requestKey: string) {
  if (!['weather', 'operator', 'min_not_met'].includes(i.reason)) throw new Error('Reason must be weather, operator or min_not_met');
  const status = i.reason === 'weather' ? 'weather_cancelled' : 'cancelled';
  const ids = await prisma.$transaction(async (tx: any) => {
    await lockTransactionKey(tx, `departure:${i.departureId}`);
    const d = await tx.departure.findUnique({ where: { id: i.departureId } });
    if (!d) throw new Error('Departure not found');
    if (['completed', 'in_progress'].includes(d.status)) throw new Error('Departure already ran');
    if (d.status !== status) {
      assertMove('departure', d.status, status);
      await tx.departure.update({ where: { id: d.id }, data: { status } });
      await tx.operationalTask.updateMany({ where: { taskKey: `min:${d.id}`, status: 'open' }, data: { status: 'resolved' } });
      await tx.inventoryHold.updateMany({ where: { departureId: d.id, status: 'active' }, data: { status: 'released' } });
      const holds = await tx.inventoryHold.findMany({ where: { departureId: d.id, status: 'released' }, select: { id: true } });
      await tx.promoRedemption.updateMany({ where: { holdId: { in: holds.map((h: any) => h.id) }, status: 'reserved' }, data: { status: 'released' } });
      await tx.booking.updateMany({ where: { departureId: d.id, status: 'pending_payment' }, data: { status: 'cancelled' } });
      await tx.guideAssignment.updateMany({ where: { departureId: d.id, status: { in: ['offered', 'accepted'] } }, data: { status: 'cancelled' } });
      await closeWaitlist(tx, d.id, 'Departure cancelled');
      await audit(tx, actorId, 'departure.cancelled', 'Departure', d.id, { status: d.status }, { status }, i.reason, requestKey);
    }
    return (await tx.booking.findMany({ where: { departureId: d.id, status: { in: ['confirmed', 'checked_in', 'partially_refunded'] } }, select: { id: true } })).map((b: any) => b.id);
  }, { timeout: 20000 });
  const credits: { bookingRef: string; token: string }[] = [];
  // Departure cancellation has committed. Isolate each booking; never retry a refund here.
  const results: {
    bookingId: string; bookingRef: string; currencyCode: string | null;
    status: 'cancelled' | 'credit' | 'failed' | 'unknown' | 'unverified';
    confirmedCents: number | null; requestedCents: number | null;
  }[] = [];
  for (const id of ids) {
    let bookingRef = id, currencyCode: string | null = null;
    const key = `depcancel:${i.departureId}:${id}`;
    try {
      const b = await prisma.booking.findUnique({ where: { id } });
      if (!b || b.departureId !== i.departureId || !['confirmed', 'checked_in', 'partially_refunded'].includes(b.status)) throw new Error('Booking changed');
      bookingRef = b.bookingRef;
      currencyCode = b.currencyCode;
      if (i.offerCredit && b.channelId == null) {
        const credit = await prisma.$transaction(async (tx: any) => {
          await lockTransactionKey(tx, `departure:${i.departureId}`);
          const live = await tx.booking.findUnique({ where: { id } });
          if (!live || live.departureId !== i.departureId || live.channelId != null || live.creditUsedAt || live.rebookCreditHash ||
              !['confirmed', 'checked_in', 'partially_refunded'].includes(live.status)) throw new Error('Booking changed');
          // Preserve the exact cancellation group's read-only replay, including terminal failures.
          if (await tx.refund.findFirst({ where: { orderId: id, ...legWhere(key) } })) return null;
          // Any other workflow may still return money. Never fall through to a fresh refund here.
          if (await tx.refund.findFirst({ where: { orderId: id, status: { in: ['processing', 'unknown'] } } })) {
            return { blocked: true as const };
          }
          const token = derivedToken('rebook', live.id);
          await tx.booking.update({ where: { id }, data: { status: 'cancelled', seats: 0, rebookCreditHash: hashToken(token) } });
          await audit(tx, actorId, 'booking.credit_offered', 'Booking', id, null, { creditCents: live.totalCents - live.refundedCents }, i.reason);
          return { blocked: false as const, token };
        });
        if (credit?.blocked) {
          results.push({ bookingId: id, bookingRef, currencyCode, status: 'unknown', confirmedCents: null, requestedCents: null });
          continue;
        }
        if (credit) {
          credits.push({ bookingRef, token: credit.token });
          results.push({ bookingId: id, bookingRef, currencyCode, status: 'credit', confirmedCents: 0, requestedCents: 0 });
          continue;
        }
      }
      const result = await issueRefund(prisma, { bookingId: id, originDepartureId: i.departureId, amount: b.totalCents - b.refundedCents, reason: `Departure ${i.reason} cancellation`, key, actorId, cancel: true });
      // A reseller adjustment or zero-balance cancellation has no confirmed payment legs.
      results.push({ bookingId: id, bookingRef, currencyCode, status: 'cancelled', confirmedCents: result.amount, requestedCents: result.requested });
    } catch (error) {
      const group = error instanceof Error && 'refundOutcome' in error
        ? error.refundOutcome as { status: 'failed' | 'unknown'; amount: number; requested: number } : null;
      // A read/reservation/commit error is not evidence that no money moved.
      results.push({ bookingId: id, bookingRef, currencyCode, status: group?.status ?? 'unverified',
        confirmedCents: group?.amount ?? null, requestedCents: group?.requested ?? null });
    }
  }
  const unresolved = results.filter(row => row.status !== 'cancelled' && row.status !== 'credit');
  const confirmedByCurrency: Record<string, number> = {};
  for (const row of results) {
    if (row.currencyCode && row.confirmedCents != null && row.confirmedCents > 0) {
      confirmedByCurrency[row.currencyCode] = (confirmedByCurrency[row.currencyCode] ?? 0) + row.confirmedCents;
    }
  }
  return { cancelledBookings: results.length - unresolved.length, credits, results, unresolved, confirmedByCurrency };
}
export async function rebookWithCredit(_r: any, args: any, context: any) {
  const i = args.input;
  const old = await context.prisma.booking.findFirst({ where: { rebookCreditHash: hashToken(String(i.token || '')) }, include: { lines: true, participants: true } });
  if (!old || old.creditUsedAt) throw new Error('Credit not valid');
  const target = await context.prisma.departure.findUnique({ where: { id: i.departureId }, include: { tour: true } });
  if (!target || target.tourId !== (await context.prisma.departure.findUnique({ where: { id: old.departureId } })).tourId) throw new Error('Choose a departure of the same tour');
  return command(context, args.idempotencyKey, 'rebookWithCredit', { departureId: i.departureId, bookingId: old.id }, [`departure:${i.departureId}`], async tx => {
    const live = await tx.booking.updateMany({ where: { id: old.id, creditUsedAt: null }, data: { creditUsedAt: new Date() } });
    if (live.count !== 1) throw new Error('Credit already used');
    const tickets = old.lines.filter((l: any) => l.kind === 'ticket').map((l: any) => ({ id: l.catalogId, qty: l.qty }));
    const hold = await placeHold(tx, { departureId: target.id, tickets, addOns: [], token: derivedToken('rebook-hold', old.id) }, null, `rebook:${old.id}`);
    const quote = { ...hold.quote, departureId: target.id };
    const credit = old.totalCents - old.refundedCents;
    if (quote.totalCents > credit) throw new Error('Credit does not cover this departure');
    const row = await tx.inventoryHold.findUnique({ where: { id: hold.holdId } });
    const participants = old.participants.map((p: any) => ({ fullName: p.fullName, age: p.age, email: p.email, dietary: p.dietary, medicalNotes: p.medicalNotes, snapshot: p.ticketTypeSnapshot }));
    const booking = await newBooking(tx, { quote: { ...quote, totalCents: 0, subtotalCents: quote.subtotalCents, discountCents: quote.subtotalCents + quote.addOnsCents + quote.taxCents }, lead: { name: old.guestName, email: old.guestEmail, phone: old.guestPhone }, participants, source: 'online', holdId: row.id, status: 'pending_payment' });
    const confirmed = await confirmBooking(tx, booking.id, null, `rebook:${old.id}`);
    await audit(tx, null, 'booking.rebooked_with_credit', 'Booking', old.id, null, { newBookingId: booking.id, creditCents: credit });
    return { bookingRef: confirmed.bookingRef };
  });
}

export async function createChannelBooking(_r: any, args: any, context: any) {
  const user = await authorize(context, 'canManageBookings'); const i = args.input;
  if (!['phone', 'walk_up', 'reseller'].includes(i.source)) throw new Error('Invalid booking source');
  if (i.paymentMethod !== 'cash') throw new Error('Only recorded cash payments are supported; use online checkout for cards');
  if (!String(i.lead?.name || '').trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.lead?.email || '')) throw new Error('Lead name and valid email required');
  return fastOperatorBooking(context, args, user);
}
// Recovery lookup for a booking form whose request timed out or errored: did THIS idempotency key commit?
export async function operatorBookingByKey(_r: any, args: any, context: any) {
  await authorize(context, 'canManageBookings');
  const key = String(args.idempotencyKey || ''); if (!key || key.length > 200) throw new Error('Idempotency key required');
  const row = await context.prisma.idempotencyKey.findUnique({ where: { idempotencyKey: `createChannelBooking:${key}` } });
  if (!row || row.recoveryPoint !== 'completed' || !row.responseBody?.bookingRef) return { found: false };
  const booking = await context.prisma.booking.findUnique({ where: { bookingRef: row.responseBody.bookingRef }, select: { bookingRef: true, guestName: true, status: true, totalCents: true, seats: true } });
  return booking ? { found: true, ...booking } : { found: false };
}

export async function signWaiver(_r: any, args: any, context: any) {
  const i = args.input;
  const participant = await context.prisma.participant.findFirst({ where: { waiverTokenHash: hashToken(String(i.token || '')) }, include: { booking: true } });
  if (!participant) throw new Error('Waiver link not valid');
  const templateId = participant.booking.tourSnapshot?.waiverTemplateId;
  const template = templateId && await context.prisma.waiverTemplate.findUnique({ where: { id: templateId } });
  if (!template || template.status !== 'published') throw new Error('Waiver unavailable');
  if (!String(i.signerName || '').trim()) throw new Error('Signer name required');
  if (i.isGuardian && !String(i.minorName || '').trim()) throw new Error('Minor name required');
  const bodyHash = createHash('sha256').update(JSON.stringify(template.body)).digest('hex');
  const ip = String(context.req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return command(context, args.idempotencyKey, 'signWaiver', { participantId: participant.id, name: i.signerName }, [`participant:${participant.id}`], async tx => {
    if (participant.waiverStatus === 'signed') return { signed: true };
    await tx.waiverSignature.create({ data: { participantId: participant.id, templateId: template.id, templateVersion: template.version, signerName: i.signerName.trim(), isGuardian: !!i.isGuardian, minorName: i.minorName || '', signedAt: new Date(), ip, userAgent: String(context.req?.headers?.['user-agent'] || '').slice(0, 300), bodyHash } });
    await tx.participant.update({ where: { id: participant.id }, data: { waiverStatus: 'signed' } });
    return { signed: true };
  });
}

// Abandoned checkouts lapse without anyone pressing a button: the server runs this every few minutes (see context.ts). Each
// departure is handled in its own short transaction under the departure lock, the same way a new hold or the daily check does it.
export async function lapseStaleHolds(prisma: any) {
  const stale = await prisma.inventoryHold.findMany({ where: { status: 'active', expiresAt: { lte: new Date() } }, select: { departureId: true }, distinct: ['departureId'], take: 200 });
  let lapsed = 0;
  for (const departureId of stale.map((h: any) => h.departureId).sort()) {
    lapsed += await prisma.$transaction(async (tx: any) => {
      await lockTransactionKey(tx, `departure:${departureId}`);
      const n = await expireStaleHolds(tx, departureId);
      if (n) { await promoteWaitlist(tx, departureId, null); await audit(tx, null, 'holds.lapsed', 'Departure', departureId, null, { lapsedHolds: n }); }
      return n;
    }, { timeout: 20000 });
  }
  return lapsed;
}

// T-24h sweep and cutoff closing. Creates an operator task; it never cancels.
export async function sweepDepartures(_r: any, args: any, context: any) {
  const user = await authorize(context, 'canManageDepartures');
  return command(context, args.idempotencyKey, 'sweepDepartures', {}, ['departure-sweep'], async tx => {
    // Holds lapse by themselves: without this a quiet departure keeps its abandoned checkouts as pending_payment forever.
    let lapsed = 0;
    const stale = await tx.inventoryHold.findMany({ where: { status: 'active', expiresAt: { lte: new Date() } }, select: { departureId: true }, distinct: ['departureId'], take: 500 });
    for (const id of stale.map((h: any) => h.departureId).sort()) { await lockTransactionKey(tx, `departure:${id}`); lapsed += await expireStaleHolds(tx, id); }
    const rows = await tx.departure.findMany({ where: { status: { in: ['on_sale', 'min_not_met', 'confirmed', 'full'] }, startAt: { gt: new Date(), lt: new Date(Date.now() + 86400000 + 3600000) } }, include: { tour: true }, take: 500 });
    let tasks = 0, closed = 0;
    for (const d of rows) {
      await lockTransactionKey(tx, `departure:${d.id}`);
      const o = await departureOccupancy(tx, d.id);
      const decision = minimumDecision(o.booked, d.tour.minParticipants, d.startAt);
      if (decision.needsDecision) {
        await tx.departure.update({ where: { id: d.id }, data: { status: 'min_not_met' } });
        const key = `min:${d.id}`;
        const had = await tx.operationalTask.findUnique({ where: { taskKey: key } });
        if (had?.status === 'resolved') { await tx.operationalTask.updateMany({ where: { id: had.id, status: 'resolved' }, data: { status: 'open' } }); tasks++; }
        if (!had) { await tx.operationalTask.create({ data: { name: 'Run or cancel: minimum not met', departureId: d.id, taskKey: key, status: 'open' } }); tasks++; }
      }
      if (d.startAt.getTime() - d.bookingCutoffMinutes * 60000 <= Date.now()) { await tx.departure.update({ where: { id: d.id }, data: { status: 'closed' } }); closed++; }
    }
    // Seats freed by lapsed holds or offers go to the waitlist.
    let waitlistOffers = 0;
    const waitingOn = await tx.waitlistEntry.findMany({ where: { status: { in: ['waiting', 'offered'] }, departure: { startAt: { gt: new Date() } } }, select: { departureId: true }, distinct: ['departureId'], take: 200 });
    for (const { departureId } of waitingOn) { await lockTransactionKey(tx, `departure:${departureId}`); waitlistOffers += (await promoteWaitlist(tx, departureId, user.id)).offered; }
    await audit(tx, user.id, 'departures.swept', 'Departure', 'sweep', null, { tasks, closed, waitlistOffers, lapsedHolds: lapsed });
    return { tasks, closed, waitlistOffers, lapsedHolds: lapsed };
  });
}

// Public: the held quote for the guest who holds the proof, for the checkout page.
export async function checkoutHold(_r: any, args: any, context: any) {
  const hold = await context.prisma.inventoryHold.findUnique({ where: { id: args.holdId }, include: { booking: true } });
  if (!hold) throw new Error('Booking not found');
  assertProof(String(args.token || ''), hold.cartTokenHash);
  return { id: hold.id, status: hold.status, expiresAt: hold.expiresAt, quote: hold.quote, bookingRef: hold.booking?.bookingRef || null };
}
