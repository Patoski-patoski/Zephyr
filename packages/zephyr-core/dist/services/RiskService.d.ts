import { Transaction } from "@solana/web3.js";
interface UpdateRiskParamsArgs {
    vaultPda: string;
    copierWallet: string;
    stopLossTriggerBps: number;
    stopLossSellBps: number;
    dailyLossLimitBps: number;
}
interface PauseResumeArgs {
    vaultPda: string;
    copierWallet: string;
}
declare class RiskService {
    /**
     * Build an update_risk_params transaction.
     * Caller must sign and broadcast.
     */
    buildUpdateRiskParamsTx(args: UpdateRiskParamsArgs): Promise<Transaction>;
    /**
     * Build a pause_copying transaction.
     */
    buildPauseCopyingTx(args: PauseResumeArgs): Promise<Transaction>;
    /**
     * Build a resume_copying transaction.
     */
    buildResumeCopyingTx(args: PauseResumeArgs): Promise<Transaction>;
    /**
     * Compute current risk metrics for a vault.
     */
    getRiskMetrics(vaultPda: string): Promise<{
        vaultAddress: string;
        balance: number;
        totalDeposited: number;
        pnlPct: number;
        drawdownFromPeakPct: number;
        dailyLossRatePct: number;
        openPositionPnl: number;
        isPaused: boolean;
        riskParams: {
            stopLossTriggerBps: number;
            stopLossSellBps: number;
            dailyLossLimitBps: number;
            maxTradeSizePct: any;
            maxLossPct: any;
            maxDrawdownPct: any;
        };
        breaches: {
            dailyLossLimitBreached: boolean;
            stopLossTriggered: boolean;
        };
    }>;
    /**
     * Fetch and normalize the protocol-level RiskConfig.
     */
    getProtocolRiskConfig(): Promise<{
        admin: string;
        maxTradeSizePctCap: number;
        maxDailyLossBpsCap: number;
        maxStopLossBpsCap: number;
        emergencyRiskOverride: boolean;
        globalPause: boolean;
        updatedAt: string;
    }>;
    /**
     * Start listening for on-chain risk events.
     */
    startRiskEventListeners(program: any): Promise<void>;
}
export declare const riskService: RiskService;
export {};
