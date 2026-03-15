// backend/tests/services/ObserverPatternIndexer.test.ts

import { PublicKey, Keypair } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { prisma } from "../../src/database/client";
import bs58 from "bs58";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../src/config/logger", () => ({
  __esModule: true,
  default: {
    child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
  },
}));

jest.mock("../../src/database/client", () => ({
  prisma: {
    copierVault: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    masterExecutionVault: {
      count: jest.fn(),
    },
    trade: {
      create: jest.fn(),
      count: jest.fn(),
    },
  },
}));

jest.mock("../../src/services/SolanaService", () => ({
  __esModule: true,
  default: {
    getConnection: jest.fn().mockReturnValue({}),
    getProgramId: jest
      .fn()
      .mockReturnValue(new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu")),
  },
}));

// ─── Anchor mock ──────────────────────────────────────────────────────────────
//
// We mock @coral-xyz/anchor so the constructor can run without a real RPC.
// The addEventListener / rpc functions are tracked via jest.fn().

const mockAddEventListener = jest.fn();
const mockRemoveEventListener = jest.fn();
const mockMirrorTradeRpc = jest.fn().mockResolvedValue("mock-tx-sig");

jest.mock("@coral-xyz/anchor", () => {
  const actual = jest.requireActual("@coral-xyz/anchor");
  return {
    ...actual,
    Program: jest.fn().mockImplementation(() => ({
      programId: new (jest.requireActual("@solana/web3.js").PublicKey)(
        "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
      ),
      addEventListener: mockAddEventListener,
      removeEventListener: mockRemoveEventListener,
      methods: {
        mirrorTrade: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          signers: jest.fn().mockReturnThis(),
          rpc: mockMirrorTradeRpc,
        }),
      },
    })),
    AnchorProvider: jest.fn().mockImplementation((connection, wallet, options) => ({
      connection,
      wallet,
      opts: options,
    })),
    Wallet: jest.fn().mockImplementation((keypair) => ({
      publicKey: keypair.publicKey,
      signAllTransactions: jest.fn(),
      signTransaction: jest.fn(),
    })),
  };
});

(require("@coral-xyz/anchor").AnchorProvider as any).defaultOptions = jest.fn().mockReturnValue({ commitment: "confirmed" });

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ObserverPatternIndexer", () => {
  let indexer: any;
  const MASTER_VAULT_PDA = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
  const COPIER_VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";

  beforeAll(() => {
    // The constructor requires EXECUTOR_PRIVATE_KEY in env
    process.env.EXECUTOR_PRIVATE_KEY = bs58.encode(Keypair.generate().secretKey);

    // Import AFTER mocks are in place and env is set
    const {
      initializeObserverPatternIndexer,
    } = require("../../src/services/ObserverPatternIndexer");

    // initializeObserverPatternIndexer() takes NO program argument (fixed from old API)
    indexer = initializeObserverPatternIndexer();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ── start / stop ─────────────────────────────────────────────────────────────

  describe("start()", () => {
    it("registers a tradeExecutedEvent listener", async () => {
      await indexer.start();

      expect(mockAddEventListener).toHaveBeenCalledWith("tradeExecutedEvent", expect.any(Function));
    });

    it("does not register a second listener if already running", async () => {
      mockAddEventListener.mockClear();
      await indexer.start();
      await indexer.start(); // second call

      // addEventListener should not have been called a second time
      expect(mockAddEventListener).toHaveBeenCalledTimes(0);
    });
  });

  describe("stop()", () => {
    it("calls removeEventListener and sets isRunning to false", async () => {
      mockAddEventListener.mockReturnValue(42); // returns listenerId
      await indexer.start();
      await indexer.stop();

      expect(mockRemoveEventListener).toHaveBeenCalled();
    });
  });

  // ── getStats ─────────────────────────────────────────────────────────────────

  describe("getStats()", () => {
    it("returns counts from prisma", async () => {
      (prisma.copierVault.count as jest.Mock)
        .mockResolvedValueOnce(20) // totalCopiers
        .mockResolvedValueOnce(15); // activeCopiers
      (prisma.masterExecutionVault.count as jest.Mock).mockResolvedValue(5);
      (prisma.trade.count as jest.Mock).mockResolvedValue(100);

      const stats = await indexer.getStats();

      expect(stats.totalCopiers).toBe(20);
      expect(stats.activeCopiers).toBe(15);
      expect(stats.totalMasters).toBe(5);
      expect(stats.mirrorTrades).toBe(100);
    });

    it("returns zeroed stats when prisma throws (graceful degradation)", async () => {
      (prisma.copierVault.count as jest.Mock).mockRejectedValue(new Error("DB offline"));

      const stats = await indexer.getStats();

      expect(stats.totalCopiers).toBe(0);
      expect(stats.activeCopiers).toBe(0);
    });
  });

  // ── handleTradeExecuted (private, tested via direct call) ────────────────────

  describe("handleTradeExecuted internal logic", () => {
    const mockEvent = {
      masterVault: new PublicKey(MASTER_VAULT_PDA),
      tokenIn: new PublicKey("So11111111111111111111111111111111111111112"),
      tokenOut: new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"),
      amountIn: new BN(1_000_000_000),
      minAmountOut: new BN(20_000_000),
      positionId: new BN(1),
      tradeType: { buy: {} },
      price: new BN(150_000_000),
    };

    it("queries copier vaults for the master vault PDA", async () => {
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([]);

      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      expect(prisma.copierVault.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            masterExecutionVaultPda: MASTER_VAULT_PDA,
            isPaused: false,
            copyActive: true,
          }),
        }),
      );
    });

    it("skips mirror trade execution when no active copiers exist", async () => {
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([]);

      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      expect(mockMirrorTradeRpc).not.toHaveBeenCalled();
    });

    it("executes mirror_trade on-chain for each active copier", async () => {
      const copiers = [
        {
          id: "copier-1",
          vaultPda: COPIER_VAULT_PDA,
          masterExecutionVaultPda: MASTER_VAULT_PDA,
          isPaused: false,
          copyActive: true,
          balance: BigInt(1_000_000_000),
          copier: { walletAddress: "copier-wallet" },
          masterExecutionVault: { masterWallet: "master-wallet", vaultPda: MASTER_VAULT_PDA },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);
      (prisma.trade.create as jest.Mock).mockResolvedValue({});

      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      expect(mockMirrorTradeRpc).toHaveBeenCalledTimes(1);
    });

    it("records the mirror trade in the database after on-chain execution", async () => {
      const copiers = [
        {
          id: "copier-1",
          vaultPda: COPIER_VAULT_PDA,
          masterExecutionVaultPda: MASTER_VAULT_PDA,
          isPaused: false,
          copyActive: true,
          balance: BigInt(1_000_000_000),
          copier: { walletAddress: "copier-wallet" },
          masterExecutionVault: { masterWallet: "master-wallet", vaultPda: MASTER_VAULT_PDA },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);
      (prisma.trade.create as jest.Mock).mockResolvedValue({});

      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      expect(prisma.trade.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            vaultType: "COPIER",
            copierVaultId: "copier-1",
            status: "CONFIRMED",
          }),
        }),
      );
    });

    it("skips paused copiers", async () => {
      const copiers = [
        {
          id: "paused-copier",
          vaultPda: COPIER_VAULT_PDA,
          masterExecutionVaultPda: MASTER_VAULT_PDA,
          isPaused: true,
          copyActive: true,
          balance: BigInt(1_000_000_000),
          copier: { walletAddress: "copier-wallet" },
          masterExecutionVault: { masterWallet: "master-wallet", vaultPda: MASTER_VAULT_PDA },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);

      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      // shouldMirrorTrade returns { allowed: false } for paused vaults
      expect(mockMirrorTradeRpc).not.toHaveBeenCalled();
    });

    it("skips copiers with zero balance", async () => {
      const copiers = [
        {
          id: "empty-copier",
          vaultPda: COPIER_VAULT_PDA,
          masterExecutionVaultPda: MASTER_VAULT_PDA,
          isPaused: false,
          copyActive: true,
          balance: BigInt(0), // empty
          copier: { walletAddress: "copier-wallet" },
          masterExecutionVault: { masterWallet: "master-wallet", vaultPda: MASTER_VAULT_PDA },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);

      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      expect(mockMirrorTradeRpc).not.toHaveBeenCalled();
    });
  });
});
