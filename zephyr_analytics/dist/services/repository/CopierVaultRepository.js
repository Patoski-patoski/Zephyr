"use strict";
// backend/services/repository/CoperVaultRepository
Object.defineProperty(exports, "__esModule", { value: true });
exports.copierVaultRepository = void 0;
const db_1 = require("@zephyr/db");
/**
 * CopierVaultRepository encapsulates all persistence operations for
 * copier vaults. It provides a focused interface for creating,
 * querying, and updating copier vault records in the database.
 */
class CopierVaultRepository {
    /**
     * Create a new copier vault record.
     * This persists a copier vault with the provided configuration and
     * relationships.
     */
    async createCopierVault(data) {
        return db_1.prisma.copierVault.create({ data });
    }
    /**
     * Find a single copier vault by its PDA with related copier and master
     * information. Returns null when no matching vault exists for the
     * given address.
     */
    async findCopierVaultByPda(vaultPda) {
        return db_1.prisma.copierVault.findUnique({
            where: { vaultPda },
            include: {
                copier: {
                    select: {
                        walletAddress: true,
                        displayName: true,
                        avatar: true,
                    },
                },
                masterExecutionVault: {
                    select: {
                        vaultPda: true,
                        masterWallet: true,
                        user: {
                            select: {
                                displayName: true,
                                avatar: true,
                                isVerified: true,
                            },
                        },
                    },
                },
            },
        });
    }
    /**
     * Find all copier vaults owned by a specific copier wallet.
     * This returns a list of vaults where the wallet acts as the copier.
     */
    async findCopierVaultsByCopierWallet(copierWallet) {
        return db_1.prisma.copierVault.findMany({
            where: { copierWallet },
        });
    }
    /**
     * Find all copier vaults linked to a particular master execution vault.
     * It is typically used to see which copiers follow a given master strategy.
     */
    async findCopierVaultsByMasterVault(masterExecutionVaultId) {
        return db_1.prisma.copierVault.findMany({
            where: { masterExecutionVaultId },
        });
    }
    /**
     * Update a copier vault identified by its PDA.
     * It applies the provided changes and returns the updated vault record.
     */
    async updateCopierVault(vaultPda, data) {
        return db_1.prisma.copierVault.update({
            where: { vaultPda },
            data,
        });
    }
    /**
     * Get all copier vaults in the system.
     * This returns an unfiltered list of copier vault records for
     * administrative or batch operations.
     */
    async getAllCopierVaults() {
        return db_1.prisma.copierVault.findMany();
    }
}
exports.copierVaultRepository = new CopierVaultRepository();
