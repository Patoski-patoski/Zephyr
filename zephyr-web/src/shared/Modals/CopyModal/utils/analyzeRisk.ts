export type RiskLevel = 'safe' | 'warning' | 'blocked'

export interface RiskAnalysisResult {
  level: RiskLevel
  reasons: string[]
}

export interface RiskParams {
  maxDrawdownPct?: string | number
  maxLossPct?: string | number
  maxTradeSizePct?: string | number
}

const toNum = (v: string | number | undefined): number => {
  const n = typeof v === 'number' ? v : parseFloat(v || '')
  return Number.isFinite(n) ? n : 0
}

export const clampPct = (value: number): number =>
  Math.max(1, Math.min(100, Math.round(value)))

/**
 * Analyze risk parameters expressed as percentages of vault equity.
 * The Solana program stores these as integer percentages (bps = pct * 100).
 */
export function analyzeRisk(params: RiskParams): RiskAnalysisResult {
  const maxTradeSize = toNum(params.maxTradeSizePct)
  const maxLoss = toNum(params.maxLossPct)
  const maxDrawdown = toNum(params.maxDrawdownPct)

  const reasons: string[] = []

  if (maxTradeSize === 0 && maxLoss === 0 && maxDrawdown === 0) {
    return {
      level: 'blocked',
      reasons: ['Invalid parameters - please enter values'],
    }
  }

  if (maxTradeSize > 0 && maxTradeSize < 1) {
    reasons.push(
      `Max trade size (${maxTradeSize}%) is too low - may block trades`,
    )
  } else if (maxTradeSize > 50) {
    reasons.push(
      `Max trade size capped at 50% of vault (you entered ${maxTradeSize}%)`,
    )
  }

  if (maxLoss > 25) {
    reasons.push(
      `Max loss (${maxLoss}%) is aggressive - may stop prematurely`,
    )
  }

  if (maxDrawdown > 0 && maxDrawdown < 5) {
    reasons.push(
      `Max drawdown (${maxDrawdown}%) is tight - may pause during volatility`,
    )
  } else if (maxDrawdown > 40) {
    reasons.push(
      `Max drawdown (${maxDrawdown}%) is large - may expose the vault to deep losses`,
    )
  }

  if (maxDrawdown > 0 && maxLoss > 0 && maxDrawdown < maxLoss) {
    reasons.push(
      `Max drawdown (${maxDrawdown}%) < max loss (${maxLoss}%) - illogical`,
    )
  }

  if (maxDrawdown >= 20 && maxLoss >= 10) {
    return {
      level: 'safe',
      reasons: reasons.length ? reasons : ['All limits are permissive'],
    }
  }

  if (maxDrawdown >= 10) {
    return {
      level: 'warning',
      reasons: reasons.length ? reasons : ['Some limits are restrictive'],
    }
  }

  return {
    level: 'blocked',
    reasons: reasons.length ? reasons : ['Risk params too restrictive'],
  }
}