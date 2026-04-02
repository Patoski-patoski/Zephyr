import { Link } from 'react-router-dom'
import { useState } from 'react'
import { FiAlertTriangle } from 'react-icons/fi'

import Card from '../Components/Card'
import FooterButtons from '../Components/FooterButtons'
import { IoFingerPrintSharp } from 'react-icons/io5'
import { useWallet } from '@solana/wallet-adapter-react'
import { useGeneralContext } from '../../../../Context/GeneralContext'
import { useCopierVault } from '../../../../features/master/useCopierVault'

type StepTwoProps = {
  onBack: () => void
  onNext: () => void
  form: any
  setForm: (form: any) => void
}

export const StepTwo = ({ onBack, onNext, form, setForm }: StepTwoProps) => {
  const { connected } = useWallet()
  const { selectedTrader } = useGeneralContext()
  const { createCopierVault, loading, error } = useCopierVault()
  const [localError, setLocalError] = useState<string | null>(null)

  const handleConfirm = async () => {
    if (!selectedTrader || !selectedTrader.vaultAddress) {
      setLocalError('No master trader selected')
      return
    }

    try {
      setLocalError(null)
      const res = await createCopierVault({
        masterVault: selectedTrader.vaultAddress,
        maxLossPct: parseInt(form.stopLossTriggerBps) || 20,
        maxTradeSizePct: parseInt(form.maxTradeSize) || 5,
        maxDrawdownPct: parseInt(form.maxVaultDrawdown) || 20,
        stopLossTriggerBps: (parseInt(form.stopLossTriggerBps) || 20) * 100,
        stopLossSellBps: (parseInt(form.stopLossTriggerBps) || 20) * 100,
        dailyLossLimitBps: (parseInt(form.maxVaultDrawdown) || 20) * 100,
      })

      if (res && res.vault) {
        setForm((prev: any) => ({ ...prev, vaultPda: res.vault.vaultPda }))
        onNext()
      }
    } catch (err: any) {
      console.error('Failed to create copier vault:', err)
      setLocalError(err.message || 'Failed to create vault')
    }
  }

  return (
    <div className='pb-4 px-6'>
      <p className='font-inter mt-6 text-[#F3F3F3] text-[12px] font-[600] leading-[16px] tracking-[0.6px] uppercase'>
        Selected Master Trader
      </p>
      <div className=' mt-2 w-full rounded-lg border-[1px] border-[#1c3535] p-3 flex justify-between items-center flex-col md:flex-row gap-5 md:gap-0 text-gray-300 '>
        {/* left side */}
        <div className='flex justify-between gap-2 w-full md:w-auto'>
          <span
            className='h-[48px] w-[48px]  rounded-full bg-cover bg-center'
            style={{ backgroundImage: `url(${selectedTrader?.image})` }}
          ></span>
          <div>
            <div className='flex items-center gap-2'>
              <p className='text-[18px] font-[700] leading-[28px] font-[Inter]'>
                {selectedTrader?.name}
              </p>
              <span className='text-[8px] font-[400] leading-[15px] tracking-[0.5px] uppercase bg-ins border border-[#482174] text-[#D8B4FE]  px-1 rounded-sm'>
                Institutional
              </span>
            </div>
            <p className='font-[400] text-[10px] leading-4 text-[#B0E4DD80]'>
              Strategy: High-Freq Solana DEX
            </p>
          </div>
        </div>
        {/* right side */}
        <div className='flex gap-5 md:gap-3 items-center w-full md:w-auto'>
          <div className='flex flex-col gap-2'>
            <p className='dd'>30D PnL</p>
            <p className='numm text-white'>{selectedTrader?.pnl || '+142.5%'}</p>
          </div>
        </div>
      </div>

      <p className='text-[#6B7280] text-[12px] font-[600] mt-5 uppercase leading-[16px] tracking-[0.6px]'>
        Vault Configuration
      </p>
      <div className='space-y-6 mt-2 '>
        <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
          <Card label='Allocation Limit' value='25.00 SOL' />
          <Card label='Max Drawdown Stop' value={`-${form.maxVaultDrawdown}%`} />
          <Card label='Profit Take' value={form.takeProfitTriggerBps ? `+${form.takeProfitTriggerBps}%` : 'N/A'} />
          <Card label='Slippage Tolerance' value={`${form.maxEntrySlippage}%`} />
        </div>

        {(error || localError) && (
          <div className="bg-red-900/20 border border-red-500/50 p-4 rounded-lg flex flex-col gap-2">
            <div className="flex items-center gap-2 text-red-400 font-bold text-[11px]">
              <FiAlertTriangle /> ERROR: MASTER VAULT NOT FOUND
            </div>
            <p className="text-red-200 text-[11px] leading-relaxed">
              The vault address <strong>{selectedTrader?.vaultAddress}</strong> does not exist on Devnet. 
              The trader must create their Master Vault before you can copy them.
            </p>
            <a 
              href={`https://explorer.solana.com/address/${selectedTrader?.vaultAddress}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
              className="text-teal-400 text-[10px] uppercase font-bold hover:underline mt-1"
            >
              Verify on Solana Explorer ↗
            </a>
          </div>
        )}

        <div className='bg-yellow-500/10 border mt-5 border-yellow-500/20 p-4 rounded-lg text-sm text-yellow-400 flex gap-3 flex-col md:flex-row items-center md:items-start'>
          <span
            className='h-[26px] w-[30px] bg-center bg-cover inline-block '
            style={{ backgroundImage: `url("/images/sheild.svg")` }}
          ></span>
          <div className='text-[#EAB308]'>
            <p className='text-[14px] font-[500]'>
              Non-Custodial Initialization
            </p>
            <p className='text-[12px] font-[500]'>
              This transaction initializes your CopierVault smart contract
              on-chain. You remain the sole owner of the vault keys. Zephyr
              protocol cannot withdraw your funds{' '}
              <Link to={'/'} className="underline">Learn more about our security model.</Link>
            </p>
          </div>
        </div>
      </div>
      <div className='mt-5 flex flex-col gap-8 md:gap-3'>
        <div className='flex justify-between flex-col md:flex-row gap-1 md:gap-0'>
          <p className='text-[12px] font-[400] text-[#F3F3F3]'>
            Network Fee Estimate:~0.00005 SOL
          </p>
          <div className='flex gap-2 items-center'>
            {connected ? (
              <div className='flex items-center gap-2'>
                <p className='h-[8px] w-[8px] rounded-full animate-pulse bg-[#22C55E]'></p>
                <p className='text-[12px] font-[400] text-[#F3F3F3]'>
                  Wallet Connected
                </p>
              </div>
            ) : (
              <p className='text-[12px] font-[400] text-[#F3F3F3]'>
                Wallet Not Connected
              </p>
            )}
          </div>
        </div>
        <FooterButtons
          onBack={onBack}
          onNext={handleConfirm}
          nextLabel={loading ? 'Processing...' : 'Confirm & Create Vault'}
        />
      </div>

      <div className='flex justify-center items-center gap-3 mt-4'>
        <span className=' inline-block '>
          <IoFingerPrintSharp className='h-[12px] w-[12px] text-[#F3F3F3]' />
        </span>
        <p className='text-[10px] font-[400] text-[#F3F3F3]'>
          Signature request will appear in your wallet
        </p>
      </div>
    </div>
  )
}
