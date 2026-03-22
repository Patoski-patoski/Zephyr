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

const COLORS = {
  teal: '#00d4a8',
  tealDim: '#00c49a',
  white: '#ffffff',
  bodyText: '#a8c4be',
  labelGray: '#8ba8a2',
  cardBorder: '#1a3530',
  stepActive: '#00d4a8',
  stepInactive: '#1e3530',
  iconBg: '#0d2620',
  iconBorder: '#1a3d36'
} as const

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
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      marginBottom: '20px'
    }}
  >
    <div style={{ display: 'flex', gap: '6px' }}>
      {[true, false, false, false, false].map((active, i) => (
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
      STEP 1 OF 5
    </span>
  </div>
)

const IconBox = ({ children }: { children: React.ReactNode }) => (
  <div
    style={{
      width: '44px',
      height: '44px',
      borderRadius: '10px',
      background: COLORS.iconBg,
      border: `1px solid ${COLORS.iconBorder}`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      color: COLORS.teal,
      fontSize: '18px'
    }}
  >
    {children}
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
      style={{
        fontFamily: "'DM Sans', sans-serif",
        fontWeight: 800,
        fontSize: 'clamp(20px, 4vw, 26px)',
        color: COLORS.white,
        margin: '0 0 24px',
        lineHeight: 1.2
      }}
    >
      How Master Trading Works
    </h1>

    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        marginBottom: '20px'
      }}
    >
      {FEATURES.map((f, i) => (
        <motion.div
          key={f.title}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 + i * 0.1, duration: 0.35 }}
          style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}
        >
          <IconBox>{f.icon}</IconBox>
          <div>
            <p
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontWeight: 700,
                fontSize: '14px',
                color: COLORS.white,
                margin: '0 0 5px'
              }}
            >
              {f.title}
            </p>
            <p
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '13px',
                color: COLORS.bodyText,
                lineHeight: 1.55,
                margin: 0
              }}
            >
              {f.desc}
            </p>
          </div>
        </motion.div>
      ))}
    </div>

    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.45 }}
      style={{
        background: '#1c160a',
        border: '1px solid #5c3a08',
        borderRadius: '10px',
        padding: '12px 14px',
        display: 'flex',
        gap: '10px',
        alignItems: 'flex-start',
        marginBottom: '24px'
      }}
    >
      <FiAlertTriangle
        style={{
          color: '#e07b20',
          fontSize: '14px',
          marginTop: '2px',
          flexShrink: 0
        }}
      />
      <p
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '12px',
          lineHeight: 1.5,
          color: '#b06818',
          margin: 0
        }}
      >
        <span style={{ fontWeight: 700, color: '#e07b20' }}>
          Risk Disclaimer:{' '}
        </span>
        Trading involves risk. Performance is not guaranteed. Past results do
        not indicate future returns.
      </p>
    </motion.div>

    <div style={{ display: 'flex', gap: '12px' }}>
      <BackButton onClick={onBack} />
      <PrimaryButton onClick={onNext} label='CONTINUE' />
    </div>
  </motion.div>
)

export default Step1HowItWorks
