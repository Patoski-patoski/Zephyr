// backend/tests/services/ProfitTakeMonitorService.test.ts

import { PublicKey, Keypair } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { prisma } from "../../src/database/client";
import { fetchPythPrice } from "../../src/utils/orcale";
import { jupiterService } from "../../src/services/JupiterService";
import bs58 from "bs58";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../src/config/logger", () => ({
  __esModule: true,
  default: {
    child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
  },
}));

jest.mock("../../src/services/SolanaService", () => ({
  __esModule: true,
  default: {
    getConnection: jest.fn().mockReturnValue({}),
    getProgramId: jest.fn().mockReturnValue(new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu")),
    getConfigPDA: jest.fn().mockResolvedValue([new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu"), 255]),
    getRiskConfigPDA: jest.fn().mockResolvedValue([new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu"), 255]),
  },
}));

jest.mock("../../src/database/client", () => ({
  prisma: {
    masterExecutionVault: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
    },
    copierVault: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
    },
    trade: {
      create: jest.fn(),
      count: jest.fn(),
    },
  },
}));

jest.mock("../../src/utils/orcale", () => ({
  fetchPythPrice: jest.fn(),
}));

jest.mock("../../src/services/JupiterService", () => ({
  jupiterService: {
    executeWithRetry: jest.fn(),
  },
}));

// ─── Anchor mock ──────────────────────────────────────────────────────────────

const mockFetch = jest.fn();
const mockTriggerProfitTakeRpc = jest.fn().mockResolvedValue("mock-tx-sig");

jest.mock("@coral-xyz/anchor", () => {
  const actual = jest.requireActual("@coral-xyz/anchor");
  
  return {
    ...actual,
    Program: jest.fn().mockImplementation(() => ({
      programId: new (jest.requireActual("@solana/web3.js").PublicKey)(
        "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
      ),
      account: {
        masterExecutionVault: {
          fetch: mockFetch,
        },
        copierVault: {
          fetch: jest.fn(),
        }
      },
      methods: {
        triggerProfitTake: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          signers: jest.fn().mockReturnThis(),
          rpc: mockTriggerProfitTakeRpc,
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

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ProfitTakeMonitorService", () => {
  const MOCK_VAULT_PDA = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
  let service: any;

  beforeAll(() => {
    process.env.EXECUTOR_PRIVATE_KEY = bs58.encode(Keypair.generate().secretKey);
    // require after mocks are set up
    const { profitTakeMonitorService } = require("../../src/services/ProfitTakenMonitorService");
    service = profitTakeMonitorService;
  });

  describe("poll logic (internal checkMasterVault)", () => {
    it("submits trigger when threshold is crossed", async () => {
      // 1. Mock DB data
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([
        {
          vaultPda: MOCK_VAULT_PDA,
          masterWallet: "master-wallet",
          takeProfitTriggerBps: 500, // 5%
          takeProfitSellBps: 1000,
        },
      ]);
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([]);

      // 2. Mock On-chain data
      const mockOnChain = {
        currentPosition: {
          entryPrice: new BN(100000000), // $100
          size: new BN(1000000000),
          profitTaken: false,
        },
        tokenMint: new PublicKey("So11111111111111111111111111111111111111112"),
      };
      
      mockFetch.mockResolvedValue(mockOnChain);

      // 3. Mock Price
      (fetchPythPrice as jest.Mock).mockResolvedValue({ microUsd: BigInt(110000000) }); // $110 (+10%)

      // 4. Mock Jupiter
      (jupiterService.executeWithRetry as jest.Mock).mockResolvedValue({
        totalInputConsumed: 100n,
        totalOutputReceived: 100n,
        signatures: ["swap-sig"],
      });

      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
        takeProfitSellBps: 1000,
      });

      // Trigger the private poll method
      (service as any).isRunning = true;
      await (service as any).poll();

      expect(service.program.methods.triggerProfitTake).toHaveBeenCalled();
      expect(jupiterService.executeWithRetry).toHaveBeenCalled();
    });
  });
});
