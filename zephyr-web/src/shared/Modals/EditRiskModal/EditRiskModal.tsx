import { AnimatePresence, motion } from 'framer-motion'
import { FiX, FiInfo, FiCheckCircle, FiAlertTriangle, FiXCircle } from 'react-icons/fi'
import Input from './Editcomponents/Input'
import OptionalProfitParameters from './Editcomponents/OptionalProfitParameters'
import { useGeneralContext } from '../../../Context/GeneralContext'
import { useEffect, useState, useMemo } from 'react'
import { useVaultOperations } from '../../../features/master/useVaultOperations'
import { useUserVaults } from '../../../features/master/useUserVaults'
import { toast } from '../../../core/store/useToastStore'
import { useDefaultRiskStore } from '../../../features/dashboard/dashboardComponents/sidenavPages/Settings/stores/defaultRiskStore'
import { analyzeRisk, clampPct } from '../CopyModal/utils/analyzeRisk'
import type { RiskLevel } from '../CopyModal/utils/analyzeRisk'

const PrimaryButton = ({
  onClick,
  label,
  disabled,
  loading
}: {
  onClick: () => void
  label: string
  disabled?: boolean
  loading?: boolean
}) => (
  <motion.button
    whileHover={!disabled ? { scale: 1.02, filter: 'brightness(1.1)' } : {}}
    whileTap={!disabled ? { scale: 0.97 } : {}}
    onClick={onClick}
    disabled={disabled || loading}
    className={`flex-[1.8] py-[13px] rounded-[10px] text-white text-[14px] tracking-[0.5px] font-[900] leading-[21px] cursor-pointer border-none w-1/2 transition-all ${
      disabled || loading
        ? 'bg-gray-600 opacity-50 cursor-not-allowed'
        : 'bg-[#00a08a]'
    }`}
  >
    {loading ? 'Processing...' : label}
  </motion.button>
)

export default function EditRiskModal () {
  const { editRiskvisible, setEditRiskvisible, selectedVaultPda } = useGeneralContext()
  const { updateCopierRiskParams } = useVaultOperations()
  const { copierVaults } = useUserVaults()

  
  const [loading, setLoading] = useState(false)
  
  // Find current vault data to pre-populate inputs
  const currentVault = useMemo(() => 
    copierVaults?.find((v: { vaultPda: string }) => v.vaultPda === selectedVaultPda),
    [copierVaults, selectedVaultPda]
  )

  const [riskParams, setRiskParams] = useState(() => {
    const saved = useDefaultRiskStore.getState()
    return {
      maxTradeSizePct: saved.maxTradeSizePct,
      maxLossPct: saved.maxLossPct,
      maxDrawdownPct: saved.maxDrawdownPct,
      takeProfitPct: saved.takeProfitPct,
      maxEntrySlippage: saved.slippagePct.replace('%', ''),
    }
  })

  // Pre-populate from the vault's actual on-chain risk params when data loads
  useEffect(() => {
    if (currentVault) {
      setRiskParams(prev => ({
        ...prev,
        maxTradeSizePct: String(currentVault.maxTradeSizePct ?? prev.maxTradeSizePct),
        maxLossPct: String(currentVault.maxLossPct ?? prev.maxLossPct),
        maxDrawdownPct: String(currentVault.maxDrawdownPct ?? prev.maxDrawdownPct),
      }))
    }
  }, [currentVault])

   
  const riskAnalysis = useMemo(
    () =>
      analyzeRisk({
        maxTradeSizePct: riskParams.maxTradeSizePct,
        maxLossPct: riskParams.maxLossPct,
        maxDrawdownPct: riskParams.maxDrawdownPct,
      }),
    [riskParams]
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

  const handleParamChange = (key: keyof typeof riskParams, val: string) => {
    const numericVal = val.replace(/[^\d.]/g, '')
    setRiskParams(p => ({ ...p, [key]: numericVal }))
  }

  const handleSave = async () => {
    if (!selectedVaultPda) {
      toast.error('No vault selected for editing.')
      return
    }

    setLoading(true)
    try {
      const maxTradeSizePct = clampPct(parseFloat(riskParams.maxTradeSizePct) || 5)
      const maxLossPct = clampPct(parseFloat(riskParams.maxLossPct) || 10)
      const maxDrawdownPct =
        clampPct(parseFloat(riskParams.maxDrawdownPct) || 20)

      await updateCopierRiskParams(selectedVaultPda, {
        maxLossPct,
        maxTradeSizePct,
        maxDrawdownPct,
      })
      
      // NOTE: We intentionally do NOT update the global defaultRiskStore here.
      // Editing a specific vault's risk params should NOT overwrite the user's
      // global defaults. The Settings → Trading page is the only place that
      // should write to defaultRiskStore.

      toast.success('Risk parameters updated successfully!')
      setEditRiskvisible(false)
    } catch (e) {
      console.error(e)
      toast.error('Failed to update risk parameters.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <AnimatePresence>
        {editRiskvisible && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setEditRiskvisible(false)}
              className='fixed inset-0 bg-black/80 backdrop-blur-sm z-[90]'
            />

            {/* Modal */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className='fixed inset-0 flex justify-center items-center z-[100] p-4'
            >
              <motion.div
                onClick={e => e.stopPropagation()}
                className='w-full max-w-[600px] bg-[#0d1f1f] rounded-2xl border border-[#1c3535] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] side'
              >
                {/* Header */}
                <div className='flex justify-between items-center px-6 py-5 border-b border-[#1c3535]'>
                  <h2 className='text-white text-lg font-bold tracking-tight'>
                    Edit Risk Parameters
                  </h2>
                  <button 
                    onClick={() => setEditRiskvisible(false)}
                    className='text-gray-400 hover:text-white transition-colors'
                  >
                    <FiX size={20} />
                  </button>
                </div>
                
                {/* Content */}
                <div className='flex-1 overflow-y-auto p-6 space-y-6'>
                  {/* Risk Badge & Analysis */}
                  <div className='space-y-4'>
                    <div className='flex items-center justify-between'>
                      <div className='flex items-center gap-2 text-xs font-bold text-[#B0E4DD80] uppercase tracking-wider'>
                        <FiInfo />
                        Risk Status Analysis
                      </div>
                      <div className='text-xs font-black'>
                        {getRiskBadge(riskAnalysis.level)}
                      </div>
                    </div>

                    {riskAnalysis.reasons.length > 0 && (
                      <div className={`p-3 rounded-lg text-[11px] space-y-1 border ${
                        riskAnalysis.level === 'safe' ? 'bg-green-900/10 border-green-900/30 text-green-400' :
                        riskAnalysis.level === 'warning' ? 'bg-yellow-900/10 border-yellow-900/30 text-yellow-400' :
                        'bg-red-900/10 border-red-900/30 text-red-400'
                      }`}>
                        {riskAnalysis.reasons.map((reason, i) => (
                          <p key={i} className='flex items-start gap-1'>
                            <span>•</span> {reason}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Primary Inputs */}
                  <div className='grid grid-cols-1 md:grid-cols-2 gap-6'>
                    <Input 
                      label='Max Vault Drawdown (% of vault)' 
                      value={riskParams.maxDrawdownPct}
                      onChange={(v) => handleParamChange('maxDrawdownPct', v)}
                      info='Hard stop when your vault equity drops by this % from its high.'
                    />
                    <Input 
                      label='Max Trade Size (% of vault)' 
                      value={riskParams.maxTradeSizePct}
                      onChange={(v) => handleParamChange('maxTradeSizePct', v)}
                      info='Maximum % of vault equity per single copied trade.'
                    />
                    <Input 
                      label='Max Entry Slippage (%)' 
                      value={riskParams.maxEntrySlippage}
                      onChange={(v) => handleParamChange('maxEntrySlippage', v)}
                      info='Maximum price slippage allowed for trade entry.'
                    />
                    <Input 
                      label='Max Loss Per Trade (% of vault)' 
                      value={riskParams.maxLossPct}
                      onChange={(v) => handleParamChange('maxLossPct', v)}
                      info='Auto-close a trade if it loses this % of vault equity.'
                    />
                  </div>

                  {/* Optional Parameters */}
                  <OptionalProfitParameters 
                    takeProfitPct={riskParams.takeProfitPct}
                    setTakeProfitPct={(v) => handleParamChange('takeProfitPct', v)}
                    stopLossOverridePct={riskParams.maxLossPct} // Using maxLossPct as stop loss override for now
                    setStopLossOverridePct={(v) => handleParamChange('maxLossPct', v)}
                  />
                </div>

                {/* Footer */}
                <div className='p-6 border-t border-[#1c3535] bg-[#0a1a1a] flex justify-between items-center gap-4'>
                  <button
                    onClick={() => setEditRiskvisible(false)}
                    className='text-white text-sm font-medium hover:text-gray-300 transition-colors px-4'
                  >
                    Cancel
                  </button>
                  <PrimaryButton
                    label={riskAnalysis.level === 'blocked' ? 'FIX RISK SETTINGS' : 'PROCEED'}
                    onClick={handleSave}
                    disabled={riskAnalysis.level === 'blocked'}
                    loading={loading}
                  />
                </div>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}