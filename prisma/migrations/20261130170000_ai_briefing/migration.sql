-- CreateTable
CREATE TABLE "AiBriefing" (
    "month" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiBriefing_pkey" PRIMARY KEY ("month")
);

