ALTER TABLE "users" ADD COLUMN "premium_trial_ends_at" TIMESTAMPTZ(3);
ALTER TABLE "email_verifications" ADD COLUMN "failed_attempts" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "email_verifications_user_id_created_at_idx" ON "email_verifications" ("user_id", "created_at");
