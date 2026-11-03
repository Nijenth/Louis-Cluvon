/*
  Warnings:

  - A unique constraint covering the columns `[userId]` on the table `Cart` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Cart" ADD COLUMN     "userId" TEXT,
ALTER COLUMN "guestTokenHash" DROP NOT NULL,
ALTER COLUMN "expiresAt" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================
-- SECTION: ENFORCE SHOPPING CART OWNERSHIP
--
-- PURPOSE:
-- Every shopping cart must belong to exactly one owner:
-- either an anonymous guest or a registered customer.
--
-- VALID GUEST CART:
-- guestTokenHash = NOT NULL
-- expiresAt      = NOT NULL
-- userId         = NULL
--
-- VALID CUSTOMER CART:
-- guestTokenHash = NULL
-- expiresAt      = NULL
-- userId         = NOT NULL
--
-- SECURITY:
-- Prevent carts from having multiple owners or no owner.
-- ============================================================

ALTER TABLE "Cart"
ADD CONSTRAINT "Cart_owner_check"
CHECK (
    (
        "userId" IS NULL
        AND "guestTokenHash" IS NOT NULL
        AND "expiresAt" IS NOT NULL
    )
    OR
    (
        "userId" IS NOT NULL
        AND "guestTokenHash" IS NULL
        AND "expiresAt" IS NULL
    )
);
