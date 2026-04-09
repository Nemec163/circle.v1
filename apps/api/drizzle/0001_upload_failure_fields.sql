ALTER TABLE "upload_intent"
ADD COLUMN "failure_code" text;
--> statement-breakpoint
ALTER TABLE "upload_intent"
ADD COLUMN "failure_message" text;
