import { useState, useMemo } from 'react'
import {
  FiAlertTriangle,
  FiInfo,
  FiCheckCircle,
  FiXCircle
} from 'react-icons/fi'

import FooterButtons from '../Components/FooterButtons'
import { IoMdOptions } from 'react-icons/io'
import { useGeneralContext } from '../../../../Context/GeneralContext'
import { useCopierVault } from '../../../../features/master/useCopierVault'
import { useNotificationStore } from '../../Notification/useNotificationStore'
import { analyzeRisk, clampPct } from '../utils/analyzeRisk'
import type { RiskLevel } from '../utils/analyzeRisk'

type StepTwoProps = {
  onBack: () => void
  onNext: () => void
  form: {
    stopLossTriggerBps?: string
    maxTradeSize?: string
    maxVaultDrawdown?: string
    takeProfitTriggerBps?: string
    maxEntrySlippage?: string
    vaultPda?: string
    depositAmount?: string
    txSig?: string
  }
  setForm: React.Dispatch<React.SetStateAction<StepTwoProps['form']>>
}

export const StepTwo = ({ onBack, onNext, form, setForm }: StepTwoProps) => {
  const { selectedTrader, showToast } = useGeneralContext()
  const { createCopierVault, loading } = useCopierVault()
  const [, setLocalError] = useState<string | null>(null)

  // Get master vault address for risk simulation
  const masterVaultAddress = selectedTrader?.vaultAddress

  const riskAnalysis = useMemo(
    () =>
      analyzeRisk({
        maxTradeSizePct: form.maxTradeSize,
        maxLossPct: form.stopLossTriggerBps,
        maxDrawdownPct: form.maxVaultDrawdown,
      }),
    [form.maxTradeSize, form.stopLossTriggerBps, form.maxVaultDrawdown]
  )

  const addNotification = useNotificationStore(s => s.addNotification)

  const getRiskBadge = (level: RiskLevel) => {
    switch (level) {
      case 'safe':
        return (
          <span className='flex items-center gap-1 text-green-400'>
            <FiCheckCircle /> SAFE
          </span>
        )
      case 'warning':
        return (
          <span className='flex items-center gap-1 text-yellow-400'>
            <FiAlertTriangle /> WARNING
          </span>
        )
      case 'blocked':
        return (
          <span className='flex items-center gap-1 text-red-400'>
            <FiXCircle /> BLOCKED
          </span>
        )
    }
  }

  const handleConfirm = async () => {
    if (!selectedTrader || !selectedTrader.vaultAddress) {
      setLocalError('No master trader selected')
      return
    }

    // Risk params are stored on-chain as % of vault equity (clamped 1-100)
    const maxTradeSizePct = clampPct(parseFloat(form.maxTradeSize || '5') || 5)
    const maxLossPct = clampPct(parseFloat(form.stopLossTriggerBps || '10') || 10)
    const maxDrawdownPct =
      clampPct(parseFloat(form.maxVaultDrawdown || '20') || 20)

    try {
      setLocalError(null)
      const res = await createCopierVault({
        masterVault: selectedTrader.vaultAddress,
        maxLossPct: maxLossPct,
        maxTradeSizePct: maxTradeSizePct,
        maxDrawdownPct: maxDrawdownPct,
        stopLossTriggerBps: maxLossPct * 100,
        stopLossSellBps: (maxLossPct + 2) * 100,
        dailyLossLimitBps: maxDrawdownPct * 100
      })

      // // eslint-disable-next-line @typescript-eslint/no-explicit-any
      // const vaultPda = (res as any)?.vault?.vaultPda ?? (res as any)?.data?.vaultPda ?? (res as any)?.vaultPda;
      // const txSig = (res as any)?.tx;
      // Replace with:
      const result = res as {
        vault?: { vaultPda?: string }
        data?: { vaultPda?: string }
        vaultPda?: string
        tx?: string
      }
      const vaultPda =
        result?.vault?.vaultPda ?? result?.data?.vaultPda ?? result?.vaultPda
      const txSig = result?.tx

      if (vaultPda) {
        setForm((prev: StepTwoProps['form']) => ({ ...prev, vaultPda, txSig }))
        onNext()
        showToast(
          'Copy Trading Was Successful',
          'View Mirroring Vault in Portfolio.'
        )
        addNotification(
          'Copier Vault Created',
          `Your vault is now mirroring ${
            selectedTrader?.name
          }. Vault: ${vaultPda.slice(0, 4)}...${vaultPda.slice(-4)}`,
          'success',
          'vault'
        )
      } else {
        setLocalError('Failed to get vault address. Please refresh the page.')
      }
    } catch (err: unknown) {
      console.error('Failed to create copier vault:', err)
      const errorMessage = (err as Error).message || 'Failed to create vault'
      if (errorMessage.includes('already exists')) {
        setLocalError(
          'A copier vault already exists for this master trader. Please refresh the page to see your existing vault.'
        )
      } else {
        setLocalError(errorMessage)
      }
    }
  }

  // const { showToast } = useGeneralContext()

  // useEffect(() => {
  //   if (masterVaultAddress) {
  //     showToast(
  //       'Copy Trading Was Successful',
  //       'Transaction confirmed on Solana Mainnet.'
  //     )
  //   }

  //   // eslint-disable-next-line react-hooks/exhaustive-deps
  // }, [masterVaultAddress])

  return (
    <div className='pb-4 px-6'>
      {loading ? (
        <div className='flex flex-col items-center justify-center py-20 space-y-6'>
          <div className='relative'>
            <div className='w-20 h-20 border-4 border-teal-500/20 border-t-teal-500 rounded-full animate-spin'></div>
            <div className='absolute inset-0 flex items-center justify-center text-teal-500'>
              <IoMdOptions size={32} className='animate-pulse' />
            </div>
          </div>
          <div className='text-center space-y-2'>
            <h3 className='text-xl font-bold text-white tracking-tight'>
              Initializing Vault
            </h3>
            <p className='text-sm text-[#7DAAA4] max-w-[280px] leading-relaxed'>
              Confirming your risk parameters and setting up your secure
              on-chain vault...
            </p>
          </div>

          <div className='flex gap-1.5'>
            {[0, 150, 300].map(delay => (
              <div
                key={delay}
                className='w-1.5 h-1.5 bg-teal-500 rounded-full animate-bounce'
                style={{ animationDelay: `${delay}ms` }}
              ></div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <p className='font-inter mt-6 text-[#F3F3F3] text-[12px] font-[600] leading-[16px] tracking-[0.6px] uppercase'>
            Selected Master Trader
          </p>

          {/* Risk Parameters Form */}
          <div className='mt-5 space-y-4 bg-[#0d1f1f] border border-[#1c3535] rounded-xl p-5'>
            <div className='flex items-center justify-between'>
              <h3 className='text-white text-sm font-bold flex items-center gap-2'>
                <IoMdOptions /> Review Risk Configuration
              </h3>
              <div className='text-[10px] font-bold uppercase'>
                {getRiskBadge(riskAnalysis.level)}
              </div>
            </div>

            {/* Master vault simulation info */}
            {masterVaultAddress && (
              <div className='flex items-center gap-2 p-2 bg-[#061B19] rounded-lg text-[10px] text-[#7A9E9A]'>
                <FiInfo size={12} />
                <span>
                  Simulating risk with master vault:{' '}
                  {masterVaultAddress.slice(0, 6)}...
                  {masterVaultAddress.slice(-4)}
                </span>
              </div>
            )}

            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              <div className='flex items-center justify-between p-3 bg-[#061B19] rounded-lg'>
                <span className='text-[11px] text-[#7DAAA4]'>
                  Max Vault Drawdown
                </span>
                <span className='text-[13px] font-semibold text-white'>
                  {form.maxVaultDrawdown || '20'}%
                </span>
              </div>
              <div className='flex items-center justify-between p-3 bg-[#061B19] rounded-lg'>
                <span className='text-[11px] text-[#7DAAA4]'>
                  Max Trade Size
                </span>
                <span className='text-[13px] font-semibold text-white'>
                  {form.maxTradeSize || '5'}%
                </span>
              </div>
              <div className='flex items-center justify-between p-3 bg-[#061B19] rounded-lg'>
                <span className='text-[11px] text-[#7DAAA4]'>
                  Stop Loss Trigger
                </span>
                <span className='text-[13px] font-semibold text-white'>
                  {form.stopLossTriggerBps || '10'}%
                </span>
              </div>
              <div className='flex items-center justify-between p-3 bg-[#061B19] rounded-lg'>
                <span className='text-[11px] text-[#7DAAA4]'>Entry Slippage</span>
                <span className='text-[13px] font-semibold text-white'>
                  {form.maxEntrySlippage || '0.5'}%
                </span>
              </div>
            </div>

            <p className='text-[10px] text-[#7A9E9A]'>
              All limits are percentage of vault equity and scale automatically
              as your balance grows.
            </p>

            {/* Risk Analysis Output */}
            {riskAnalysis.reasons.length > 0 && (
              <div
                className={`p-3 rounded-lg text-[10px] space-y-1 ${
                  riskAnalysis.level === 'safe'
                    ? 'bg-green-900/20 border border-green-500/30 text-green-400'
                    : riskAnalysis.level === 'warning'
                    ? 'bg-yellow-900/20 border border-yellow-500/30 text-yellow-400'
                    : 'bg-red-900/20 border border-red-500/30 text-red-400'
                }`}
              >
                {riskAnalysis.reasons.map((r, i) => (
                  <p key={i}>{r}</p>
                ))}
              </div>
            )}
          </div>

          <FooterButtons
            onBack={onBack}
            onNext={handleConfirm}
            nextLabel='Confirm & Create Vault'
          />
        </>
      )}
    </div>
  )
}
