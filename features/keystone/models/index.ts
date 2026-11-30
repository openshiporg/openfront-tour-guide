import { User } from './User';
import { Role } from './Role';
import { OAuthApp } from './OAuthApp';
import { OAuthToken } from './OAuthToken';
import { Tour } from './Tour';
import { TicketType, AddOn, MeetingPoint, CancellationPolicy, PricingRule, Schedule } from './catalog';
import { Departure } from './Departure';
import { Guide, GuideCertification, GuideAvailability, GuideAssignment, Resource, ResourceAssignment, GuidePayout } from './staffing';
import { Booking, BookingLine, InventoryHold, PartyChange } from './Booking';
import { Participant, WaiverTemplate, WaiverSignature } from './waivers';
import { Channel, ChannelStatement, OperationalTask, NotificationPreference, WaitlistEntry, StoreSettings, AuditEvent, PromoCode, PromoRedemption } from './operations';
import { PaymentProvider } from './PaymentProvider';
import { PaymentCollection } from './PaymentCollection';
import { PaymentSession } from './PaymentSession';
import { Payment } from './Payment';
import { Refund } from './Refund';
import { PaymentWebhookEvent } from './PaymentWebhookEvent';
import { ManagerApproval } from './ManagerApproval';
import { IdempotencyKey } from './IdempotencyKey';
import { GiftCard, GiftCardEntry } from './giftCards';
const rawModels = {
  User, Role, OAuthApp, OAuthToken, Tour, TicketType, AddOn, MeetingPoint, CancellationPolicy, PricingRule, Schedule,
  Departure, Guide, GuideCertification, GuideAvailability, GuideAssignment, Resource, ResourceAssignment, GuidePayout,
  Booking, BookingLine, InventoryHold, PartyChange, Participant, WaiverTemplate, WaiverSignature, Channel, ChannelStatement,
  OperationalTask, NotificationPreference, WaitlistEntry, StoreSettings, AuditEvent, PromoCode, PromoRedemption, PaymentProvider, PaymentCollection, PaymentSession,
  Payment, Refund, PaymentWebhookEvent, IdempotencyKey, ManagerApproval, GiftCard, GiftCardEntry,
};

// Sidebar visibility follows the role: a list whose query access denies the session is hidden from navigation
// (Keystone evaluates ui.isHidden per session in admin meta). Explicit isHidden settings are kept.
type QueryAccess = (args: any) => unknown;
// List screens for the owner: lead with the human field, show money and related records by name, never raw ids.
const LIST_UI: Record<string, Record<string, any>> = {
  Booking: { labelField: 'bookingRef', listView: { initialColumns: ['bookingRef', 'guestName', 'departure', 'status', 'totalCents'], initialSort: { field: 'createdAt', direction: 'DESC' } } },
  Departure: { labelField: 'label', listView: { initialColumns: ['label', 'status', 'booked', 'capacity'], initialSort: { field: 'startAt', direction: 'ASC' } } },
  Participant: { labelField: 'fullName', listView: { initialColumns: ['fullName', 'booking', 'waiverStatus', 'checkInStatus'] } },
  Refund: { listView: { initialColumns: ['order', 'amount', 'status', 'reason', 'createdAt'], initialSort: { field: 'createdAt', direction: 'DESC' } } },
  PromoCode: { listView: { initialColumns: ['code', 'discountType', 'status', 'usedCount', 'endsAt'] } },
};
export const models = Object.fromEntries(Object.entries(rawModels).map(([key, config]: [string, any]) => {
  // Money is stored as *Cents and shown in dollars, so its heading drops the storage unit ("totalCents" reads "Total").
  if (config?.fields) config = { ...config, fields: Object.fromEntries(Object.entries(config.fields).map(([path, field]: [string, any]) => !/Cents$/.test(path) || typeof field !== 'function' ? [path, field] : [path, (meta: any) => ({ ...field(meta), label: path.replace(/Cents$/, '').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) })])) };
  if (LIST_UI[key]) config = { ...config, ui: { ...(config.ui ?? {}), ...LIST_UI[key], listView: { ...(config.ui?.listView ?? {}), ...LIST_UI[key].listView } } };
  const query: unknown = config?.access?.operation?.query;
  if (typeof query !== 'function') return [key, config];
  const existing = config?.ui?.isHidden;
  const isHidden = (args: any) => {
    if (existing === true) return true;
    if (typeof existing === 'function' && existing(args)) return true;
    return !(query as QueryAccess)(args);
  };
  return [key, { ...config, ui: { ...(config.ui ?? {}), isHidden } }];
})) as typeof rawModels;
export default models;
