import { MasterExecutionVaultModel, MasterExecutionVaultCreateInput, MasterExecutionVaultUpdateInput } from "@zephyr/db";
/**
 * MasterVaultRepository encapsulates database operations for master
 * execution vaults. It offers a focused interface for creating, querying,
 * and updating master vault records.
 */
declare class MasterVaultRepository {
    /**
     * Create a new master execution vault record.
     * This persists a master vault with the given configuration and relationships.
     */
    createMasterVault(data: MasterExecutionVaultCreateInput): Promise<MasterExecutionVaultModel>;
    /**
     * Find a master vault by its PDA.
     * Returns null when there is no master vault associated with
     * the provided address.
     */
    findMasterVaultByPda(vaultPda: string): Promise<MasterExecutionVaultModel | null>;
    /**
     * Find a master vault by the master trader's wallet address.
     * This is useful when treating the master wallet as the primary
     * lookup key for its vault.
     */
    findMasterVaultByWallet(masterWallet: string): Promise<MasterExecutionVaultModel | null>;
    /**
     * Update an existing master vault identified by its PDA.
     * It applies the provided changes and returns the updated master vault record.
     */
    updateMasterVault(vaultPda: string, data: MasterExecutionVaultUpdateInput): Promise<MasterExecutionVaultModel>;
    /**
     * Get all master execution vaults in the system.
     * This returns an unfiltered list of master vault records for
     * batch or administrative operations.
     */
    getAllMasterVaults(): Promise<MasterExecutionVaultModel[]>;
}
export declare const masterVaultRepository: MasterVaultRepository;
export {};
