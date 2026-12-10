ALTER TABLE "invitation" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "invitation" CASCADE;--> statement-breakpoint
ALTER TABLE "admin_invitation" DROP CONSTRAINT "admin_invitation_role_check";--> statement-breakpoint
ALTER TABLE "admin_invitation" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;--> statement-breakpoint
ALTER TABLE "admin_invitation" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admin_invitation" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_invitation_pending_email_idx" ON "admin_invitation" USING btree ("email") WHERE "admin_invitation"."accepted_at" IS NULL AND "admin_invitation"."revoked_at" IS NULL;--> statement-breakpoint
ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_role_check" CHECK ("admin_invitation"."role" IN ('owner', 'admin'));