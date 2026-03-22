import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FiShield } from 'react-icons/fi'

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
  divider: '#1a3530',
  stepActive: '#00d4a8',
  stepInactive: '#1e3530'
} as const

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      marginBottom: '20px'
    }}
  >
    <div style={{ display: 'flex', gap: '6px' }}>
      {[true, true, true, false, false].map((active, i) => (
        <div
          key={i}
          style={{
            height: '3px',
            width: active ? '28px' : '20px',
            background: active ? COLORS.stepActive : COLORS.stepInactive,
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
      STEP 3 OF 5
    </span>
  </div>
)

const BackButton = ({ onClick }: { onClick: () => void }) => (
  <motion.button
    whileHover={{ scale: 1.02 }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    style={{
      flex: 1,
      padding: '14px 0',
      background: 'transparent',
      border: `1px solid ${COLORS.cardBorder}`,
      borderRadius: '10px',
      color: COLORS.labelGray,
      fontFamily: "'DM Sans', sans-serif",
      fontWeight: 700,
      fontSize: '13px',
      letterSpacing: '0.1em',
      cursor: 'pointer'
    }}
  >
    BACK
  </motion.button>
)

const Spinner = ({
  size = 20,
  color = COLORS.teal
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
      valueColor: COLORS.white,
      icon: null
    },
    {
      label: 'NETWORK',
      value: 'Solana Mainnet',
      valueColor: COLORS.white,
      icon: (
        <div
          style={{
            width: '20px',
            height: '20px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #9945FF, #14F195)',
            flexShrink: 0
          }}
        />
      )
    },
    {
      label: 'STATUS',
      value: deploying ? 'Deploying vault on-chain...' : 'Ready to deploy',
      valueColor: deploying ? COLORS.teal : COLORS.white,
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
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontWeight: 800,
          fontSize: 'clamp(20px, 4vw, 26px)',
          color: COLORS.white,
          margin: '0 0 6px',
          lineHeight: 1.2
        }}
      >
        Create Your Master Execution Vault
      </h1>
      <p
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '13px',
          color: COLORS.labelGray,
          margin: '0 0 26px'
        }}
      >
        Your vault will be deployed on-chain and used to execute all trading
        activity.
      </p>

      {/* Vault info table */}
      <div
        style={{
          background: COLORS.inputBg,
          border: `1px solid ${COLORS.inputBorder}`,
          borderRadius: '12px',
          overflow: 'hidden',
          marginBottom: '14px'
        }}
      >
        {vaultRows.map((row, i) => (
          <div
            key={row.label}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '16px 18px',
              borderBottom:
                i < vaultRows.length - 1
                  ? `1px solid ${COLORS.divider}`
                  : 'none'
            }}
          >
            <span
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '11px',
                fontWeight: 600,
                letterSpacing: '0.1em',
                color: COLORS.labelGray
              }}
            >
              {row.label}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {row.icon}
              <motion.span
                key={row.value}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: '13px',
                  fontWeight: 600,
                  color: row.valueColor
                }}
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
            style={{
              background: '#0d2420',
              border: '1px solid #1a3d34',
              borderRadius: '10px',
              padding: '14px 16px',
              display: 'flex',
              gap: '12px',
              alignItems: 'flex-start',
              marginBottom: '28px',
              overflow: 'hidden'
            }}
          >
            <FiShield
              style={{
                color: COLORS.teal,
                fontSize: '16px',
                marginTop: '1px',
                flexShrink: 0
              }}
            />
            <p
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '12.5px',
                color: COLORS.bodyText,
                lineHeight: 1.6,
                margin: 0
              }}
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
            style={{
              width: '100%',
              padding: '13px',
              background: COLORS.inputBg,
              border: `1px solid ${COLORS.inputBorder}`,
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: '28px',
              boxSizing: 'border-box'
            }}
          >
            <Spinner size={22} />
          </motion.div>
        ) : (
          <motion.div
            key='action-btns'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ display: 'flex', gap: '12px' }}
          >
            <BackButton onClick={onBack} />
            <motion.button
              whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setDeploying(true)}
              style={{
                flex: 1.8,
                padding: '14px 0',
                background: `linear-gradient(135deg, ${COLORS.teal}, ${COLORS.tealDim})`,
                border: 'none',
                borderRadius: '10px',
                color: '#071a16',
                fontFamily: "'DM Sans', sans-serif",
                fontWeight: 800,
                fontSize: '13px',
                letterSpacing: '0.1em',
                cursor: 'pointer'
              }}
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
