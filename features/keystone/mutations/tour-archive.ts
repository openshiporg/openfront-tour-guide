import { authorize, audit, userFacingError } from '../lib/tour-command';

/** Archive or restore a booking. Owner and manager roles only (store settings). Archived bookings leave the staff booking
 *  lists; the booking, its payments, refunds, seats and audit trail are never changed. Audited with before/after. */
export async function archiveBooking(_r: any, args: any, context: any) {
  try {
    const user = await authorize(context, 'canManageSettings');
    const reason = String(args.reason || '').trim();
    if (!reason) throw new Error('A reason is required');
    const archived = args.archived === true;
    return await context.prisma.$transaction(async (tx: any) => {
      const cur = await tx.booking.findUnique({ where: { id: String(args.bookingId || '') }, select: { id: true, bookingRef: true, archived: true } });
      if (!cur) throw new Error('Booking not found');
      if (cur.archived !== archived) {
        await tx.booking.update({ where: { id: cur.id }, data: { archived } });
        await audit(tx, user.id, archived ? 'booking.archive' : 'booking.restore', 'Booking', cur.id, { archived: cur.archived }, { archived }, reason);
      }
      return { id: cur.id, bookingRef: cur.bookingRef, archived };
    });
  } catch (error) {
    throw userFacingError(error);
  }
}
