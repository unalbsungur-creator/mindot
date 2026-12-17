-- "Show the date" on cards. Hand-written (not drizzle-kit generate), additive
-- only: one new column on messages. Nothing is dropped or renamed.
--
-- Every card written before this migration was dated, and stays dated: the
-- column is added with DEFAULT true, which gives all existing rows true
-- without rewriting them (updated_at untouched), and the default is then
-- switched to false for every later card (the form's checkbox is unticked).
-- Both statements run in the migrator's one transaction.
ALTER TABLE "messages" ADD COLUMN "show_date" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ALTER COLUMN "show_date" SET DEFAULT false;
