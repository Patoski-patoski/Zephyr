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
      update: jest.fn(),
    },
    copierVault: {
      update: jest.fn(),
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
    it("updates master vault when type is MASTER", async () => {
      const event: VaultEvent = {
        type: VaultEventType.VAULT_CREATED,
        vaultAddress: "vault-1",
        signature: "sig-1",
        timestamp: new Date(),
        data: { vaultType: "MASTER" },
      };

      (prisma.vaultEvent.findUnique as jest.Mock).mockResolvedValue(null);

      await service.handleVaultCreated(event);

      expect(prisma.masterExecutionVault.update).toHaveBeenCalledWith({
        where: { vaultPda: "vault-1" },
        data: { isPaused: true },
      });
      expect(prisma.vaultEvent.create).toHaveBeenCalled();
    });

    it("updates copier vault when type is COPIER", async () => {
      const event: VaultEvent = {
        type: VaultEventType.VAULT_CREATED,
        vaultAddress: "vault-1",
        signature: "sig-1",
        timestamp: new Date(),
        data: { vaultType: "COPIER" },
      };

      (prisma.vaultEvent.findUnique as jest.Mock).mockResolvedValue(null);

      await service.handleVaultCreated(event);

      expect(prisma.copierVault.update).toHaveBeenCalledWith({
        where: { vaultPda: "vault-1" },
        data: { isPaused: false },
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
      });
    });
  });
});
