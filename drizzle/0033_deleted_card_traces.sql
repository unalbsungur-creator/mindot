-- Card deletion, moderation trail (approved 2026-12-25). Hand-written (not
-- drizzle-kit generate). Additive only: one new table and two indexes; no
-- existing table, column or row is touched.
--
-- Why: a user can delete their own card. When that card had been reported or
-- moderated, who wrote it is kept here, hidden, for 90 days so suspension and
-- repeat-offence review still work; a daily purge then removes the row. The
-- card's own row stays without text or author.
--
-- Backward compatible: older code never reads or writes this table. Code that
-- does must only be deployed after this has run.
CREATE TABLE "deleted_card_traces" (
	"message_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"status_before" "message_status" NOT NULL,
	"reported" boolean NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deleted_card_traces_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id"),
	CONSTRAINT "deleted_card_traces_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
);
--> statement-breakpoint
CREATE INDEX "deleted_card_traces_user_idx" ON "deleted_card_traces" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "deleted_card_traces_deleted_idx" ON "deleted_card_traces" USING btree ("deleted_at");
