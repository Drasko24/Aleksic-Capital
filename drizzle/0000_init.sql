CREATE TYPE "public"."availability" AS ENUM('available', 'reserved', 'sold', 'rented');--> statement-breakpoint
CREATE TYPE "public"."furnishing" AS ENUM('furnished', 'semi-furnished', 'unfurnished');--> statement-breakpoint
CREATE TYPE "public"."property_kind" AS ENUM('apartment', 'studio', 'penthouse', 'duplex', 'house', 'commercial', 'land');--> statement-breakpoint
CREATE TYPE "public"."publication" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."structure" AS ENUM('studio', 'one-bedroom', 'two-bedroom', 'three-bedroom', 'four-plus');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('sale', 'rent');--> statement-breakpoint
CREATE TABLE "admin_invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'admin' NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_invitation_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "admin_invitation_role_check" CHECK ("admin_invitation"."role" = 'admin'),
	CONSTRAINT "admin_invitation_email_lower_check" CHECK ("admin_invitation"."email" = lower("admin_invitation"."email"))
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"entity" text,
	"entity_id" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"reference" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"publication" "publication" DEFAULT 'draft' NOT NULL,
	"availability" "availability" DEFAULT 'available' NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"slug_locked" boolean DEFAULT false NOT NULL,
	"transaction" "transaction_type" NOT NULL,
	"kind" "property_kind" NOT NULL,
	"structure" "structure" NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"description" text[] DEFAULT '{}'::text[] NOT NULL,
	"price_cents" bigint,
	"price_negotiable" boolean DEFAULT false NOT NULL,
	"deposit_cents" bigint,
	"city" text NOT NULL,
	"district" text,
	"location_note" text,
	"distance_to_center_m" integer,
	"nearby" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"area" numeric(8, 2) NOT NULL,
	"terrace_area" numeric(8, 2),
	"bedrooms" smallint,
	"bathrooms" smallint,
	"floor" smallint,
	"total_floors" smallint,
	"year_built" smallint,
	"furnishing" "furnishing",
	"heating" text,
	"orientation" text,
	"joinery" text,
	"energy_class" text,
	"parking_spaces" smallint,
	"available_from" date,
	"minimum_lease_months" smallint,
	"amenities" text[] DEFAULT '{}'::text[] NOT NULL,
	"agent_slug" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_slug_unique" UNIQUE("slug"),
	CONSTRAINT "property_reference_unique" UNIQUE("reference"),
	CONSTRAINT "property_slug_format_check" CHECK ("property"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "property_price_check" CHECK ("property"."price_cents" IS NULL OR "property"."price_cents" >= 0),
	CONSTRAINT "property_deposit_check" CHECK ("property"."deposit_cents" IS NULL OR "property"."deposit_cents" >= 0),
	CONSTRAINT "property_area_check" CHECK ("property"."area" > 0),
	CONSTRAINT "property_terrace_area_check" CHECK ("property"."terrace_area" IS NULL OR "property"."terrace_area" >= 0),
	CONSTRAINT "property_counts_check" CHECK (COALESCE("property"."bedrooms", 0) >= 0 AND COALESCE("property"."bathrooms", 0) >= 0 AND COALESCE("property"."parking_spaces", 0) >= 0 AND COALESCE("property"."distance_to_center_m", 0) >= 0 AND COALESCE("property"."minimum_lease_months", 1) >= 1),
	CONSTRAINT "property_floor_check" CHECK ("property"."floor" IS NULL OR "property"."total_floors" IS NULL OR "property"."floor" <= "property"."total_floors"),
	CONSTRAINT "property_year_built_check" CHECK ("property"."year_built" IS NULL OR "property"."year_built" BETWEEN 1800 AND 2100),
	CONSTRAINT "property_rent_fields_check" CHECK ("property"."transaction" = 'rent' OR ("property"."deposit_cents" IS NULL AND "property"."available_from" IS NULL AND "property"."minimum_lease_months" IS NULL)),
	CONSTRAINT "property_published_at_check" CHECK ("property"."publication" <> 'published' OR "property"."published_at" IS NOT NULL),
	CONSTRAINT "property_featured_check" CHECK (NOT "property"."featured" OR "property"."publication" = 'published'),
	CONSTRAINT "property_amenities_check" CHECK ("property"."amenities" <@ ARRAY['terrace', 'balcony', 'sea-view', 'elevator', 'parking', 'garage', 'air-conditioning', 'central-heating', 'underfloor-heating', 'storage', 'new-build', 'pets-allowed', 'near-beach', 'video-surveillance']::text[]),
	CONSTRAINT "property_nearby_check" CHECK (jsonb_typeof("property"."nearby") = 'array')
);
--> statement-breakpoint
CREATE TABLE "property_image" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" text NOT NULL,
	"storage_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"alt" text NOT NULL,
	"position" integer NOT NULL,
	"credit" text,
	"illustrative" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_image_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "property_image_position_unique" UNIQUE("property_id","position"),
	CONSTRAINT "property_image_size_check" CHECK ("property_image"."width" > 0 AND "property_image"."height" > 0),
	CONSTRAINT "property_image_position_check" CHECK ("property_image"."position" >= 0),
	CONSTRAINT "property_image_alt_check" CHECK (length(btrim("property_image"."alt")) > 0)
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" text DEFAULT 'admin' NOT NULL,
	"banned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_role_check" CHECK ("user"."role" IN ('owner', 'admin')),
	CONSTRAINT "user_email_lower_check" CHECK ("user"."email" = lower("user"."email"))
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_invitation" ADD CONSTRAINT "admin_invitation_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_image" ADD CONSTRAINT "property_image_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_invitation_email_idx" ON "admin_invitation" USING btree ("email");--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "property_published_filter_idx" ON "property" USING btree ("transaction","city") WHERE "property"."publication" = 'published';--> statement-breakpoint
CREATE INDEX "property_published_at_idx" ON "property" USING btree ("published_at" DESC NULLS LAST) WHERE "property"."publication" = 'published';--> statement-breakpoint
CREATE INDEX "property_featured_idx" ON "property" USING btree ("published_at" DESC NULLS LAST) WHERE "property"."featured";--> statement-breakpoint
CREATE INDEX "property_amenities_gin_idx" ON "property" USING gin ("amenities");--> statement-breakpoint
CREATE UNIQUE INDEX "property_reference_lower_idx" ON "property" USING btree (lower("reference")) WHERE "property"."reference" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_expires_at_idx" ON "session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");