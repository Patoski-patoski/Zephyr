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

const COLORS = {
  teal: '#00d4a8',
  tealDim: '#00c49a',
  white: '#ffffff',
  bodyText: '#a8c4be',
  labelGray: '#8ba8a2',
  cardBorder: '#1a3530',
  inputBg: '#0c1f1c',
  inputBorder: '#1e3530',
  stepActive: '#00d4a8',
  stepInactive: '#1e3530'
} as const

// Mock vault address — truncated like in the design
const VAULT_ADDRESS = '7xWp...3aQ1'

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      marginBottom: '24px'
    }}
  >
    <div style={{ display: 'flex', gap: '6px' }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          style={{
            height: '3px',
            width: '28px',
            background: COLORS.stepActive,
            borderRadius: '2px'
          }}
        />
      ))}
    </div>
    <span
      style={{
        fontSize: '11px',
        color: COLORS.labelGray,
        letterSpacing: '0.08em',
        fontFamily: "'DM Sans', sans-serif",
        fontWeight: 500,
        marginLeft: '6px'
      }}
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
    whileHover={{ scale: 1.02, background: '#122824' }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    style={{
      flex: 1,
      padding: '13px 0',
      background: 'transparent',
      border: `1px solid ${COLORS.cardBorder}`,
      borderRadius: '10px',
      color: COLORS.bodyText,
      fontFamily: "'DM Sans', sans-serif",
      fontWeight: 600,
      fontSize: '13px',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px'
    }}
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
    style={{ textAlign: 'center' }}
  >
    <StepIndicator />

    {/* Success icon */}
    <motion.div
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '64px',
        height: '64px',
        borderRadius: '50%',
        background: `linear-gradient(135deg, ${COLORS.teal}, ${COLORS.tealDim})`,
        marginBottom: '20px',
        boxShadow: `0 0 0 10px ${COLORS.teal}18, 0 0 0 20px ${COLORS.teal}08`
      }}
    >
      <FiCheck style={{ color: '#071a16', fontSize: '28px', strokeWidth: 3 }} />
    </motion.div>

    {/* Heading */}
    <motion.h1
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      style={{
        fontFamily: "'DM Sans', sans-serif",
        fontWeight: 800,
        fontSize: 'clamp(22px, 4vw, 28px)',
        color: COLORS.white,
        margin: '0 0 14px',
        lineHeight: 1.15
      }}
    >
      Your Master Vault Is Live
    </motion.h1>

    {/* Subtitle */}
    <motion.p
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.25 }}
      style={{
        fontFamily: "'DM Sans', sans-serif",
        fontSize: '13.5px',
        color: COLORS.bodyText,
        lineHeight: 1.6,
        margin: '0 auto 24px',
        maxWidth: '340px'
      }}
    >
      You are now registered as a{' '}
      <span style={{ color: COLORS.teal, fontWeight: 700 }}>Master Trader</span>{' '}
      on Zephyr. Your trades will now be tracked and can be copied by other
      users.
    </motion.p>

    {/* Vault card */}
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 }}
      style={{
        background: COLORS.inputBg,
        border: `1px solid ${COLORS.inputBorder}`,
        borderRadius: '14px',
        padding: '16px 18px',
        display: 'flex',
        alignItems: 'center',
        gap: '14px',
        marginBottom: '24px',
        textAlign: 'left'
      }}
    >
      {/* Vault icon */}
      <div
        style={{
          width: '48px',
          height: '48px',
          borderRadius: '12px',
          background: '#0d2e28',
          border: `1.5px solid ${COLORS.teal}40`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}
      >
        <RiFlashlightLine style={{ color: COLORS.teal, fontSize: '22px' }} />
      </div>

      <div>
        <span
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '10px',
            fontWeight: 600,
            letterSpacing: '0.1em',
            color: COLORS.labelGray,
            display: 'block',
            marginBottom: '4px'
          }}
        >
          MASTER EXECUTION VAULT
        </span>
        <p
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '16px',
            fontWeight: 800,
            color: COLORS.white,
            margin: '0 0 3px'
          }}
        >
          {VAULT_ADDRESS}
        </p>
        <p
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '12px',
            color: COLORS.labelGray,
            margin: 0
          }}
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
      style={{
        fontFamily: "'DM Sans', sans-serif",
        fontSize: '11px',
        fontWeight: 600,
        letterSpacing: '0.1em',
        color: COLORS.labelGray,
        margin: '0 0 12px'
      }}
    >
      QUICK ACTIONS
    </motion.p>

    {/* Primary CTA */}
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4 }}
    >
      <motion.button
        whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
        whileTap={{ scale: 0.97 }}
        onClick={onNext}
        style={{
          width: '100%',
          padding: '15px 0',
          background: `linear-gradient(135deg, ${COLORS.teal}, ${COLORS.tealDim})`,
          border: 'none',
          borderRadius: '12px',
          color: '#071a16',
          fontFamily: "'DM Sans', sans-serif",
          fontWeight: 800,
          fontSize: '13px',
          letterSpacing: '0.1em',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          marginBottom: '10px'
        }}
      >
        <FiGrid style={{ fontSize: '16px' }} />
        GO TO TRADER DASHBOARD
      </motion.button>

      {/* Secondary actions */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '18px' }}>
        <SecondaryButton
          onClick={() => {}}
          label='View Vault'
          icon={<BsWallet2 style={{ fontSize: '14px' }} />}
        />
        <SecondaryButton
          onClick={() => {}}
          label='Start Trading'
          icon={<TbTrendingUp style={{ fontSize: '15px' }} />}
        />
      </div>
    </motion.div>

    {/* Congratulations banner */}
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5 }}
      style={{
        background: '#1a1a08',
        border: '1px solid #4a4208',
        borderRadius: '10px',
        padding: '12px 14px',
        textAlign: 'left'
      }}
    >
      <p
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '12.5px',
          lineHeight: 1.55,
          color: '#a89840',
          margin: 0
        }}
      >
        <span style={{ fontSize: '14px', marginRight: '6px' }}>🎉</span>
        <span style={{ fontWeight: 700, color: '#d4bc30' }}>
          Congratulations!{' '}
        </span>
        You're all set to start trading and building your reputation on Zephyr.
      </p>
    </motion.div>
  </motion.div>
)

export default Step5VaultLive
