// ── Client
export { prisma } from "./client";
export { PrismaClient, Prisma } from "./generated/prisma/client";

// ── Runtime utilities
// Re-exported so services never need to reach into @prisma internals directly
export { Decimal } from "@prisma/client/runtime/client";

// ── Enums (runtime values — must use export, not export type)
export {
  VaultEventType,
  VaultStatus,
  VaultType,
  TradeStatus,
  TierChangeType,
  NotificationType,
  CandleInterval,
  TradeType,
  PositionStateDb,
} from "./generated/prisma/enums";

// ── Model types and input types
export type {
  UserModel,
  MasterExecutionVaultModel,
  MasterExecutionVaultCreateInput,
  MasterExecutionVaultUpdateInput,
  CopierVaultModel,
  CopierVaultCreateInput,
  CopierVaultUpdateInput,
  TradeModel,
  VaultEventModel,
  NonceModel,
  PerformanceSnapshotModel,
  TierHistoryEntryModel,
  FollowModel,
  FollowCreateInput,
  FollowUpdateInput,
  NotificationModel,
  NotificationCreateInput,
  NotificationUpdateInput,
  CandleModel as Candle,
  CandleModel,
  SocialPostModel,
  PositionModel,
  } from "./generated/prisma/models";