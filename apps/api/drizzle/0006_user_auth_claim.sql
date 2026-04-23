CREATE TYPE "public"."auth_provider" AS ENUM('apple', 'google');
--> statement-breakpoint
ALTER TABLE "device_session"
ADD COLUMN "revoked_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "device_session"
ADD COLUMN "replaced_by_session_id" uuid;
--> statement-breakpoint
ALTER TABLE "device_session"
ADD CONSTRAINT "device_session_replaced_by_session_id_device_session_id_fk"
FOREIGN KEY ("replaced_by_session_id")
REFERENCES "public"."device_session"("id")
ON DELETE set null
ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "auth_identity" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_profile_id" uuid NOT NULL,
  "provider" "auth_provider" NOT NULL,
  "provider_subject" text NOT NULL,
  "email" text,
  "email_verified_at" timestamp with time zone,
  "display_name_snapshot" varchar(80),
  "avatar_url_snapshot" text,
  "last_sign_in_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "auth_identity_provider_subject_idx" UNIQUE("provider","provider_subject"),
  CONSTRAINT "auth_identity_user_provider_idx" UNIQUE("user_profile_id","provider")
);
--> statement-breakpoint
ALTER TABLE "auth_identity"
ADD CONSTRAINT "auth_identity_user_profile_id_user_profile_id_fk"
FOREIGN KEY ("user_profile_id")
REFERENCES "public"."user_profile"("id")
ON DELETE cascade
ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "device_session_user_profile_lookup_idx"
ON "device_session" ("user_profile_id", "revoked_at", "expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_identity_user_profile_provider_idx"
ON "auth_identity" ("user_profile_id", "provider");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "upload_intent_user_profile_updated_idx"
ON "upload_intent" ("user_profile_id", "updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_asset_user_profile_status_idx"
ON "video_asset" ("user_profile_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notification_user_profile_channel_created_idx"
ON "notification" ("user_profile_id", "channel", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "push_token_user_profile_lookup_idx"
ON "push_token" ("user_profile_id");
--> statement-breakpoint
DROP TRIGGER IF EXISTS "auth_identity_set_updated_at" ON "auth_identity";
CREATE TRIGGER "auth_identity_set_updated_at"
BEFORE UPDATE ON "auth_identity"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
