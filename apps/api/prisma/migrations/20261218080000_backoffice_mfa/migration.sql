CREATE TABLE "backoffice_mfa" (
    "user_id" INTEGER PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
    "secret" TEXT NOT NULL,
    "enroll_until" TIMESTAMPTZ(3),
    "last_step" INTEGER NOT NULL DEFAULT -1,
    "attempt_until" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0
);
