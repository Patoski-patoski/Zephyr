// backend/tests/services/ObserverPatternIndexer.test.ts

import { PublicKey, Keypair } from "@solana/web3.js";
import { Program, BN } from "@coral-xyz/anchor";
import { initializeObserverPatternIndexer } from "../../src/services/ObserverPatternIndexer";
import { prisma } from "../../src/database/client";
import solanaService from "../../src/services/SolanaService";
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
    getProgramId: jest.fn().mockReturnValue(new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu")),
  },
}));

// Mock Anchor Program
jest.mock("@coral-xyz/anchor", () => {
  const actual = jest.requireActual("@coral-xyz/anchor");
  return {
    ...actual,
    Program: jest.fn().mockImplementation((idl, provider) => ({
      idl,
      programId: provider.wallet.publicKey,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      coder: {
        events: {
          decode: jest.fn().mockReturnValue({ name: "TradeExecutedEvent", data: {} }),
        },
      },
      methods: {
        mirrorTrade: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          signers: jest.fn().mockReturnThis(),
          rpc: jest.fn().mockResolvedValue("mock-tx-sig"),
        }),
      },
    })),
    AnchorProvider: {
      defaultOptions: jest.fn().mockReturnValue({ commitment: "confirmed" }),
    },
    Wallet: jest.fn().mockImplementation((keypair) => ({
      publicKey: keypair.publicKey,
      signAllTransactions: jest.fn(),
      signTransaction: jest.fn(),
    })),
  };
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ObserverPatternIndexer", () => {
  let indexer: any;

  beforeAll(() => {
    // Need a valid key for the constructor
    process.env.EXECUTOR_PRIVATE_KEY = bs58.encode(Keypair.generate().secretKey);
    indexer = initializeObserverPatternIndexer(mockProgram as any);
  });

  describe("start", () => {
    it("registers an event listener for tradeExecutedEvent", async () => {
      await indexer.start();
      expect(mockProgram.addEventListener).toHaveBeenCalledWith("tradeExecutedEvent", expect.any(Function));
    });
  });

  describe("handleTradeExecuted (internal logic via mock triggering)", () => {
    it("finds active copiers and triggers mirror trades", async () => {
      const mockEvent = {
        masterVault: new PublicKey("5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf"),
        tokenIn: "So11111111111111111111111111111111111111112",
        tokenOut: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
        amountIn: new BN(1000000000),
        minAmountOut: new BN(20000000),
        positionId: new BN(1),
      };

      const mockCopiers = [
        {
          id: "copier-1",
          vaultPda: "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr",
          masterExecutionVaultPda: "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf",
          isPaused: false,
          copyActive: true,
          balance: BigInt(1000000000),
        },
      ];

      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue(mockCopiers);

      // Access private method for testing or trigger via the listener callback
      // For simplicity, we'll test the logic that would be invoked
      await (indexer as any).handleTradeExecuted(mockEvent, 12345, "original-sig");

      expect(prisma.copierVault.findMany).toHaveBeenCalled();
      expect(mockProgram.methods.mirrorTrade).toHaveBeenCalled();
      expect(prisma.trade.create).toHaveBeenCalled();
    });
  });
});
