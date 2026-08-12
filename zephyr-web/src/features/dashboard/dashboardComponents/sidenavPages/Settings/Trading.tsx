import React, { useState, useMemo } from 'react'
import { FiInfo, FiSave, FiAlertTriangle, FiCheckCircle, FiXCircle } from 'react-icons/fi'
import { AiOutlineThunderbolt } from 'react-icons/ai'
import { MdOutlineAutoGraph } from 'react-icons/md'
import { useWallet } from '@solana/wallet-adapter-react'
import { useVaultOperations } from '../../../../master/useVaultOperations'
import { useUserVaults } from '../../../../master/useUserVaults'
import { useDefaultRiskStore } from './stores/defaultRiskStore'
import { toast } from '../../../../../core/store/useToastStore'
import { analyzeRisk, clampPct } from '../../../../../shared/Modals/CopyModal/utils/analyzeRisk'
import type { RiskLevel } from '../../../../../shared/Modals/CopyModal/utils/analyzeRisk'

type RiskParams = {
  maxTradeSizePct: string
  maxLossPct: string
  maxDrawdownPct: string
  takeProfitPct: string
}

const Trading: React.FC = () => {
  const [riskParams, setRiskParams] = useState(() => {
    const saved = useDefaultRiskStore.getState()
    return {
      maxTradeSizePct: saved.maxTradeSizePct,
      maxLossPct: saved.maxLossPct,
      maxDrawdownPct: saved.maxDrawdownPct,
      takeProfitPct: saved.takeProfitPct,
    }
  })

  const [slippage, setSlippage] = useState(() => {
    const saved = useDefaultRiskStore.getState().slippagePct
    return saved ? (saved.includes('%') ? saved : `${saved}%`) : '0.5%'
  })
  const [execution, setExecution] = useState('standard')
  const [saving, setSaving] = useState(false)
  const [masterVaultForCheck, setMasterVaultForCheck] = useState('')

  const analyzeRiskWithMaster = (
    params: RiskParams,
    masterVault?: string
  ) => {
    const result = analyzeRisk({
      maxTradeSizePct: params.maxTradeSizePct,
      maxLossPct: params.maxLossPct,
      maxDrawdownPct: params.maxDrawdownPct,
    })

    if (masterVault) {
      result.reasons.push(
        `Watching master vault: ${masterVault.slice(0, 8)}...${masterVault.slice(-4)}`
      )
    }

    return result
  }

  const riskAnalysis = useMemo(() => 
    analyzeRiskWithMaster(riskParams, masterVaultForCheck || undefined), 
     
    [riskParams, masterVaultForCheck]
  )

  const getRiskBadge = (level: RiskLevel) => {
    switch (level) {
      case 'safe':
        return <span className='flex items-center gap-1 text-green-400'><FiCheckCircle /> SAFE</span>
      case 'warning':
        return <span className='flex items-center gap-1 text-yellow-400'><FiAlertTriangle /> AT RISK</span>
      case 'blocked':
        return <span className='flex items-center gap-1 text-red-400'><FiXCircle /> BLOCKED</span>
    }
  }

  const [toggles, setToggles] = useState({
    autoCopy: true,
    takeProfit: true,
    riskProtection: true,
    pauseAI: false
  })

  const toggle = (key: keyof typeof toggles) => {
    setToggles(prev => ({
      ...prev,
      [key]: !prev[key]
    }))
  }
  const { connected } = useWallet()
  const { updateCopierRiskParams } = useVaultOperations()
  const { copierVaults } = useUserVaults()
  const { setFromSettings } = useDefaultRiskStore()

  const activeMasterAddress = useMemo(() => {
    if (copierVaults && copierVaults.length > 0) {
      return copierVaults[0].masterExecutionVaultPda
    }
    return null
  }, [copierVaults])

  const handleParamChange = (key: keyof typeof riskParams, val: string) => {
    const numericVal = val.replace(/[^\d.]/g, '')
    setRiskParams(p => ({ ...p, [key]: numericVal }))
  }

  return (
    <div>
      {!connected ? (
        <>
          <div className='w-full max-w-3xl'>
            <h1 className='text-lg sm:text-xl font-semibold text-textMain'>
              PROFILE & IDENTITY
            </h1>
            <p className='text-xs sm:text-sm text-textMuted mt-1 mb-6'>
              Connect your wallet to manage your profile
            </p>
            <div className='rounded-xl border border-borderSubtle p-5 sm:p-6 bg-gradient-to-b from-cardTop to-cardBottom'>
              <p className='text-textMuted text-sm text-center py-8'>
                Please connect your wallet to view and edit your profile
                settings.
              </p>
            </div>
          </div>
        </>
      ) : (
        <div className='min-h-screen bg-[#020A09] text-white px-4 py-10 flex justify-center'>
          <div className='w-full max-w-4xl space-y-6'>
            {/* HEADER */}
            <div>
              <h1 className='text-xl font-semibold tracking-wide'>
                TRADING CONFIGURATION
              </h1>
              <p className='text-sm text-[#7A9E9A] mt-1'>
                Configure default trading parameters and automation
              </p>
            </div>

            {/* RISK SETTINGS */}
            <div className='rounded-xl border border-[#1A3D39] bg-gradient-to-r from-[#071F1D] to-[#0A2C28] p-6 space-y-5'>
              <div className='flex flex-col lg:flex-row items-center justify-between gap-3'>
                <div className='flex items-center gap-2 text-xs lg:text-sm font-semibold text-[#9CE6D9] w-full lg:w-auto text-center b
'>
                  <FiInfo />
                  DEFAULT VAULT RISK SETTINGS
                </div>
                <div className='text-xs lg:text-sm font-semibold w-full lg:w-auto text-center'>
                  {getRiskBadge(riskAnalysis.level)}
                </div>
              </div>

              <div className='flex flex-col gap-2 p-3 bg-[#061B19] rounded-lg'>
                <label className='text-xs text-[#7A9E9A]'>
                  MASTER VAULT TO COPY (for risk simulation)
                </label>
                <input
                  type='text'
                  placeholder='Enter master vault address...'
                  value={masterVaultForCheck || activeMasterAddress || ''}
                  onChange={(e) => setMasterVaultForCheck(e.target.value)}
                  className='w-full bg-transparent border border-[#1A3D39] rounded px-3 py-2 text-sm focus:outline-none focus:border-[#11B89A]'
                />
              </div>

              {riskAnalysis.reasons.length > 0 && (
                <div className={`p-3 rounded-lg text-xs space-y-1 ${
                  riskAnalysis.level === 'safe' ? 'bg-green-900/20 text-green-400' :
                  riskAnalysis.level === 'warning' ? 'bg-yellow-900/20 text-yellow-400' :
                  'bg-red-900/20 text-red-400'
                }`}>
                  {riskAnalysis.reasons.map((reason, i) => (
                    <p key={i}>{reason}</p>
                  ))}
                </div>
              )}

              <div className='grid md:grid-cols-2 gap-4'>
                <Input 
                  label='MAX TRADE SIZE (% OF VAULT)' 
                  value={riskParams.maxTradeSizePct} 
                  onChange={(v) => handleParamChange('maxTradeSizePct', v)}
                  unit='%'
                />
                <Input 
                  label='MAX LOSS (% OF VAULT)' 
                  value={riskParams.maxLossPct} 
                  onChange={(v) => handleParamChange('maxLossPct', v)} 
                  unit='%'
                />
                <Input 
                  label='MAX DRAWDOWN (% OF VAULT)' 
                  value={riskParams.maxDrawdownPct} 
                  onChange={(v) => handleParamChange('maxDrawdownPct', v)} 
                  unit='%'
                />
                <Input 
                  label='TAKE-PROFIT %' 
                  value={riskParams.takeProfitPct} 
                  onChange={(v) => handleParamChange('takeProfitPct', v)} 
                  unit='%'
                />
              </div>

              {updateCopierRiskParams && (
                <button
                  onClick={async () => {
                    const masterVaultAddress = masterVaultForCheck || activeMasterAddress
                    if (!masterVaultAddress) {
                      toast.error('Please enter or select a Master Vault to update risk parameters.')
                      return
                    }
                    setSaving(true)
                    try {
                      const maxTradeSizePct = clampPct(parseFloat(riskParams.maxTradeSizePct) || 5)
                      const maxLossPct = clampPct(parseFloat(riskParams.maxLossPct) || 10)
                      const maxDrawdownPct = clampPct(parseFloat(riskParams.maxDrawdownPct) || 20)
                      
                      await updateCopierRiskParams(masterVaultAddress, {
                        maxLossPct,
                        maxTradeSizePct,
                        maxDrawdownPct,
                      })
                      
                      setFromSettings({
                        maxTradeSizePct: String(maxTradeSizePct),
                        maxLossPct: String(maxLossPct),
                        maxDrawdownPct: String(maxDrawdownPct),
                        takeProfitPct: riskParams.takeProfitPct,
                        slippagePct: slippage,
                      })

                      toast.success('Risk parameters updated!')
                    } catch (e) {
                      console.error(e)
                      toast.error('Failed to update: ' + (e as Error).message)
                    } finally {
                      setSaving(false)
                    }
                  }}
                  disabled={saving || riskAnalysis.level === 'blocked'}
                  className={`w-full py-2 font-semibold rounded-lg flex items-center justify-center gap-2 ${
                    saving || riskAnalysis.level === 'blocked'
                      ? 'bg-gray-600 opacity-50 text-gray-400 cursor-not-allowed'
                      : 'bg-[#11B89A] hover:bg-[#0fa88f] text-black'
                  }`}
                >
                  <FiSave size={16} />
                  {saving ? 'SAVING...' : riskAnalysis.level === 'blocked' ? 'BLOCKED - FIX RISK SETTINGS' : 'UPDATE RISK PARAMS'}
                </button>
              )}
            </div>

            {/* SLIPPAGE */}
            <div className='rounded-xl border border-[#1A3D39] bg-gradient-to-r from-[#071F1D] to-[#0A2C28] p-6 space-y-4'>
              <div className='flex items-center gap-2 text-sm font-semibold text-[#9CE6D9]'>
                <MdOutlineAutoGraph />
                SLIPPAGE TOLERANCE
              </div>

              <div className='flex gap-3 flex-wrap'>
                {['0.5%', '1.0%', '2.0%'].map(val => (
                  <button
                    key={val}
                    onClick={() => setSlippage(val)}
                    className={`flex-1 min-w-[90px] py-2 rounded-lg text-sm font-medium transition
                ${
                  slippage === val
                    ? 'bg-[#11B89A] text-black'
                    : 'bg-[#061B19] border border-[#1A3D39] text-[#7A9E9A]'
                }`}
                  >
                    {val}
                  </button>
                ))}
              </div>

              <Input label='' defaultValue='1.0' />
            </div>

            {/* AUTOMATION */}
            <div className='rounded-xl border border-[#1A3D39] bg-gradient-to-r from-[#071F1D] to-[#0A2C28] p-6 space-y-5'>
              <div className='flex items-center gap-2 text-sm font-semibold text-[#9CE6D9]'>
                <AiOutlineThunderbolt />
                AUTOMATION CONTROLS
              </div>

              <Toggle
                title='Auto-Copy Trades'
                desc='Automatically execute trades from followed masters'
                active={toggles.autoCopy}
                onClick={() => toggle('autoCopy')}
              />

              <Toggle
                title='Take-Profit Automation'
                desc='Auto-execute at configured TP levels'
                active={toggles.takeProfit}
                onClick={() => toggle('takeProfit')}
              />

              <Toggle
                title='Risk Protection Automation'
                desc='Auto pause on drawdown limits'
                active={toggles.riskProtection}
                onClick={() => toggle('riskProtection')}
              />

              <Toggle
                title='Pause All Automation'
                desc='Emergency stop for all automated actions'
                active={toggles.pauseAI}
                danger
                onClick={() => toggle('pauseAI')}
              />
            </div>

            {/* EXECUTION */}
            <div className='rounded-xl border border-[#1A3D39] bg-gradient-to-r from-[#071F1D] to-[#0A2C28] p-6 space-y-4'>
              <div className='flex items-center gap-2 text-sm font-semibold text-[#9CE6D9]'>
                EXECUTION PRIORITY / GAS SETTINGS
              </div>

              <div className='flex gap-3 flex-wrap'>
                {['standard', 'fast', 'custom'].map(mode => {
                  if (mode === 'custom') {
                    return (
                      <input
                        key={mode}
                        type='number'
                        placeholder='Custom'
                        className={`flex-1 min-w-[120px] py-2 px-3 rounded-lg text-sm font-semibold uppercase tracking-wide outline-none transition
            ${
              execution === 'custom'
                ? 'bg-black text-[#7A9E9A]'
                : 'bg-[#061B19] border border-[#1A3D39] text-[#7A9E9A]'
            }`}
                        onFocus={() => setExecution('custom')}
                      />
                    )
                  } else {
                    return (
                      <button
                        key={mode}
                        onClick={() => setExecution(mode)}
                        className={`flex-1 min-w-[120px] py-2 rounded-lg text-sm font-semibold uppercase tracking-wide transition
                ${
                  execution === mode
                    ? 'bg-[#11B89A] text-black'
                    : 'bg-[#061B19] border border-[#1A3D39] text-[#7A9E9A]'
                }`}
                      >
                        {mode}
                      </button>
                    )
                  }
                })}
              </div>

              <div className='text-xs text-[#6F8F8A] border border-[#1A3D39] rounded-lg p-2'>
                Standard: Lower fees, slower execution (2-5 blocks)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Trading

interface InputProps {
  label: string
  defaultValue?: string
  value?: string
  onChange?: (value: string) => void
  unit?: string
}

const Input = ({ label, defaultValue, value, onChange, unit }: InputProps) => (
  <div className='flex flex-col gap-1'>
    {label && (
      <label className='text-xs text-[#7A9E9A] flex items-center gap-1'>
        {label}
        <FiInfo size={12} />
      </label>
    )}

    <div className='relative'>
      <input
        defaultValue={defaultValue}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        className={`w-full bg-[#061B19] border border-[#1A3D39] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#11B89A] ${unit ? 'pr-10' : ''}`}
      />
      {unit && (
        <span className='absolute right-3 top-2 text-xs text-[#7A9E9A]'>{unit}</span>
      )}
    </div>
  </div>
)

declare global {
  interface Window {
    masterVault?: string
  }
}

interface ToggleProps {
  title: string
  desc: string
  active: boolean
  danger?: boolean
  onClick: () => void
}

const Toggle = ({ title, desc, active, danger, onClick }: ToggleProps) => {
  return (
    <div
      className={`flex items-center justify-between rounded-lg p-4 border
      ${
        danger
          ? 'border-red-500/30 bg-[#1B0F10]'
          : 'border-[#1A3D39] bg-[#061B19]'
      }`}
    >
      <div>
        <p className='text-sm'>{title}</p>
        <p className='text-xs text-[#7A9E9A]'>{desc}</p>
      </div>

      <button
        onClick={onClick}
        className={`w-11 h-6 flex items-center rounded-full p-1 transition
        ${active ? 'bg-[#11B89A]' : 'bg-[#2A2F2E]'}`}
      >
        <div
          className={`w-4 h-4 bg-white rounded-full transition
          ${active ? 'translate-x-5' : ''}`}
        />
      </button>
    </div>
  )
}
