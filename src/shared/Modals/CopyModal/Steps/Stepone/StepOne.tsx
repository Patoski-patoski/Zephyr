import { FaArrowRight } from 'react-icons/fa'

import FooterButtons from '../../Components/FooterButtons'
import Input from '../../Components/Input'
import { useWallet } from '@solana/wallet-adapter-react'
import { useGeneralContext } from '../../../../../Context/GeneralContext'
import OptionalProfitParameters from './Component/OptionalProfitParameters'

type StepOneProps = {
  onNext: () => void
  form: {
    maxVaultDrawdown: string
    maxTradeSize: string
    maxEntrySlippage: string
    takeProfitTriggerBps: string
    stopLossTriggerBps: string
    [key: string]: string
  }
  setForm: (form: StepOneProps['form'] | ((prev: StepOneProps['form']) => StepOneProps['form'])) => void
}

export const StepOne = ({ onNext, form, setForm }: StepOneProps) => {
  const { selectedTrader, closeVaultFlow, setWalletModal } = useGeneralContext()
  const { connected } = useWallet()

  const handleInputChange = (key: string, value: string) => {
    setForm({ ...form, [key]: value })
  }

  // Update the setForm call to merge with existing form data:

// const handleProfitChange = (key: string, value: string) => {
//   setForm((prev) => ({ ...prev, [key]: value }))
// }

  return (
    <div className='pb-4 px-6'>
      <div className='   flex flex-col gap-2 mt-5'>
        {/* section1 rounded edge */}
        <div className='w-full rounded-lg border-[1px] border-[#1c3535] p-3 flex justify-between items-center flex-col md:flex-row gap-5 md:gap-0'>
          {/* left side */}
          <div className='flex justify-between gap-2 w-full md:w-auto'>
            <span
              className='h-[48px] w-[48px]  rounded-full bg-cover bg-center'
              style={{ backgroundImage: `url(${selectedTrader?.image})` }}
            ></span>
            <div>
              <div className='flex items-center gap-2'>
                <p className='text-[18px] font-[700] text-white'>
                  {selectedTrader?.name}
                </p>
                <span className='text-[8px] font-[400] leading-[15px] tracking-[0.5px] uppercase bg-ins border border-[#482174] text-[#D8B4FE]  px-1 rounded-sm'>
                  Institutional
                </span>
              </div>
              <p className='font-[400] text-[10px] leading-4 text-[#F3F3F3]'>
                Strategy: High-Freq Solana DEX
              </p>
            </div>
          </div>
          {/* right side */}
          <div className='flex gap-5 md:gap-3 items-center w-full md:w-auto'>
            <div className='flex flex-col gap-2'>
              <p className='dd'>30D PnL</p>
              <p className='numm text-[#10B981]'>+142.5%</p>
            </div>
            <div className='flex flex-col gap-2'>
              <p className='dd'>Win Rate</p>
              <p className='numm text-white'>78.4%</p>
            </div>
            <div className='flex flex-col gap-2'>
              <p className='dd'>Max DD</p>
              <p className='numm text-[#EF4444]'>-12.2%</p>
            </div>
          </div>
        </div>
        <div className='flex gap-2 items-center mt-6'>
          <span
            className='h-[16px] w-[16px] bg-center bg-cover inline-block'
            style={{ backgroundImage: `url("/images/sheild.svg")` }}
          ></span>
          <p className='text-white   font-[400] leading-[20px]  text-[14px]'>
            Required Risk Parameters
          </p>
        </div>

        <div className='grid grid-col-1 md:grid-cols-2 gap-6 mt-2'>
          <div className='flex flex-col'>
            <Input
              label='Max Vault Drawdown'
              placeholder='20'
              info='Hard stop if your vault equity drops by this amount.'
              value={form.maxVaultDrawdown}
              onChange={(e) => handleInputChange('maxVaultDrawdown', e.target.value)}
            />
          </div>
          <div>
            <Input
              label='Max Trade Size'
              placeholder='5'
              info='Recommended: 2-5% for conservative risk profile.'
              value={form.maxTradeSize}
              onChange={(e) => handleInputChange('maxTradeSize', e.target.value)}
            />
          </div>
          <div>
            <Input 
              label='Max Entry Slippage' 
              placeholder='0.5' 
              info='' 
              value={form.maxEntrySlippage}
              onChange={(e) => handleInputChange('maxEntrySlippage', e.target.value)}
            />
          </div>

          <div className='flex items-center gap-2 rounded-md border border-[#EAB308] md:h-[41px] mt-0 md:mt-[1.2rem] bg-mod px-3 py-2 h-auto '>
            <span>⚠️</span>
            <p className='text-[10px] font-[400] text-[#EAB308]'>
              Setting slippage too low may cause missed trades on volatile
              pairs.
            </p>
          </div>
        </div>

        <OptionalProfitParameters 
          form={form} 
          setForm={(profitForm) => setForm((prev) => ({ ...prev, ...profitForm }))} 
        />
      </div>
      <div className=' flex justify-between items-center mt-20 md:mt-24 lg:mt-20 flex-col md:flex-row gap-4 md:gap-0 '>
      
        <div className='flex flex-col gap-1 w-full md:w-auto'>
          <p className='text-[12px] text-white font-[400]'>
            Non-custodial smart contract.
          </p>
        </div>
        <div className='flex  items-center gap-6 w-full md:w-auto justify-between md:justify-start'>
          <span
            onClick={closeVaultFlow}
            className='text-[14px] font-[500] text-white cursor-pointer'
          >
            Cancel
          </span>
          <FooterButtons
            onNext={onNext}
            nextLabel='Create Vault'
            icon={<FaArrowRight />}
          />
        </div>
      </div>

      <div className='flex justify-center items-center mt-4'>
        <div className=' text-[12px] font-[400] text-[#F3F3F3] text-center  p-2 border border-gray-500 rounded-md flex items-center gap-3'>
          <span
            className='h-[12px] w-[12px] bg-center bg-cover'
            style={{
              backgroundImage: `url("/images/wallet.svg")`
            }}
          ></span>
          {connected ? (
            <>
              <span className='cursor-pointer'>Wallet Connected</span>
            </>
          ) : (
            <span
              className='cursor-pointer'
              onClick={() => {
                // closeVaultFlow()
                setWalletModal(true)
              }}
            >
              Connect Wallet
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
