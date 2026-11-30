-- Booking archive: an owner or manager hides a test or junk booking from the staff booking lists.
-- Additive only; every existing booking stays visible. Payments, refunds and audit records are untouched.
ALTER TABLE "Booking" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;
