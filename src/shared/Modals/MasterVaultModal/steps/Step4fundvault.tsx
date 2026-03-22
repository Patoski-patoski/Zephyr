import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { FiArrowRight } from 'react-icons/fi'
import { BsWallet2 } from 'react-icons/bs'
import { MdOutlineAccountBalanceWallet } from 'react-icons/md'

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Props {
  onNext: () => void
  onBack: () => void
}

// ─── CONSTANTS ────────────────────────────────────────────────────────────────

const WALLET_BALANCE = 42.5
const SOL_USD_RATE = 148.32

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div className='flex items-center gap-2 mb-5'>
    <div className='flex gap-1.5'>
      {[true, true, true, true, false].map((active, i) => (
        <div
          key={i}
          className={`h-[3px] rounded-sm ${
            active ? 'w-7 bg-[#00d4a8]' : 'w-5 bg-[#1e3530]'
          }`}
        />
      ))}
    </div>
    <span
      className='text-[11px] text-[#8ba8a2] tracking-[0.08em] font-medium ml-1.5'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      STEP 4 OF 5
    </span>
  </div>
)

const BackButton = ({ onClick }: { onClick: () => void }) => (
  <motion.button
    whileHover={{ scale: 1.02 }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    className='flex-1 py-[14px] bg-transparent border border-[#1a3530] rounded-[10px] text-[#8ba8a2] font-bold text-[13px] tracking-[0.1em] cursor-pointer'
    style={{ fontFamily: "'DM Sans', sans-serif" }}
  >
    BACK
  </motion.button>
)

const PrimaryButton = ({
  onClick,
  label
}: {
  onClick: () => void
  label: string
}) => (
  <motion.button
    whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    className='flex-[1.8] py-[14px] bg-gradient-to-br from-[#00d4a8] to-[#00c49a] border-none rounded-[10px] text-[#071a16] font-extrabold text-[13px] tracking-[0.1em] cursor-pointer'
    style={{ fontFamily: "'DM Sans', sans-serif" }}
  >
    {label}
  </motion.button>
)

const SolIcon = () => (
  <div className='w-9 h-9 rounded-full bg-[#0d3028] border-[1.5px] border-[#1a4a3a] flex items-center justify-center shrink-0'>
    <span
      className='text-[15px] text-[#00d4a8] font-bold'
      style={{ fontFamily: 'system-ui' }}
    >
      ◎
    </span>
  </div>
)

const TransferDiagram = () => (
  <div className='flex items-center justify-center gap-3 py-4'>
    {/* Wallet node */}
    <div className='flex flex-col items-center gap-1.5'>
      <div className='w-11 h-11 rounded-full bg-[#0c1f1c] border-[1.5px] border-[#1e3530] flex items-center justify-center'>
        <BsWallet2 className='text-[#8ba8a2] text-[18px]' />
      </div>
      <span
        className='text-[10px] font-semibold tracking-[0.08em] text-[#8ba8a2]'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        WALLET
      </span>
    </div>

    {/* Arrow */}
    <FiArrowRight className='text-[#8ba8a2] text-[16px] mb-[18px]' />

    {/* Vault node */}
    <div className='flex flex-col items-center gap-1.5'>
      <div className='w-11 h-11 rounded-full bg-[#0d2e28] border-[1.5px] border-[#00d4a8]/30 flex items-center justify-center'>
        <MdOutlineAccountBalanceWallet className='text-[#00d4a8] text-[20px]' />
      </div>
      <span
        className='text-[10px] font-semibold tracking-[0.08em] text-[#8ba8a2]'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        VAULT
      </span>
    </div>
  </div>
)

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const Step4FundVault: React.FC<Props> = ({ onNext, onBack }) => {
  const [amount, setAmount] = useState('')

  const numericAmount = parseFloat(amount) || 0
  const usdValue = (numericAmount * SOL_USD_RATE).toFixed(2)

  const handleMax = () => setAmount(WALLET_BALANCE.toString())

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    if (val === '' || /^\d*\.?\d*$/.test(val)) setAmount(val)
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -30 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
    >
      <StepIndicator />

      <h1
        className='font-extrabold text-[clamp(20px,4vw,26px)] text-white mb-1.5 leading-tight'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        Fund Your Trading Vault
      </h1>
      <p
        className='text-[13px] text-[#8ba8a2] mb-[22px]'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        Deposit funds to start executing trades from your vault.
      </p>

      {/* Balance cards */}
      <div className='grid grid-cols-2 gap-2.5 mb-[22px]'>
        {/* Wallet Balance */}
        <div className='bg-[#0d2420] border border-[#1a3d34] rounded-xl px-4 py-3.5'>
          <div className='flex items-center gap-1.5 mb-2'>
            <BsWallet2 className='text-[#8ba8a2] text-[12px]' />
            <span
              className='text-[10px] font-semibold tracking-[0.08em] text-[#8ba8a2]'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              WALLET BALANCE
            </span>
          </div>
          <p
            className='text-[20px] font-extrabold text-white m-0 leading-none'
            style={{ fontFamily: "'DM Sans', sans-serif" }}
          >
            {WALLET_BALANCE} <span className='text-[14px] font-bold'>SOL</span>
          </p>
        </div>

        {/* Vault Balance */}
        <div className='bg-[#0d2420] border border-[#1a3d34] rounded-xl px-4 py-3.5'>
          <div className='flex items-center gap-1.5 mb-2'>
            <MdOutlineAccountBalanceWallet className='text-[#8ba8a2] text-[12px]' />
            <span
              className='text-[10px] font-semibold tracking-[0.08em] text-[#8ba8a2]'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              VAULT BALANCE
            </span>
          </div>
          <p
            className='text-[20px] font-extrabold text-white m-0 leading-none'
            style={{ fontFamily: "'DM Sans', sans-serif" }}
          >
            0 <span className='text-[14px] font-bold'>SOL</span>
          </p>
        </div>
      </div>

      {/* Deposit Amount */}
      <div className='mb-1.5'>
        <p
          className='font-bold text-[13px] text-white mb-2.5'
          style={{ fontFamily: "'DM Sans', sans-serif" }}
        >
          Deposit Amount
        </p>

        {/* Token selector row */}
        <div className='bg-[#0c1f1c] border border-[#1e3530] border-b-0 rounded-t-xl px-3.5 py-3 flex items-center gap-2.5'>
          <SolIcon />
          <div>
            <p
              className='font-bold text-[13px] text-white m-0'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              SOL
            </p>
            <p
              className='text-[11px] text-[#8ba8a2] m-0'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              Solana
            </p>
          </div>
        </div>

        {/* Amount input row */}
        <div className='bg-[#0c1f1c] border border-[#1e3530] border-t  rounded-b-xl px-3.5 py-3'>
          <div className='flex items-center justify-between mb-1'>
            <input
              type='text'
              inputMode='decimal'
              placeholder='0.0'
              value={amount}
              onChange={handleAmountChange}
              className={`bg-transparent border-none outline-none text-[22px] font-bold w-full p-0 ${
                amount ? 'text-white' : 'text-[#8ba8a2]'
              } placeholder:text-[#8ba8a2]`}
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            />
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleMax}
              className='bg-[#00d4a8]/10 border border-[#00d4a8]/25 rounded-md px-2.5 py-1 text-[11px] font-bold text-[#00d4a8] cursor-pointer shrink-0 tracking-[0.06em]'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              MAX
            </motion.button>
          </div>
          <p
            className='text-[12px] text-[#8ba8a2] m-0'
            style={{ fontFamily: "'DM Sans', sans-serif" }}
          >
            ≈ ${usdValue} USD
          </p>
        </div>
      </div>

      {/* Transfer diagram */}
      <TransferDiagram />

      {/* Actions */}
      <div className='flex gap-3 mt-2'>
        <BackButton onClick={onBack} />
        <PrimaryButton onClick={onNext} label='DEPOSIT FUNDS' />
      </div>
    </motion.div>
  )
}

export default Step4FundVault
