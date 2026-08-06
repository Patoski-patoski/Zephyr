// backend/tests/services/ProfitTakeMonitorService.test.ts

const mockFetch = jest.fn();
const mockTriggerProfitTakeRpc = jest.fn();

import { PublicKey, Keypair } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { prisma } from "@zephyr/db";
import { fetchPythPrice } from "@zephyr/core";
import { jupiterService } from "../../services/JupiterService";
import bs58 from "bs58";
import { profitTakeMonitorService } from "../../services/ProfitTakenMonitorService";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
    solanaService: {
      getConnection: jest.fn().mockReturnValue({}),
      getProgramId: jest
        .fn()
        .mockReturnValue(
          new (jest.requireActual("@solana/web3.js").PublicKey)(
            "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
          ),
        ),
      getConfigPDA: jest
        .fn()
        .mockResolvedValue([
          new (jest.requireActual("@solana/web3.js").PublicKey)(
            "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
          ),
          255,
        ]),
      getRiskConfigPDA: jest
        .fn()
        .mockResolvedValue([
          new (jest.requireActual("@solana/web3.js").PublicKey)(
            "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
          ),
          255,
        ]),
    },
    fetchPythPrice: jest.fn(),
  };
});

jest.mock("@zephyr/db", () => ({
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

// ─── Jupiter mock ──────────────────────────────────────────────────────────────

jest.mock("../../services/JupiterService", () => ({
  jupiterService: {
    executeWithRetry: jest.fn(),
  },
}));

// ─── Anchor mock ──────────────────────────────────────────────────────────────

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
        },
        config: {
          fetch: jest.fn().mockResolvedValue({
            feeWallet: new (jest.requireActual("@solana/web3.js").PublicKey)(
              "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
            ),
          }),
        },
      },
      methods: {
        triggerProfitTake: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          signers: jest.fn().mockReturnThis(),
          rpc: mockTriggerProfitTakeRpc,
        }),
      },
    })),
    AnchorProvider: Object.assign(
      jest.fn().mockImplementation((connection, wallet, options) => ({
        connection,
        wallet,
        opts: options,
      })),
      {
        defaultOptions: jest.fn().mockReturnValue({}),
      },
    ),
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
        activePositions: [
          {
            positionId: new BN(1),
            assetMint: new PublicKey("So11111111111111111111111111111111111111112"),
            state: { open: {} },
            entryPrice: new BN(100000000), // $100
            size: new BN(1000000000),
            realizedProfit: new BN(0),
            profitTaken: false,
            openedAt: new BN(0),
            lastUpdated: new BN(0),
          },
        ],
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
