-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "telegram_id" BIGINT NOT NULL,
    "chat_id" BIGINT NOT NULL,
    "username" TEXT,
    "clicks" BIGINT NOT NULL DEFAULT 0,
    "message_id" INTEGER,
    "last_seen" TIMESTAMP(3),
    "active_until" TIMESTAMP(3),
    "is_dirty" BOOLEAN NOT NULL DEFAULT false,
    "last_rendered_clicks" BIGINT,
    "last_rendered_global_total" BIGINT,
    "last_rendered_leaderboard_hash" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_telegram_id_key" ON "users"("telegram_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "users_telegram_id_idx" ON "users"("telegram_id");

-- CreateIndex
CREATE INDEX "users_active_until_idx" ON "users"("active_until");

-- CreateIndex
CREATE INDEX "users_is_dirty_idx" ON "users"("is_dirty");
