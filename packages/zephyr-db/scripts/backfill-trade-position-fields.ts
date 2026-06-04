/* eslint-disable no-console */
//
// backfill-trade-position-fields.ts
//
// One-time backfill for the multi-position migration.
//
// Derives `tradeType` and `assetMint` for every existing Trade row that
// doesn't have them set. Safe to re-run — rows that already have a non-null
// value are left untouched.
//
// Logic mirrors the Prisma migration's UPDATE:
//   • BUY  : tokenIn is SOL or USDC          → assetMint = tokenOut
//   • SELL : tokenOut is SOL or USDC         → assetMint = tokenIn
//   • Fallback (neither side is a quote)     → tradeType = BUY, assetMint = tokenOut
//
// Usage (from monorepo root):
//   npm run db:backfill --workspace=packages/zephyr-db
//
// Requires DATABASE_URL in env (loaded from .env if present).

import * as dotenv from "dotenv";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TradeType } from "../src/generated/prisma/enums";

dotenv.config();

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Configure your .env first.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const QUOTE_MINTS = new Set<string>([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
]);

function derive(trade: { tokenIn: string; tokenOut: string }): {
  tradeType: TradeType;
  assetMint: string;
} {
  if (QUOTE_MINTS.has(trade.tokenIn)) {
    return { tradeType: TradeType.BUY, assetMint: trade.tokenOut };
  }
  if (QUOTE_MINTS.has(trade.tokenOut)) {
    return { tradeType: TradeType.SELL, assetMint: trade.tokenIn };
  }
  return { tradeType: TradeType.BUY, assetMint: trade.tokenOut };
}

export const __test__ = { derive, QUOTE_MINTS };

async function main() {
  console.log("\n🔄 Backfilling Trade.tradeType and Trade.assetMint...");
  console.log("═".repeat(60));

  const rows = await prisma.trade.findMany({
    where: {
      OR: [
        { tradeType: null as unknown as TradeType },
        { assetMint: null as unknown as string },
      ],
    },
    select: { id: true, tokenIn: true, tokenOut: true },
  });

  console.log(`  Found ${rows.length} trades to backfill.`);

  if (rows.length === 0) {
    console.log("  ✅ Nothing to do.\n");
    await prisma.$disconnect();
    return;
  }

  let updated = 0;
  for (const row of rows) {
    const { tradeType, assetMint } = derive(row);
    await prisma.trade.update({
      where: { id: row.id },
      data: { tradeType, assetMint },
    });
    updated += 1;
    if (updated % 100 === 0) {
      console.log(`  … ${updated}/${rows.length}`);
    }
  }

  console.log(`\n✅ Updated ${updated} trade rows.`);
  console.log("═".repeat(60));

  // Sanity: any rows still null?
  const remaining = await prisma.trade.count({
    where: {
      OR: [
        { tradeType: null as unknown as TradeType },
        { assetMint: null as unknown as string },
      ],
    },
  });
  if (remaining > 0) {
    console.error(`\n❌ ${remaining} rows still have null fields. Investigate.`);
    process.exit(1);
  }
  console.log("🎉 Backfill complete. No null fields remain.\n");

  // Note: positions are NOT backfilled here. The Position table is populated
  // by the indexer going forward (from TradeExecutedEvent / TradeMirroredEvent).
  // Historical slot state can be reconstructed from existing Trade rows if
  // needed — see scripts/reconstruct-positions-from-trades.ts (TODO).

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("❌ Backfill failed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
