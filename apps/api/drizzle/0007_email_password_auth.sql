ALTER TYPE "public"."auth_provider"
ADD VALUE IF NOT EXISTS 'password';
--> statement-breakpoint
CREATE TABLE "auth_password_credential" (
  "auth_identity_id" uuid PRIMARY KEY NOT NULL,
  "password_hash" text NOT NULL,
  "hash_scheme" varchar(32) DEFAULT 'scrypt-v1' NOT NULL,
  "password_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_sign_in_at" timestamp with time zone,
  "failed_attempt_count" integer DEFAULT 0 NOT NULL,
  "locked_until" timestamp with time zone,
  "last_failed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "auth_password_credential_auth_identity_id_auth_identity_id_fk"
    FOREIGN KEY ("auth_identity_id")
    REFERENCES "public"."auth_identity"("id")
    ON DELETE cascade
    ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_password_credential_lockout_idx"
ON "auth_password_credential" ("locked_until");
--> statement-breakpoint
DROP TRIGGER IF EXISTS "auth_password_credential_set_updated_at" ON "auth_password_credential";
CREATE TRIGGER "auth_password_credential_set_updated_at"
BEFORE UPDATE ON "auth_password_credential"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
