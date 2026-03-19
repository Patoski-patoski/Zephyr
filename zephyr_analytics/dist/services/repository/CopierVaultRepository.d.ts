import { CopierVaultModel, CopierVaultCreateInput, CopierVaultUpdateInput } from "@zephyr/db";
/**
 * CopierVaultRepository encapsulates all persistence operations for
 * copier vaults. It provides a focused interface for creating,
 * querying, and updating copier vault records in the database.
 */
declare class CopierVaultRepository {
    /**
     * Create a new copier vault record.
     * This persists a copier vault with the provided configuration and
     * relationships.
     */
    createCopierVault(data: CopierVaultCreateInput): Promise<CopierVaultModel>;
    /**
     * Find a single copier vault by its PDA with related copier and master
     * information. Returns null when no matching vault exists for the
     * given address.
     */
    findCopierVaultByPda(vaultPda: string): Promise<CopierVaultModel | null>;
    /**
     * Find all copier vaults owned by a specific copier wallet.
     * This returns a list of vaults where the wallet acts as the copier.
     */
    findCopierVaultsByCopierWallet(copierWallet: string): Promise<CopierVaultModel[]>;
    /**
     * Find all copier vaults linked to a particular master execution vault.
     * It is typically used to see which copiers follow a given master strategy.
     */
    findCopierVaultsByMasterVault(masterExecutionVaultId: string): Promise<CopierVaultModel[]>;
    /**
     * Update a copier vault identified by its PDA.
     * It applies the provided changes and returns the updated vault record.
     */
    updateCopierVault(vaultPda: string, data: CopierVaultUpdateInput): Promise<CopierVaultModel>;
    /**
     * Get all copier vaults in the system.
     * This returns an unfiltered list of copier vault records for
     * administrative or batch operations.
     */
    getAllCopierVaults(): Promise<CopierVaultModel[]>;
}
export declare const copierVaultRepository: CopierVaultRepository;
export {};
