CREATE TABLE "AiBriefingDraft" (
    "month" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvals" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "AiBriefingDraft_pkey" PRIMARY KEY ("month")
);
