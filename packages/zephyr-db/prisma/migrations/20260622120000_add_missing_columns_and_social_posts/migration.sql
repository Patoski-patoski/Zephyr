-- Add missing columns to trades
ALTER TABLE "trades" ADD COLUMN "token_in_symbol" TEXT;
ALTER TABLE "trades" ADD COLUMN "token_out_symbol" TEXT;
ALTER TABLE "trades" ADD COLUMN "volume_usd" DECIMAL(20, 8);

-- Add missing column to master_execution_vaults
ALTER TABLE "master_execution_vaults" ADD COLUMN "balance" BIGINT NOT NULL DEFAULT 0;

-- Add missing column to users
ALTER TABLE "users" ADD COLUMN "username" VARCHAR(30);
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- Create missing social_posts table
CREATE TABLE "social_posts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "content" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "social_posts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "social_posts_user_id_idx" ON "social_posts"("user_id");
CREATE INDEX "social_posts_created_at_idx" ON "social_posts"("created_at" DESC);

ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
