/*
  Warnings:

  - You are about to drop the column `amount_ou_decimalt` on the `trades` table. All the data in the column will be lost.
  - Added the required column `amount_out_decimal` to the `trades` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "trades" DROP COLUMN "amount_ou_decimalt",
ADD COLUMN     "amount_out_decimal" DECIMAL(20,8) NOT NULL;
