CREATE TABLE "stripe_webhook_events" (
  "id" VARCHAR(255) PRIMARY KEY,
  "user_id" INTEGER NOT NULL,
  "type" VARCHAR(48) NOT NULL,
  "livemode" BOOLEAN NOT NULL,
  "status" VARCHAR(32),
  "cancel_at_period_end" BOOLEAN,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stripe_webhook_events_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "stripe_webhook_events_received_at_idx" ON "stripe_webhook_events"("received_at");
CREATE INDEX "stripe_webhook_events_user_id_idx" ON "stripe_webhook_events"("user_id");
