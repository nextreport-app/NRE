-- CreateTable
CREATE TABLE "SocialConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "externalUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "scopes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialProperty" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "pageToken" TEXT NOT NULL,
    "instagramId" TEXT,
    "instagramUsername" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialProperty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialSnapshot" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "rangeKey" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialContentObservation" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialContentObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialContentTopic" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,

    CONSTRAINT "SocialContentTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialAudienceObservation" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "followers" INTEGER NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialAudienceObservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialConnection_externalUserId_idx" ON "SocialConnection"("externalUserId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialConnection_userId_externalUserId_key" ON "SocialConnection"("userId", "externalUserId");

-- CreateIndex
CREATE INDEX "SocialProperty_connectionId_idx" ON "SocialProperty"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialProperty_connectionId_pageId_key" ON "SocialProperty"("connectionId", "pageId");

-- CreateIndex
CREATE INDEX "SocialSnapshot_updatedAt_idx" ON "SocialSnapshot"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialSnapshot_propertyId_platform_rangeKey_key" ON "SocialSnapshot"("propertyId", "platform", "rangeKey");

-- CreateIndex
CREATE INDEX "SocialContentObservation_observedAt_idx" ON "SocialContentObservation"("observedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialContentObservation_propertyId_platform_externalId_key" ON "SocialContentObservation"("propertyId", "platform", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialContentTopic_propertyId_platform_externalId_key" ON "SocialContentTopic"("propertyId", "platform", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialAudienceObservation_propertyId_platform_day_key" ON "SocialAudienceObservation"("propertyId", "platform", "day");

-- AddForeignKey
ALTER TABLE "SocialConnection" ADD CONSTRAINT "SocialConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialProperty" ADD CONSTRAINT "SocialProperty_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialSnapshot" ADD CONSTRAINT "SocialSnapshot_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "SocialProperty"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialContentObservation" ADD CONSTRAINT "SocialContentObservation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "SocialProperty"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialContentTopic" ADD CONSTRAINT "SocialContentTopic_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "SocialProperty"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialAudienceObservation" ADD CONSTRAINT "SocialAudienceObservation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "SocialProperty"("id") ON DELETE CASCADE ON UPDATE CASCADE;
