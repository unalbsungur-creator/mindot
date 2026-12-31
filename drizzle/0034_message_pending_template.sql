-- The design (with its color and format — all one template id) that a pending
-- revision of a published card proposes. Hand-written (not drizzle-kit
-- generate), additive only: one nullable column, no existing row is touched.
ALTER TABLE "messages" ADD COLUMN "pending_template_id" text;
