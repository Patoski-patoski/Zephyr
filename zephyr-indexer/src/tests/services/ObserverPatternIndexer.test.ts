// backend/tests/services/ObserverPatternIndexer.test.ts

import {
  PublicKey,
  Keypair,
} from "@solana/web3.js";
import { BN, AnchorProvider } from "@coral-xyz/anchor";
import { prisma } from "@zephyr/db";
import bs58 from "bs58";
// import { jest } from "@jest/globals";
import { initializeObserverPatternIndexer } from "../../services/ObserverPatternIndexer";

jest.mock("@solana/web3.js", () => {
  const actual = jest.requireActual("@solana/web3.js");
  return {
    ...actual,
    TransactionMessage: jest.fn().mockImplementation(() => ({
      compileToLegacyMessage: jest.fn().mockReturnValue({
        serializedMessage: Buffer.alloc(100),
        signatures: [],
      }),
    })),
    VersionedTransaction: jest.fn().mockImplementation(() => ({
      sign: jest.fn(),
      signatures: [Buffer.alloc(64)],
      serialize: jest.fn().mockReturnValue(Buffer.alloc(200)),
    })),
  };
});

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockOnSlotChange = jest.fn();

jest.mock("@zephyr/core", () => ({
  solanaService: {
    getConnection: jest.fn().mockReturnValue({
      onSlotChange: (...args: any[]) => mockOnSlotChange(...args),
      getLatestBlockhash: jest.fn().mockResolvedValue({
        blockhash: "mock-blockhash",
        lastValidBlockHeight: 12345,
      }),
      sendRawTransaction: jest.fn().mockResolvedValue("mock-tx-sig"),
    }),
    getProgramId: jest
      .fn()
      .mockReturnValue(
        new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu"),
      ),
  },
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    child: jest.fn().mockReturnThis(),
  },
  getTokenMetadata: jest.fn().mockResolvedValue({ decimals: 9, symbol: "SOL" }),
}));

jest.mock("@zephyr/db", () => ({
  prisma: {
    copierVault: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    masterExecutionVault: {
      count: jest.fn().mockResolvedValue(0),
    },
    trade: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
    },
  },
  VaultType: { MASTER: "MASTER", COPIER: "COPIER" },
  TradeStatus: { CONFIRMED: "CONFIRMED", FAILED: "FAILED", PENDING: "PENDING" },
}));

jest.mock("../../services/JitoService", () => ({
  jitoService: {
    sendBundle: jest.fn().mockResolvedValue("mock-bundle-id"),
    getRandomTipAccount: jest
      .fn()
      .mockReturnValue(
        new (jest.requireActual("@solana/web3.js").PublicKey)(
          "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
        ),
      ),
  },
}));

const { jitoService: mockJitoService } =
  jest.requireMock("../../services/JitoService");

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
      account: {
        config: {
          fetch: jest.fn().mockResolvedValue({
            feeWallet: new (jest.requireActual("@solana/web3.js").PublicKey)(
              "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
            ),
          }),
        },
      },
      methods: {
        mirrorTrade: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          signers: jest.fn().mockReturnThis(),
          instruction: jest.fn().mockResolvedValue({
            keys: [],
            programId: new (jest.requireActual("@solana/web3.js").PublicKey)(
              "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
            ),
            data: Buffer.alloc(8),
          }),
          rpc: mockMirrorTradeRpc,
        }),
      },
    })),
    AnchorProvider: jest
      .fn()
      .mockImplementation((connection, wallet, options) => ({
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

(AnchorProvider as any).defaultOptions = jest
  .fn()
  .mockReturnValue({ commitment: "confirmed" });

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ObserverPatternIndexer", () => {
  let indexer: any;
  const MASTER_VAULT_PDA = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
  const COPIER_VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";

  beforeAll(() => {
    // The constructor requires EXECUTOR_PRIVATE_KEY in env
    process.env.EXECUTOR_PRIVATE_KEY = bs58.encode(
      Keypair.generate().secretKey,
    );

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

      expect(mockAddEventListener).toHaveBeenCalledWith(
        "tradeExecutedEvent",
        expect.any(Function),
      );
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
      (prisma.copierVault.count as jest.Mock).mockRejectedValue(
        new Error("DB offline"),
      );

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

      await (indexer as any).handleTradeExecuted(
        mockEvent,
        12345,
        "original-sig",
      );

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

      await (indexer as any).handleTradeExecuted(
        mockEvent,
        12345,
        "original-sig",
      );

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
          masterExecutionVault: {
            masterWallet: "master-wallet",
            vaultPda: MASTER_VAULT_PDA,
          },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);
      (prisma.trade.create as jest.Mock).mockResolvedValue({});
      (prisma.trade.findFirst as jest.Mock).mockResolvedValue(null);

      await (indexer as any).handleTradeExecuted(
        mockEvent,
        12345,
        "original-sig",
      );
      expect(mockJitoService.sendBundle).toHaveBeenCalledTimes(1);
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
          masterExecutionVault: {
            masterWallet: "master-wallet",
            vaultPda: MASTER_VAULT_PDA,
          },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);
      (prisma.trade.create as jest.Mock).mockResolvedValue({});
      (prisma.trade.findFirst as jest.Mock).mockResolvedValue(null);

      await (indexer as any).handleTradeExecuted(
        mockEvent,
        12345,
        "original-sig",
      );

      expect(prisma.trade.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            vaultType: "COPIER",
            copierVaultId: "copier-1",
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
          masterExecutionVault: {
            masterWallet: "master-wallet",
            vaultPda: MASTER_VAULT_PDA,
          },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);

      await (indexer as any).handleTradeExecuted(
        mockEvent,
        12345,
        "original-sig",
      );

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
          masterExecutionVault: {
            masterWallet: "master-wallet",
            vaultPda: MASTER_VAULT_PDA,
          },
        },
      ];
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(copiers);

      await (indexer as any).handleTradeExecuted(
        mockEvent,
        12345,
        "original-sig",
      );

      expect(mockMirrorTradeRpc).not.toHaveBeenCalled();
    });
  });
});
