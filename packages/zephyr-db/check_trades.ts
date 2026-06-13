import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://neondb_owner:npg_MtC5iZJWQUv0@ep-young-sun-abjhai5q-pooler.eu-west-2.aws.neon.tech/cloudflare_productsdb?sslmode=require"
    }
  }
});

async function main() {
  const trades = await prisma.trade.findMany({
    orderBy: { executedAt: 'desc' },
    take: 5
  });
  console.log(JSON.stringify(trades, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
