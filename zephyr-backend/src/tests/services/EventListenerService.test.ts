// backend/tests/services/EventListenerService.test.ts

import { Connection, PublicKey } from "@solana/web3.js";
import EventListenerService, { VaultEvent } from "../../services/EventListenerService";
import { prisma, VaultEventType } from "@zephyr/db";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

jest.mock("@zephyr/db", () => ({
  prisma: {
    vaultEvent: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    masterExecutionVault: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    copierVault: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    trade: {
      create: jest.fn(),
    },
  },
  VaultEventType: {
    VAULT_CREATED: "VAULT_CREATED",
    DEPOSIT: "DEPOSIT",
    WITHDRAW: "WITHDRAW",
    TRADE_OPENED: "TRADE_OPENED",
    TRADE_CLOSED: "TRADE_CLOSED",
  },
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("EventListenerService", () => {
  let service: EventListenerService;
  const mockConnection = {} as Connection;
  const mockProgramId = new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu");

  beforeEach(() => {
    service = new EventListenerService(mockConnection, mockProgramId);
  });

  describe("handleVaultCreated", () => {
    it("creates master vault when type is MASTER", async () => {
      const event: VaultEvent = {
        type: VaultEventType.VAULT_CREATED,
        vaultAddress: "vault-1",
        signature: "sig-1",
        timestamp: new Date(),
        data: { vaultType: "MASTER", masterWallet: "wallet-1", bump: 1 },
      };

      (prisma.vaultEvent.findUnique as jest.Mock).mockResolvedValue(null);

      await service.handleVaultCreated(event);

      expect(prisma.masterExecutionVault.upsert).toHaveBeenCalledWith({
        where: { vaultPda: "vault-1" },
        update: { isPaused: false },
        create: expect.objectContaining({
          vaultPda: "vault-1",
          masterWallet: "wallet-1",
        }),
      });
      expect(prisma.vaultEvent.create).toHaveBeenCalled();
    });

    it("creates copier vault when type is COPIER and master vault exists", async () => {
      const event: VaultEvent = {
        type: VaultEventType.VAULT_CREATED,
        vaultAddress: "copier-vault-1",
        signature: "sig-1",
        timestamp: new Date(),
        data: {
          vaultType: "COPIER",
          copierWallet: "copier-wallet",
          masterVaultPda: "master-vault-1",
          bump: 1,
        },
      };

      (prisma.vaultEvent.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
        id: "master-id-1",
      });

      await service.handleVaultCreated(event);

      expect(prisma.copierVault.upsert).toHaveBeenCalledWith({
        where: { vaultPda: "copier-vault-1" },
        update: { isPaused: false },
        create: expect.objectContaining({
          vaultPda: "copier-vault-1",
          copierWallet: "copier-wallet",
          masterExecutionVaultId: "master-id-1",
        }),
      });
    });
  });

  describe("handleDeposit", () => {
    it("updates copier vault balance and totalDeposited", async () => {
      const event: VaultEvent = {
        type: VaultEventType.DEPOSIT,
        vaultAddress: "vault-1",
        signature: "sig-1",
        timestamp: new Date(),
        data: {
          amount: 100,
          vaultAddress: "vault-1",
          newBalance: 1100,
          signature: "sig-1",
          depositor: "user-1",
        },
      };

      (prisma.vaultEvent.findUnique as jest.Mock).mockResolvedValue(null);

      await service.handleDeposit(event);

      expect(prisma.copierVault.update).toHaveBeenCalledWith({
        where: { vaultPda: "vault-1" },
        data: {
          balance: BigInt(1100),
          totalDeposited: { increment: BigInt(100) },
          updatedAt: expect.any(Date),
          peakBalance: BigInt(1100),
        },
        include: { copier: true },
      });
    });
  });
});
