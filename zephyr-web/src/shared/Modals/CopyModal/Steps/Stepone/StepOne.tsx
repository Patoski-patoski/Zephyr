import type { Dispatch, SetStateAction } from 'react'
import { useMemo } from 'react'
import { FaArrowRight } from 'react-icons/fa'
import { FiXCircle } from 'react-icons/fi'

import FooterButtons from '../../Components/FooterButtons'
import Input from '../../Components/Input'
import { useWallet } from '@solana/wallet-adapter-react'
import { useGeneralContext } from '../../../../../Context/GeneralContext'
import OptionalProfitParameters from './Component/OptionalProfitParameters'
import { useDefaultRiskStore } from '../../../../../features/dashboard/dashboardComponents/sidenavPages/Settings/stores/defaultRiskStore'

// 1. Define the specific shape of your Vault form
export interface VaultFormData {
  maxVaultDrawdown: string;
  maxTradeSize: string;
  maxEntrySlippage: string;
  // This index signature allows OptionalProfitParameters to add dynamic keys
  [key: string]: string; 
}

// 2. Define the Props with proper React types
type StepOneProps = {
  onNext: () => void
  form: VaultFormData
  setForm: Dispatch<SetStateAction<VaultFormData>>
}

export const StepOne = ({ onNext, form, setForm }: StepOneProps) => {
  const { selectedTrader, closeVaultFlow, setWalletModal } = useGeneralContext()
  const { connected, publicKey } = useWallet()
  const { maxDrawdownPct, maxTradeSizePct, slippagePct } = useDefaultRiskStore()

  // Check if user is attempting to copy themselves - check both possible wallet sources
  const isSelfCopy = useMemo(() => {
    if (!publicKey || !selectedTrader) return false
    const traderWallet = (selectedTrader as unknown as { masterWallet?: string }).masterWallet 
      || (selectedTrader as unknown as { address?: string }).address
    if (!traderWallet) return false
    return publicKey.toBase58() === traderWallet
  }, [publicKey, selectedTrader])

  // 3. Use the functional update pattern (prev => ...) to avoid stale state bugs
  const handleInputChange = (key: keyof VaultFormData | string, value: string) => {
    setForm((prev) => ({ 
      ...prev, 
      [key]: value 
    }))
  }

  return (
    <div className='pb-4 px-6'>
      <div className='flex flex-col gap-2 mt-5'>
        {/* Trader Profile Section */}
        {(() => {
          // Handle both Trader types (from leaderboard and from traders API)
          const traderAny = selectedTrader as unknown as { 
            metrics?: { pnlUsd?: number; winRatePct?: number; maxDrawdownPct?: number }
          }
          const metrics = traderAny?.metrics
          
          const displayPnl = selectedTrader?.pnl ?? (metrics?.pnlUsd != null ? `${metrics.pnlUsd >= 0 ? '+' : ''}${metrics.pnlUsd.toFixed(1)}` : '0.0')
          const displayWinRate = selectedTrader?.winRate ?? (metrics?.winRatePct != null ? metrics.winRatePct.toFixed(1) : '0.0')
          const displayDrawdown = selectedTrader?.drawdown ?? (metrics?.maxDrawdownPct != null ? `-${metrics.maxDrawdownPct.toFixed(1)}` : '0.0')
          
          return (
            <div className='w-full rounded-lg border-[1px] border-[#1c3535] p-3 flex justify-between items-center flex-col md:flex-row gap-5 md:gap-0'>
              <div className='flex gap-2 w-full md:w-auto '>
                <span
                  className='h-[48px] w-[48px] rounded-full bg-cover bg-center'
                  style={{ backgroundImage: `url(${selectedTrader?.image})` }}
                ></span>
                <div>
                  <div className='flex items-center gap-2'>
                    <p className='text-[18px] font-[700] text-white'>
                      {selectedTrader?.name}
                    </p>
                    <span className='text-[8px] font-[400] leading-[15px] tracking-[0.5px] uppercase bg-ins border border-[#482174] text-[#D8B4FE] px-1 rounded-sm'>
                      {selectedTrader?.tiers || 'Standard'}
                    </span>
                  </div>
                  <p className='font-[400] text-[10px] leading-4 text-[#F3F3F3]'>
                    Strategy: {selectedTrader?.sol || 'High-Freq Solana DEX'}
                  </p>
                </div>
              </div>
              
              <div className='flex gap-5 md:gap-3 items-center w-full md:w-auto'>
                <div className='flex flex-col gap-2'>
                  <p className='dd'>30D PnL</p>
                  <p className={`numm ${parseFloat(displayPnl) >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                    {displayPnl}%
                  </p>
                </div>
                <div className='flex flex-col gap-2'>
                  <p className='dd'>Win Rate</p>
                  <p className='numm text-white'>{displayWinRate}%</p>
                </div>
                <div className='flex flex-col gap-2'>
                  <p className='dd'>Max DD</p>
                  <p className='numm text-[#EF4444]'>{displayDrawdown}%</p>
                </div>
              </div>
            </div>
          )
        })()}

        <div className='flex gap-2 items-center mt-6'>
          <span
            className='h-[16px] w-[16px] bg-center bg-cover inline-block'
            style={{ backgroundImage: `url("/images/sheild.svg")` }}
          ></span>
          <p className='text-white font-[400] leading-[20px] text-[14px]'>
            Required Risk Parameters
          </p>
        </div>

{/* Form Inputs Section */}
        <div className='grid grid-col-1 md:grid-cols-2 gap-6 mt-2'>
          <Input
            label='Max Vault Drawdown (% of vault)'
            placeholder={maxDrawdownPct}
            info='Hard stop when your vault equity drops by this % from its high.'
            value={form.maxVaultDrawdown}
            onChange={(e) => handleInputChange('maxVaultDrawdown', e.target.value)}
          />
          <Input
            label='Max Trade Size (% of vault)'
            placeholder={maxTradeSizePct}
            info='Maximum % of your vault equity per single copied trade.'
            value={form.maxTradeSize}
            onChange={(e) => handleInputChange('maxTradeSize', e.target.value)}
          />
          <Input 
            label='Max Entry Slippage (%)' 
            placeholder={slippagePct}
            info='Recommended: 0.5% for conservative risk profile.'
            value={form.maxEntrySlippage}
            onChange={(e) => handleInputChange('maxEntrySlippage', e.target.value)}
          />
        </div>

        {/* Self-Copy Error Display */}
        {isSelfCopy && (
          <div className='p-4 rounded-lg bg-red-900/30 border border-red-500/50 text-red-400'>
            <div className='flex items-center gap-2 font-bold'>
              <FiXCircle />
              <span>Cannot Copy Yourself</span>
            </div>
            <p className='text-[10px] mt-1'>
              You cannot copy your own vault. Please select a different master trader to copy.
            </p>
          </div>
        )}

        {/* 4. Pass the type-safe props down */}
        <OptionalProfitParameters 
          form={form} 
          setForm={setForm} 
        />
      </div>

      {/* Footer Actions */}
      <div className='flex justify-between items-center mt-20 md:mt-24 lg:mt-20 flex-col md:flex-row gap-4 md:gap-0'>
        <p className='text-[12px] text-white font-[400] w-full md:w-auto'>
          Non-custodial smart contract.
        </p>
        <div className='flex items-center gap-6 w-full md:w-auto justify-between md:justify-start'>
          <span
            onClick={closeVaultFlow}
            className='text-[14px] font-[500] text-white cursor-pointer'
          >
            Cancel
          </span>
          <FooterButtons
            onNext={() => {
              if (isSelfCopy) {
                return
              }
              onNext()
            }}
            nextLabel='Create Vault'
            icon={<FaArrowRight />}
            disabled={isSelfCopy}
          />
        </div>
      </div>

      {/* Wallet Status */}
      <div className='flex justify-center items-center mt-4'>
        <div className='text-[12px] font-[400] text-[#F3F3F3] text-center p-2 border border-gray-500 rounded-md flex items-center gap-3'>
          <span
            className='h-[12px] w-[12px] bg-center bg-cover'
            style={{ backgroundImage: `url("/images/wallet.svg")` }}
          ></span>
          {connected ? (
            <span>Wallet Connected</span>
          ) : (
            <span
              className='cursor-pointer'
              onClick={() => setWalletModal(true)}
            >
              Connect Wallet
            </span>
          )}
        </div>
      </div>
    </div>
  )
}