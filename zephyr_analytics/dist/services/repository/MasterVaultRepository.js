"use strict";
// backend/services/repository/MasterVaultRepository
Object.defineProperty(exports, "__esModule", { value: true });
exports.masterVaultRepository = void 0;
const db_1 = require("@zephyr/db");
/**
 * MasterVaultRepository encapsulates database operations for master
 * execution vaults. It offers a focused interface for creating, querying,
 * and updating master vault records.
 */
class MasterVaultRepository {
    /**
     * Create a new master execution vault record.
     * This persists a master vault with the given configuration and relationships.
     */
    async createMasterVault(data) {
        return db_1.prisma.masterExecutionVault.create({ data });
    }
    /**
     * Find a master vault by its PDA.
     * Returns null when there is no master vault associated with
     * the provided address.
     */
    async findMasterVaultByPda(vaultPda) {
        return db_1.prisma.masterExecutionVault.findUnique({
            where: { vaultPda },
        });
    }
    /**
     * Find a master vault by the master trader's wallet address.
     * This is useful when treating the master wallet as the primary
     * lookup key for its vault.
     */
    async findMasterVaultByWallet(masterWallet) {
        return db_1.prisma.masterExecutionVault.findUnique({
            where: { masterWallet },
        });
    }
    /**
     * Update an existing master vault identified by its PDA.
     * It applies the provided changes and returns the updated master vault record.
     */
    async updateMasterVault(vaultPda, data) {
        return db_1.prisma.masterExecutionVault.update({
            where: { vaultPda },
            data,
        });
    }
    /**
     * Get all master execution vaults in the system.
     * This returns an unfiltered list of master vault records for
     * batch or administrative operations.
     */
    async getAllMasterVaults() {
        return db_1.prisma.masterExecutionVault.findMany();
    }
}
exports.masterVaultRepository = new MasterVaultRepository();
