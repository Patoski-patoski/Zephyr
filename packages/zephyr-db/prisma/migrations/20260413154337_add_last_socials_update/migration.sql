-- AlterTable
ALTER TABLE "users" ADD COLUMN     "discord" TEXT,
ADD COLUMN     "last_socials_update" TIMESTAMP(3),
ADD COLUMN     "telegram" TEXT,
ADD COLUMN     "twitter" TEXT;
