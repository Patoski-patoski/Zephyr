import { describe, expect, it } from 'vitest'
import { analyzeRisk, clampPct } from './analyzeRisk'

describe('analyzeRisk', () => {
  it('returns blocked when all params are zero', () => {
    const res = analyzeRisk({ maxTradeSizePct: 0, maxLossPct: 0, maxDrawdownPct: 0 })
    expect(res.level).toBe('blocked')
    expect(res.reasons[0]).toContain('Invalid parameters')
  })

  it('returns blocked when all params are missing', () => {
    expect(analyzeRisk({}).level).toBe('blocked')
  })

  it('flags trade sizes under 1%', () => {
    const res = analyzeRisk({ maxTradeSizePct: 0.5, maxLossPct: 10, maxDrawdownPct: 20 })
    expect(res.reasons.join(' ')).toContain('too low')
  })

  it('caps trade sizes over 50%', () => {
    const res = analyzeRisk({ maxTradeSizePct: 75, maxLossPct: 10, maxDrawdownPct: 20 })
    expect(res.reasons.join(' ')).toContain('capped at 50%')
  })

  it('flags aggressive max loss over 25%', () => {
    const res = analyzeRisk({ maxTradeSizePct: 5, maxLossPct: 30, maxDrawdownPct: 20 })
    expect(res.reasons.join(' ')).toContain('aggressive')
  })

  it('flags illogical drawdown lower than loss', () => {
    const res = analyzeRisk({ maxTradeSizePct: 5, maxLossPct: 15, maxDrawdownPct: 10 })
    expect(res.reasons.join(' ')).toContain('illogical')
  })

  it('rates permissive limits as safe', () => {
    const res = analyzeRisk({ maxTradeSizePct: 5, maxLossPct: 15, maxDrawdownPct: 25 })
    expect(res.level).toBe('safe')
  })

  it('rates restrictive limits as blocked', () => {
    const res = analyzeRisk({ maxTradeSizePct: 5, maxLossPct: 8, maxDrawdownPct: 5 })
    expect(res.level).toBe('blocked')
  })
})

describe('clampPct', () => {
  it('clamps to 1 minimum', () => {
    expect(clampPct(0)).toBe(1)
    expect(clampPct(-5)).toBe(1)
  })

  it('clamps to 100 maximum', () => {
    expect(clampPct(150)).toBe(100)
  })

  it('rounds and passes through valid values', () => {
    expect(clampPct(12.4)).toBe(12)
    expect(clampPct(12.5)).toBe(13)
    expect(clampPct(42)).toBe(42)
  })
})