/*
  Warnings:

  - You are about to alter the column `image_public_id` on the `users` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(255)`.

*/
-- AlterTable
ALTER TABLE "users" ALTER COLUMN "image_url" DROP NOT NULL,
ALTER COLUMN "image_public_id" DROP NOT NULL,
ALTER COLUMN "image_public_id" SET DATA TYPE VARCHAR(255);
