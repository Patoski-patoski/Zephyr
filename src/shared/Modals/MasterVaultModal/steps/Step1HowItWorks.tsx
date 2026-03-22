import React from 'react'
import { motion } from 'framer-motion'
import { FiPlay, FiUsers, FiAlertTriangle } from 'react-icons/fi'
import { RiExchangeDollarLine } from 'react-icons/ri'

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Props {
  onNext: () => void
  onBack: () => void
}

// ─── CONSTANTS ────────────────────────────────────────────────────────────────

const FEATURES = [
  {
    icon: <FiPlay />,
    title: 'Execute Trades',
    desc: 'All trades are executed through your Master Execution Vault. Every transaction is recorded on-chain for full transparency.'
  },
  {
    icon: <FiUsers />,
    title: 'Copiers Follow Automatically',
    desc: 'Copier vaults automatically replicate trades based on their risk parameters. They control their own position sizing and stop-loss settings.'
  },
  {
    icon: <RiExchangeDollarLine />,
    title: 'Earn Performance Fees',
    desc: 'Traders earn a share of profits generated for copiers. Fees are automatically calculated and distributed through smart contracts.'
  }
]

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div className='flex items-center gap-2 mb-5'>
    <div className='flex gap-1.5'>
      {[true, false, false, false, false].map((active, i) => (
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
      STEP 1 OF 5
    </span>
  </div>
)

const IconBox = ({ children }: { children: React.ReactNode }) => (
  <div className='w-11 h-11 rounded-[10px] bg-[#0d2620] border border-[#1a3d36] flex items-center justify-center shrink-0 text-[#00d4a8] text-[18px]'>
    {children}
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

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const Step1HowItWorks: React.FC<Props> = ({ onNext, onBack }) => (
  <motion.div
    initial={{ opacity: 0, x: 30 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -30 }}
    transition={{ duration: 0.3, ease: 'easeInOut' }}
  >
    <StepIndicator />

    <h1
      className='font-extrabold text-[clamp(20px,4vw,26px)] text-white mb-6 leading-tight'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      How Master Trading Works
    </h1>

    {/* Feature list */}
    <div className='flex flex-col gap-5 mb-5'>
      {FEATURES.map((f, i) => (
        <motion.div
          key={f.title}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 + i * 0.1, duration: 0.35 }}
          className='flex gap-3.5 items-start'
        >
          <IconBox>{f.icon}</IconBox>
          <div>
            <p
              className='font-bold text-[14px] text-white mb-[5px]'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              {f.title}
            </p>
            <p
              className='text-[13px] text-[#a8c4be] leading-[1.55] m-0'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              {f.desc}
            </p>
          </div>
        </motion.div>
      ))}
    </div>

    {/* Risk disclaimer */}
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.45 }}
      className='bg-[#1c160a] border border-[#5c3a08] rounded-[10px] px-3.5 py-3 flex gap-2.5 items-start mb-6'
    >
      <FiAlertTriangle className='text-[#e07b20] text-[14px] mt-[2px] shrink-0' />
      <p
        className='text-[12px] leading-[1.5] text-[#b06818] m-0'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        <span className='font-bold text-[#e07b20]'>Risk Disclaimer: </span>
        Trading involves risk. Performance is not guaranteed. Past results do
        not indicate future returns.
      </p>
    </motion.div>

    {/* Actions */}
    <div className='flex gap-3'>
      <BackButton onClick={onBack} />
      <PrimaryButton onClick={onNext} label='CONTINUE' />
    </div>
  </motion.div>
)

export default Step1HowItWorks
