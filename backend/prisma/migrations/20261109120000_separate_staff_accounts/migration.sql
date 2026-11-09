-- Staff get their own accounts, separate from customers.
-- Replaces the ADMIN role on customer accounts added by
-- 20261109053000_add_admin_role_and_order_status_changes.

-- CreateTable
CREATE TABLE "StaffUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "displayName" TEXT,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffSession" (
    "id" TEXT NOT NULL,
    "staffUserId" TEXT NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_email_key" ON "StaffUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "StaffSession_tokenHash_key" ON "StaffSession"("tokenHash");

-- CreateIndex
CREATE INDEX "StaffSession_staffUserId_idx" ON "StaffSession"("staffUserId");

-- CreateIndex
CREATE INDEX "StaffSession_expiresAt_idx" ON "StaffSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "StaffSession" ADD CONSTRAINT "StaffSession_staffUserId_fkey" FOREIGN KEY ("staffUserId") REFERENCES "StaffUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry over existing staff. Customer accounts that had the ADMIN
-- role, or that already appear in the status history, get a staff
-- account with the same id, email, name and password, so recorded
-- history still names the same person. Ones that were no longer
-- admins start disabled. Their customer accounts are left as they
-- are. On a fresh database this copies nothing.
INSERT INTO "StaffUser" ("id", "email", "passwordHash", "displayName", "disabledAt", "createdAt", "updatedAt")
SELECT
    u."id",
    u."email",
    u."passwordHash",
    u."displayName",
    CASE WHEN u."role" = 'ADMIN' THEN NULL ELSE CURRENT_TIMESTAMP END,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "User" u
WHERE u."role" = 'ADMIN'
   OR EXISTS (SELECT 1 FROM "OrderStatusChange" c WHERE c."changedById" = u."id");

-- History now points at staff accounts (same ids as copied above).
ALTER TABLE "OrderStatusChange" DROP CONSTRAINT "OrderStatusChange_changedById_fkey";
ALTER TABLE "OrderStatusChange" ADD CONSTRAINT "OrderStatusChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "StaffUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Customer accounts no longer carry a role.
ALTER TABLE "User" DROP COLUMN "role";
DROP TYPE "UserRole";
