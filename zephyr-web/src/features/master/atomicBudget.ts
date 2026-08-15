// zephyr-web/src/features/master/atomicBudget.ts
//
// Compute-budget model for the atomic copier fan-out inside call_trade.
//
// The per-transaction compute cap (MAX_COMPUTE_UNITS_PER_TX) is the binding
// limit for packing many copiers into one transaction, not the message size.
// A single call_trade spends CU on the Jupiter CPI (baseRouteCU) plus the
// per-copier mirror loop (deserialize -> position bookkeeping -> ATA reads ->
// serialize -> events). This module estimates how many copiers fit and warns
// when the chosen on-chain atomic_threshold would overflow the budget.
//
// Defaults are conservative estimates; calibrate them from real program logs
// via VITE_ATOMIC_BASE_ROUTE_CU and VITE_ATOMIC_PER_COPIER_CU.

export const MAX_COMPUTE_UNITS_PER_TX = 1_400_000;

/** CU reserve for account loads, program logs and edge-case CPIs. */
export const CU_HEADROOM = 50_000;

/** Default CU consumed by the Jupiter swap CPI in a call_trade. */
export const DEFAULT_BASE_ROUTE_CU = 500_000;

/** Default CU consumed per copier vault in the atomic mirror loop. */
export const DEFAULT_PER_COPIER_CU = 30_000;

export interface AtomicBudgetInput {
  baseRouteCU?: number;
  perCopierCU?: number;
  cuBudget?: number;
}

function envNumber(key: string, fallback: number): number {
  const raw = import.meta.env[key];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** CU the current Jupiter route is expected to consume (env-calibratable). */
export function baseRouteCU(): number {
  return envNumber("VITE_ATOMIC_BASE_ROUTE_CU", DEFAULT_BASE_ROUTE_CU);
}

/** CU each copier mirror is expected to consume (env-calibratable). */
export function perCopierCU(): number {
  return envNumber("VITE_ATOMIC_PER_COPIER_CU", DEFAULT_PER_COPIER_CU);
}

/**
 * Maximum number of copier vaults a single atomic call_trade can mirror
 * before hitting the per-transaction compute cap.
 */
export function estimateMaxAtomicCopiers(input: AtomicBudgetInput = {}): number {
  const base = input.baseRouteCU ?? baseRouteCU();
  const per = input.perCopierCU ?? perCopierCU();
  const budget = input.cuBudget ?? MAX_COMPUTE_UNITS_PER_TX;
  if (per <= 0) return 0;
  const available = Math.max(0, budget - CU_HEADROOM - base);
  return Math.floor(available / per);
}

/**
 * Compute-unit limit to request for a fan-out of `copierCount`. Bounded to the
 * per-transaction cap and floored to the 200k minimum. Intended for the future
 * transaction-v1 path; the live path keeps requesting the full budget because
 * underestimating the CU limit causes deterministic execution failures while
 * over-requesting is free.
 */
export function computeAtomicCuLimit(
  input: { copierCount: number } & AtomicBudgetInput,
): number {
  const { copierCount } = input;
  const base = input.baseRouteCU ?? baseRouteCU();
  const per = input.perCopierCU ?? perCopierCU();
  const budget = input.cuBudget ?? MAX_COMPUTE_UNITS_PER_TX;
  const needed = base + per * Math.max(0, copierCount) + CU_HEADROOM;
  return Math.max(200_000, Math.min(budget, Math.round(needed)));
}

/**
 * Whether an atomic fan-out is (a) mandated/allowed by the on-chain
 * atomic_threshold and (b) expected to fit the per-transaction compute budget.
 */
export function shouldUseAtomicExecution(opts: {
  activeCopierCount: number;
  atomicThreshold: number;
  maxAtomicCopiers?: number;
}): boolean {
  const { activeCopierCount, atomicThreshold } = opts;
  if (activeCopierCount <= 0) return false;
  if (activeCopierCount > atomicThreshold) return false;
  const maxCopiers = opts.maxAtomicCopiers ?? estimateMaxAtomicCopiers();
  return activeCopierCount <= maxCopiers;
}
