import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FiShield } from 'react-icons/fi'

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Props {
  onNext: () => void
  onBack: () => void
}

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div className='flex items-center gap-2 mb-5'>
    <div className='flex gap-1.5'>
      {[true, true, true, false, false].map((active, i) => (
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
      STEP 3 OF 5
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

const Spinner = ({
  size = 20,
  color = '#00d4a8'
}: {
  size?: number
  color?: string
}) => (
  <>
    <style>{`@keyframes mtf-spin { to { transform: rotate(360deg); } }`}</style>
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        border: `2px solid ${color}30`,
        borderTopColor: color,
        animation: 'mtf-spin 0.75s linear infinite',
        flexShrink: 0
      }}
    />
  </>
)

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const Step3CreateVault: React.FC<Props> = ({ onNext, onBack }) => {
  const [deploying, setDeploying] = useState(false)

  // Simulate on-chain deploy — auto-advance after 3s
  useEffect(() => {
    if (!deploying) return
    const timer = setTimeout(() => onNext(), 3000)
    return () => clearTimeout(timer)
  }, [deploying, onNext])

  const vaultRows = [
    {
      label: 'VAULT TYPE',
      value: 'Master Execution Vault',
      valueClass: 'text-white',
      icon: null
    },
    {
      label: 'NETWORK',
      value: 'Solana Mainnet',
      valueClass: 'text-white',
      icon: (
        <div className='w-5 h-5 rounded-full bg-gradient-to-br from-[#9945FF] to-[#14F195] shrink-0' />
      )
    },
    {
      label: 'STATUS',
      value: deploying ? 'Deploying vault on-chain...' : 'Ready to deploy',
      valueClass: deploying ? 'text-[#00d4a8]' : 'text-white',
      icon: deploying ? <Spinner size={14} /> : null
    }
  ]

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
        Create Your Master Execution Vault
      </h1>
      <p
        className='text-[13px] text-[#8ba8a2] mb-[26px]'
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        Your vault will be deployed on-chain and used to execute all trading
        activity.
      </p>

      {/* Vault info table */}
      <div className='bg-[#0c1f1c] border border-[#1e3530] rounded-xl overflow-hidden mb-3.5'>
        {vaultRows.map((row, i) => (
          <div
            key={row.label}
            className={`flex justify-between items-center px-[18px] py-4 ${
              i < vaultRows.length - 1 ? 'border-b border-[#1a3530]' : ''
            }`}
          >
            <span
              className='text-[11px] font-semibold tracking-[0.1em] text-[#8ba8a2]'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              {row.label}
            </span>
            <div className='flex items-center gap-2'>
              {row.icon}
              <motion.span
                key={row.value}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
                className={`text-[13px] font-semibold ${row.valueClass}`}
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                {row.value}
              </motion.span>
            </div>
          </div>
        ))}
      </div>

      {/* Non-custodial notice — hidden while deploying */}
      <AnimatePresence>
        {!deploying && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0, padding: 0 }}
            transition={{ duration: 0.25 }}
            className='bg-[#0d2420] border border-[#1a3d34] rounded-[10px] px-4 py-3.5 flex gap-3 items-start mb-7 overflow-hidden'
          >
            <FiShield className='text-[#00d4a8] text-[16px] mt-[1px] shrink-0' />
            <p
              className='text-[12.5px] text-[#a8c4be] leading-[1.6] m-0'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              Your vault will be deployed as a non-custodial smart contract.
              Only you have control over your funds and trading actions.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Actions */}
      <AnimatePresence mode='wait'>
        {deploying ? (
          <motion.div
            key='spinner-btn'
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className='w-full py-[13px] bg-[#0c1f1c] border border-[#1e3530] rounded-[10px] flex items-center justify-center mt-7 box-border'
          >
            <Spinner size={22} />
          </motion.div>
        ) : (
          <motion.div
            key='action-btns'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className='flex gap-3'
          >
            <BackButton onClick={onBack} />
            <motion.button
              whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setDeploying(true)}
              className='flex-[1.8] py-[14px] bg-gradient-to-br from-[#00d4a8] to-[#00c49a] border-none rounded-[10px] text-[#071a16] font-extrabold text-[13px] tracking-[0.1em] cursor-pointer'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              CREATE VAULT
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

export default Step3CreateVault
