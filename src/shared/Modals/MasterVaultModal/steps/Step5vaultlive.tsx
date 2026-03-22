import React from 'react'
import { motion } from 'framer-motion'
import { FiCheck, FiGrid } from 'react-icons/fi'
import { BsWallet2 } from 'react-icons/bs'
import { TbTrendingUp } from 'react-icons/tb'
import { RiFlashlightLine } from 'react-icons/ri'

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Props {
  onNext: () => void
  onBack: () => void
}

// ─── CONSTANTS ────────────────────────────────────────────────────────────────

const VAULT_ADDRESS = '7xWp...3aQ1'

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div className='flex items-center gap-2 mb-6'>
    <div className='flex gap-1.5'>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className='h-[3px] w-7 bg-[#00d4a8] rounded-sm' />
      ))}
    </div>
    <span
      className='text-[11px] text-[#8ba8a2] tracking-[0.08em] font-medium ml-1.5'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      STEP 5 OF 5
    </span>
  </div>
)

const SecondaryButton = ({
  onClick,
  label,
  icon
}: {
  onClick: () => void
  label: string
  icon: React.ReactNode
}) => (
  <motion.button
    whileHover={{ scale: 1.02 }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    className='flex-1 py-[13px] bg-transparent border border-[#1a3530] rounded-[10px] text-[#a8c4be] font-semibold text-[13px] cursor-pointer flex items-center justify-center gap-2'
    style={{ fontFamily: "'DM Sans', sans-serif" }}
  >
    {icon}
    {label}
  </motion.button>
)

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const Step5VaultLive: React.FC<Props> = ({ onNext }) => (
  <motion.div
    initial={{ opacity: 0, x: 30 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -30 }}
    transition={{ duration: 0.3, ease: 'easeInOut' }}
    className='text-center'
  >
    <StepIndicator />

    {/* Success icon */}
    <motion.div
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
      className='inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-[#00d4a8] to-[#00c49a] mb-5 shadow-[0_0_0_10px_rgba(0,212,168,0.09),0_0_0_20px_rgba(0,212,168,0.04)]'
    >
      <FiCheck className='text-[#071a16] text-[28px]' strokeWidth={3} />
    </motion.div>

    {/* Heading */}
    <motion.h1
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className='font-extrabold text-[clamp(22px,4vw,28px)] text-white mb-3.5 leading-[1.15]'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      Your Master Vault Is Live
    </motion.h1>

    {/* Subtitle */}
    <motion.p
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.25 }}
      className='text-[13.5px] text-[#a8c4be] leading-[1.6] mx-auto mb-6 max-w-[340px]'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      You are now registered as a{' '}
      <span className='text-[#00d4a8] font-bold'>Master Trader</span> on Zephyr.
      Your trades will now be tracked and can be copied by other users.
    </motion.p>

    {/* Vault card */}
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 }}
      className='bg-[#0c1f1c] border border-[#1e3530] rounded-[14px] px-[18px] py-4 flex items-center gap-3.5 mb-6 text-left'
    >
      <div className='w-12 h-12 rounded-xl bg-[#0d2e28] border-[1.5px] border-[#00d4a8]/25 flex items-center justify-center shrink-0'>
        <RiFlashlightLine className='text-[#00d4a8] text-[22px]' />
      </div>
      <div>
        <span
          className='text-[10px] font-semibold tracking-[0.1em] text-[#8ba8a2] block mb-1'
          style={{ fontFamily: "'DM Sans', sans-serif" }}
        >
          MASTER EXECUTION VAULT
        </span>
        <p
          className='text-[16px] font-extrabold text-white m-0 mb-[3px]'
          style={{ fontFamily: "'DM Sans', sans-serif" }}
        >
          {VAULT_ADDRESS}
        </p>
        <p
          className='text-[12px] text-[#8ba8a2] m-0'
          style={{ fontFamily: "'DM Sans', sans-serif" }}
        >
          Deployed on Solana Mainnet
        </p>
      </div>
    </motion.div>

    {/* Quick actions label */}
    <motion.p
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.35 }}
      className='text-[11px] font-semibold tracking-[0.1em] text-[#8ba8a2] mb-3'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      QUICK ACTIONS
    </motion.p>

    {/* Actions */}
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4 }}
    >
      {/* Primary CTA */}
      <motion.button
        whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
        whileTap={{ scale: 0.97 }}
        onClick={onNext}
        className='w-full py-[15px] bg-gradient-to-br from-[#00d4a8] to-[#00c49a] border-none rounded-xl text-[#071a16] font-extrabold text-[13px] tracking-[0.1em] cursor-pointer flex items-center justify-center gap-2.5 mb-2.5'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        <FiGrid className='text-[16px]' />
        GO TO TRADER DASHBOARD
      </motion.button>

      {/* Secondary actions */}
      <div className='flex gap-2.5 mb-[18px]'>
        <SecondaryButton
          onClick={() => {}}
          label='View Vault'
          icon={<BsWallet2 className='text-[14px]' />}
        />
        <SecondaryButton
          onClick={() => {}}
          label='Start Trading'
          icon={<TbTrendingUp className='text-[15px]' />}
        />
      </div>
    </motion.div>

    {/* Congratulations banner */}
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5 }}
      className='bg-[#1a1a08] border border-[#4a4208] rounded-[10px] px-3.5 py-3 text-left'
    >
      <p
        className='text-[12.5px] leading-[1.55] text-[#a89840] m-0'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        <span className='text-[14px] mr-1.5'>🎉</span>
        <span className='font-bold text-[#d4bc30]'>Congratulations! </span>
        You're all set to start trading and building your reputation on Zephyr.
      </p>
    </motion.div>
  </motion.div>
)

export default Step5VaultLive
