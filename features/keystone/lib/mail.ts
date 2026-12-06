'use server' 

import { createTransport, getTestMessageUrl } from "nodemailer";
import { emailButton, emailHeading, emailItems, emailLayout, emailMuted, emailPanel, emailParagraph, emailTotals, escapeHtml } from "./email-layout";

// Utility function to get base URL for emails
function getBaseUrlForEmails(): string {
  if (process.env.SMTP_STORE_LINK) {
    return process.env.SMTP_STORE_LINK;
  }
  
  // Fallback warning - this should be set in production
  console.warn('SMTP_STORE_LINK not set. Please add SMTP_STORE_LINK to your environment variables for email links to work properly.');
  return '';
}

const transport = createTransport({
  // @ts-ignore
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
  },
});

function passwordResetEmail({ url }: { url: string }): string {
  return emailLayout({
    preheader: "Use this link to choose a new password.",
    title: "Reset your password",
    body: `${emailParagraph("We received a request to reset the password for your account. Use the button below to choose a new one.")}
${emailButton("Reset password", url)}
${emailMuted("If you did not request this, you can safely ignore this email. Your password will not change.")}`,
  });
}

export async function sendPasswordResetEmail(resetToken: string, to: string, baseUrl?: string): Promise<void> {
  // Use provided baseUrl or fall back to utility function
  const frontendUrl = baseUrl || getBaseUrlForEmails();
  
  // email the user a token
  const info = await transport.sendMail({
    to,
    from: process.env.SMTP_FROM,
    subject: "Your password reset token!",
    html: passwordResetEmail({
      url: `${frontendUrl}/dashboard/reset?token=${resetToken}`,
    }),
  });
  if (process.env.MAIL_USER?.includes("ethereal.email")) {
    console.log(`📧 Message Sent!  Preview it at ${getTestMessageUrl(info as any)}`);
  }
}

export type BookingConfirmationMail = {
  to: string; storeName: string; guestName: string; bookingRef: string; tourName: string; whenText: string; startAt: Date; endAt: Date;
  seats: number; lines: { name: string; qty: number; amount: string }[]; totals: { label: string; value: string }[];
  meetingPoint: { name?: string; address?: string; instructions?: string; mapLink?: string } | null; whatToBring: string; viewUrl: string; manageUrl: string;
};

// Addresses on domains reserved by RFC 2606 can never receive mail, so nothing is sent to them.
const UNDELIVERABLE = /@(example\.(com|org|net)|[^@]*\.(test|invalid|example|localhost))$/i;

function calendarFile(m: BookingConfirmationMail) {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
  const place = [m.meetingPoint?.name, m.meetingPoint?.address].filter(Boolean).join(", ");
  const notes = ["Booking code " + m.bookingRef, m.meetingPoint?.instructions, m.whatToBring, m.viewUrl].filter(Boolean).join("\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Openfront//Tours//EN", "BEGIN:VEVENT", "UID:" + m.bookingRef + "@openfront-tours", "DTSTAMP:" + stamp(new Date()), "DTSTART:" + stamp(m.startAt), "DTEND:" + stamp(m.endAt), "SUMMARY:" + esc(m.tourName), "LOCATION:" + esc(place), "DESCRIPTION:" + esc(notes), "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}

/** The guest's booking confirmation: when, where to meet, what was bought, and links to view or change the booking. */
export async function sendBookingConfirmationEmail(m: BookingConfirmationMail): Promise<boolean> {
  if (!process.env.SMTP_HOST || !m.to || UNDELIVERABLE.test(m.to)) return false;
  const meet = m.meetingPoint;
  const meetHtml = meet ? emailPanel(
    "<strong>" + escapeHtml(meet.name || "") + "</strong><br>" + escapeHtml(meet.address || "") +
    (meet.instructions ? "<br>" + escapeHtml(meet.instructions) : "") +
    (meet.mapLink ? '<br><a href="' + escapeHtml(meet.mapLink) + '">Open map</a>' : "")) : "";
  const html = emailLayout({
    storeName: m.storeName,
    preheader: m.tourName + ", " + m.whenText + ". Booking code " + m.bookingRef + ".",
    title: "Booking confirmed",
    body: [
      emailParagraph("Hi " + escapeHtml(m.guestName || "there") + ", you are booked on <strong>" + escapeHtml(m.tourName) + "</strong>."),
      emailPanel("<strong>" + escapeHtml(m.whenText) + "</strong><br>" + m.seats + (m.seats === 1 ? " seat" : " seats") + "<br>Booking code <strong>" + escapeHtml(m.bookingRef) + "</strong>"),
      emailButton("View booking", m.viewUrl),
      meet ? emailHeading("Where to meet") + meetHtml : "",
      m.whatToBring ? emailHeading("What to bring") + emailParagraph(escapeHtml(m.whatToBring).replace(/\n/g, "<br>")) : "",
      emailHeading("Your order"),
      emailItems(m.lines.map((l) => ({ title: l.name, quantity: l.qty, amount: l.amount }))),
      emailTotals(m.totals),
      emailMuted('Plans changed? <a href="' + escapeHtml(m.manageUrl) + '">Change the date or cancel</a> under the tour policy. The calendar file attached adds this tour to your calendar.'),
    ].join("\n"),
  });
  const address = /<([^>]+)>/.exec(process.env.SMTP_FROM || "")?.[1] || process.env.SMTP_FROM || "";
  await transport.sendMail({
    to: m.to,
    from: address ? { name: m.storeName, address } : process.env.SMTP_FROM,
    subject: "Booking confirmed: " + m.tourName + ", " + m.whenText,
    html,
    attachments: [{ filename: m.bookingRef + ".ics", content: calendarFile(m), contentType: "text/calendar; charset=utf-8" }],
  });
  return true;
}
