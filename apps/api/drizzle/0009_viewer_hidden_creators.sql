CREATE TABLE "viewer_hidden_creator" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "viewer_device_session_id" uuid NOT NULL,
  "hidden_creator_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "viewer_hidden_creator_viewer_device_session_id_device_session_id_fk"
    FOREIGN KEY ("viewer_device_session_id")
    REFERENCES "public"."device_session"("id")
    ON DELETE cascade
    ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "viewer_hidden_creator_unique_idx"
ON "viewer_hidden_creator" ("viewer_device_session_id", "hidden_creator_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "viewer_hidden_creator_viewer_idx"
ON "viewer_hidden_creator" ("viewer_device_session_id");
--> statement-breakpoint
DROP TRIGGER IF EXISTS "viewer_hidden_creator_set_updated_at" ON "viewer_hidden_creator";
CREATE TRIGGER "viewer_hidden_creator_set_updated_at"
BEFORE UPDATE ON "viewer_hidden_creator"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
