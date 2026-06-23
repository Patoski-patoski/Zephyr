// backend/tests/services/TradeService.test.ts

import { tradeService } from "../../services/TradeService";
import { prisma, TradeStatus, VaultType } from "@zephyr/db";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/db", () => ({
  VaultType: { MASTER: "MASTER", COPIER: "COPIER" },
  TradeStatus: { PENDING: "PENDING", CONFIRMED: "CONFIRMED", FAILED: "FAILED" },
  prisma: {
    trade: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    copierVault: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    masterExecutionVault: {
      findUnique: jest.fn(),
    },
  },
}));

jest.mock("@zephyr/core", () => ({
  logger: {
    child: () => ({
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    }),
  },
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("TradeService", () => {
  const MOCK_SIGNATURE = "mock-tx-signature-123";
  const MOCK_VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";
  const MOCK_MASTER_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";
  const MOCK_COPIER_WALLET = "mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v";

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("getTradeBySignature", () => {
    it("returns trade with relations when found", async () => {
      const mockTrade = {
        id: "trade-1",
        signature: MOCK_SIGNATURE,
        vaultPda: MOCK_VAULT_PDA,
        vaultType: VaultType.MASTER,
        masterExecutionVault: {
          user: { displayName: "MasterTrader", avatar: null },
        },
        copierVault: null,
      };

      (prisma.trade.findUnique as jest.Mock).mockResolvedValue(mockTrade);

      const result = await tradeService.getTradeBySignature(MOCK_SIGNATURE);

      expect(result).toEqual(mockTrade);
      expect(prisma.trade.findUnique).toHaveBeenCalledWith({
        where: { signature: MOCK_SIGNATURE },
        include: {
          masterExecutionVault: {
            select: {
              vaultPda: true,
              masterWallet: true,
              takeProfitTriggerBps: true,
              takeProfitSellBps: true,
              stopLossTriggerBps: true,
              stopLossSellBps: true,
              stopLossTriggered: true,
              user: { select: { displayName: true, avatar: true } },
            },
          },
          copierVault: {
            include: { copier: { select: { displayName: true, avatar: true } } },
          },
        },
      });
    });

    it("returns null when trade not found", async () => {
      (prisma.trade.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await tradeService.getTradeBySignature("nonexistent");

      expect(result).toBeNull();
    });
  });

  describe("getTradesByVault", () => {
    it("returns paginated trades for a vault", async () => {
      const mockTrades = [
        { id: "trade-1", signature: "sig-1", vaultPda: MOCK_VAULT_PDA },
        { id: "trade-2", signature: "sig-2", vaultPda: MOCK_VAULT_PDA },
      ];

      (prisma.trade.findMany as jest.Mock).mockResolvedValue(mockTrades);

      const result = await tradeService.getTradesByVault(MOCK_VAULT_PDA, 10, 0);

      expect(result).toHaveLength(2);
      expect(prisma.trade.findMany).toHaveBeenCalledWith({
        where: { vaultPda: MOCK_VAULT_PDA },
        orderBy: { executedAt: "desc" },
        take: 10,
        skip: 0,
        include: {
          masterExecutionVault: {
            select: {
              vaultPda: true,
              masterWallet: true,
              takeProfitTriggerBps: true,
              takeProfitSellBps: true,
              stopLossTriggerBps: true,
              stopLossSellBps: true,
              stopLossTriggered: true,
              user: { select: { displayName: true, avatar: true } },
            },
          },
          copierVault: {
            include: { copier: { select: { displayName: true, avatar: true } } },
          },
          copiedTrades: true,
        },
      });
    });

    it("respects limit and offset parameters", async () => {
      (prisma.trade.findMany as jest.Mock).mockResolvedValue([]);

      await tradeService.getTradesByVault(MOCK_VAULT_PDA, 5, 10);

      expect(prisma.trade.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 5,
          skip: 10,
        }),
      );
    });
  });

  describe("getCopiedTrades", () => {
    it("returns all trades that copied a master trade", async () => {
      const mockCopiedTrades = [
        { id: "copied-1", masterTradeId: MOCK_SIGNATURE },
        { id: "copied-2", masterTradeId: MOCK_SIGNATURE },
      ];

      (prisma.trade.findMany as jest.Mock).mockResolvedValue(mockCopiedTrades);

      const result = await tradeService.getCopiedTrades(MOCK_SIGNATURE);

      expect(result).toHaveLength(2);
      expect(prisma.trade.findMany).toHaveBeenCalledWith({
        where: { masterTradeId: MOCK_SIGNATURE },
        include: {
          copierVault: {
            include: {
              copier: { select: { displayName: true, avatar: true, walletAddress: true } },
            },
          },
        },
      });
    });
  });

  describe("getRecentTrades", () => {
    it("returns recent trades with default limit", async () => {
      const mockTrades = [
        { id: "trade-1", executedAt: new Date() },
        { id: "trade-2", executedAt: new Date() },
      ];

      (prisma.trade.findMany as jest.Mock).mockResolvedValue(mockTrades);

      const result = await tradeService.getRecentTrades();

      expect(result).toHaveLength(2);
      expect(prisma.trade.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { executedAt: "desc" },
          take: 20,
        }),
      );
    });
  });

  describe("getTradeStats", () => {
    it("calculates trade statistics correctly", async () => {
      const mockTrades = [
        { amountInDecimal: 1.5, status: "CONFIRMED" },
        { amountInDecimal: 2.0, status: "CONFIRMED" },
        { amountInDecimal: 0.5, status: "FAILED" },
        { amountInDecimal: 3.0, status: "PENDING" },
      ];

      (prisma.trade.findMany as jest.Mock).mockResolvedValue(mockTrades);

      const result = await tradeService.getTradeStats(MOCK_VAULT_PDA);

      expect(result.totalTrades).toBe(4);
      expect(result.totalVolume).toBeDefined();
      expect(result.winningTrades).toBe(2);
      expect(result.losingTrades).toBe(1);
      expect(result.pendingTrades).toBe(1);
    });

    it("handles empty trade list", async () => {
      (prisma.trade.findMany as jest.Mock).mockResolvedValue([]);

      const result = await tradeService.getTradeStats(MOCK_VAULT_PDA);

      expect(result.totalTrades).toBe(0);
      expect(result.totalVolume).toBeDefined();
      expect(result.winningTrades).toBe(0);
    });
  });

  describe("getMasterTradeHistory", () => {
    it("returns empty array when master vault not found", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await tradeService.getMasterTradeHistory(MOCK_MASTER_WALLET);

      expect(result).toEqual([]);
    });

    it("returns trades for valid master vault", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
        id: "master-vault-1",
        masterWallet: MOCK_MASTER_WALLET,
      });

      const mockTrades = [{ id: "trade-1", vaultType: VaultType.MASTER }];
      (prisma.trade.findMany as jest.Mock).mockResolvedValue(mockTrades);

      const result = await tradeService.getMasterTradeHistory(MOCK_MASTER_WALLET);

      expect(result).toHaveLength(1);
      expect(prisma.trade.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            masterExecutionVaultId: "master-vault-1",
            vaultType: VaultType.MASTER,
          }),
        }),
      );
    });
  });

  describe("getCopierTradeHistory", () => {
    it("returns empty array when user has no copier vaults", async () => {
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([]);

      const result = await tradeService.getCopierTradeHistory(MOCK_COPIER_WALLET);

      expect(result).toEqual([]);
    });

    it("returns trades for valid copier vaults", async () => {
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([
        { id: "copier-vault-1" },
        { id: "copier-vault-2" },
      ]);

      const mockTrades = [
        { id: "trade-1", copierVaultId: "copier-vault-1" },
        { id: "trade-2", copierVaultId: "copier-vault-2" },
      ];
      (prisma.trade.findMany as jest.Mock).mockResolvedValue(mockTrades);

      const result = await tradeService.getCopierTradeHistory(MOCK_COPIER_WALLET);

      expect(result).toHaveLength(2);
      expect(prisma.trade.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            copierVaultId: { in: ["copier-vault-1", "copier-vault-2"] },
            vaultType: VaultType.COPIER,
          }),
        }),
      );
    });
  });

  describe("updateTradeStatus", () => {
    it("updates trade status to CONFIRMED and sets confirmedAt", async () => {
      const mockTrade = { id: "trade-1", status: TradeStatus.CONFIRMED };
      (prisma.trade.update as jest.Mock).mockResolvedValue(mockTrade);

      const result = await tradeService.updateTradeStatus(MOCK_SIGNATURE, TradeStatus.CONFIRMED);

      expect(result.status).toBe(TradeStatus.CONFIRMED);
      expect(prisma.trade.update).toHaveBeenCalledWith({
        where: { signature: MOCK_SIGNATURE },
        data: {
          status: TradeStatus.CONFIRMED,
          errorMessage: undefined,
          confirmedAt: expect.any(Date),
        },
      });
    });

    it("updates trade status to FAILED with error message", async () => {
      const mockTrade = { id: "trade-1", status: TradeStatus.FAILED };
      (prisma.trade.update as jest.Mock).mockResolvedValue(mockTrade);

      const result = await tradeService.updateTradeStatus(
        MOCK_SIGNATURE,
        TradeStatus.FAILED,
        "Insufficient funds",
      );

      expect(result.status).toBe(TradeStatus.FAILED);
      expect(prisma.trade.update).toHaveBeenCalledWith({
        where: { signature: MOCK_SIGNATURE },
        data: {
          status: TradeStatus.FAILED,
          errorMessage: "Insufficient funds",
          confirmedAt: undefined,
        },
      });
    });
  });

  describe("getTradeCountByVault", () => {
    it("returns the count of trades for a vault", async () => {
      (prisma.trade.count as jest.Mock).mockResolvedValue(42);

      const result = await tradeService.getTradeCountByVault(MOCK_VAULT_PDA);

      expect(result).toBe(42);
      expect(prisma.trade.count).toHaveBeenCalledWith({
        where: { vaultPda: MOCK_VAULT_PDA },
      });
    });
  });

  describe("getCopierCountForMaster", () => {
    it("returns count of active copiers for a master", async () => {
      (prisma.copierVault.count as jest.Mock).mockResolvedValue(15);

      const result = await tradeService.getCopierCountForMaster(MOCK_VAULT_PDA);

      expect(result).toBe(15);
      expect(prisma.copierVault.count).toHaveBeenCalledWith({
        where: {
          masterExecutionVaultPda: MOCK_VAULT_PDA,
          isPaused: false,
        },
      });
    });
  });
});
