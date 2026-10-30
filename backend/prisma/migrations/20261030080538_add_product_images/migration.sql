-- CreateEnum
CREATE TYPE "ProductImageRole" AS ENUM ('FRONT', 'BACK', 'SIDE', 'INSIDE', 'DETAIL', 'EDITORIAL');

-- CreateTable
CREATE TABLE "ProductImage" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "role" "ProductImageRole" NOT NULL,
    "src" TEXT NOT NULL,
    "altText" TEXT NOT NULL,
    "colourCode" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductImage_productId_colourCode_position_idx" ON "ProductImage"("productId", "colourCode", "position");

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
