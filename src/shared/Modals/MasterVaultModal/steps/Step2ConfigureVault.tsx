import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { FiInfo } from 'react-icons/fi'

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Props {
  onNext: () => void
  onBack: () => void
}

type TradeSizeMode = 'fixed' | 'percent'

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
  toggleInactive: '#1e3530',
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
      {[true, true, false, false, false].map((active, i) => (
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
      STEP 2 OF 5
    </span>
  </div>
)

const InfoIcon = () => (
  <FiInfo
    style={{
      color: COLORS.labelGray,
      fontSize: '13px',
      marginLeft: '4px',
      verticalAlign: 'middle'
    }}
  />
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

interface ToggleRowProps {
  label: string
  active: boolean
  onToggle: () => void
  showTopBorder?: boolean
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  active,
  onToggle,
  showTopBorder
}) => (
  <div
    style={{
      borderTop: showTopBorder ? `1px solid ${COLORS.divider}` : 'none',
      paddingTop: showTopBorder ? '14px' : '0',
      paddingBottom: '14px',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <span
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '13px',
          color: COLORS.bodyText
        }}
      >
        {label}
      </span>
      <InfoIcon />
    </div>
    <motion.div
      onClick={onToggle}
      animate={{ background: active ? COLORS.teal : COLORS.toggleInactive }}
      transition={{ duration: 0.2 }}
      style={{
        width: '44px',
        height: '24px',
        borderRadius: '12px',
        padding: '3px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        boxSizing: 'border-box'
      }}
    >
      <motion.div
        animate={{ x: active ? 20 : 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        style={{
          width: '18px',
          height: '18px',
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 4px rgba(0,0,0,0.4)'
        }}
      />
    </motion.div>
  </div>
)

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const Step2ConfigureVault: React.FC<Props> = ({ onNext, onBack }) => {
  const [slippage, setSlippage] = useState('1')
  const [tradeSize, setTradeSize] = useState<TradeSizeMode>('percent')
  const [visibility, setVisibility] = useState({
    pnl: true,
    winRate: true,
    drawdown: true
  })

  const toggle = (key: keyof typeof visibility) =>
    setVisibility(prev => ({ ...prev, [key]: !prev[key] }))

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
        Configure Master Vault Settings
      </h1>
      <p
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '13px',
          color: COLORS.labelGray,
          margin: '0 0 24px'
        }}
      >
        Set default execution parameters for your trading strategy
      </p>

      {/* Slippage Tolerance */}
      <div style={{ marginBottom: '20px' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '13px',
            fontWeight: 600,
            color: COLORS.white,
            marginBottom: '8px'
          }}
        >
          Slippage Tolerance <InfoIcon />
        </label>
        <div style={{ position: 'relative' }}>
          <input
            type='number'
            value={slippage}
            onChange={e => setSlippage(e.target.value)}
            style={{
              width: '100%',
              background: COLORS.inputBg,
              border: `1px solid ${COLORS.inputBorder}`,
              borderRadius: '10px',
              padding: '12px 44px 12px 14px',
              color: COLORS.white,
              fontFamily: "'DM Sans', sans-serif",
              fontSize: '14px',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          <span
            style={{
              position: 'absolute',
              right: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: COLORS.labelGray,
              fontFamily: "'DM Sans', sans-serif",
              fontSize: '13px',
              pointerEvents: 'none'
            }}
          >
            %
          </span>
        </div>
      </div>

      {/* Trade Size */}
      <div style={{ marginBottom: '20px' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '13px',
            fontWeight: 600,
            color: COLORS.white,
            marginBottom: '8px'
          }}
        >
          Default Trade Size Behavior <InfoIcon />
        </label>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            background: COLORS.inputBg,
            border: `1px solid ${COLORS.inputBorder}`,
            borderRadius: '10px',
            overflow: 'hidden',
            padding: '3px',
            gap: '3px'
          }}
        >
          {(['fixed', 'percent'] as const).map(mode => (
            <motion.button
              key={mode}
              onClick={() => setTradeSize(mode)}
              whileTap={{ scale: 0.98 }}
              style={{
                padding: '11px',
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                borderRadius: '8px',
                background:
                  tradeSize === mode
                    ? `linear-gradient(135deg, ${COLORS.teal}, ${COLORS.tealDim})`
                    : 'transparent',
                color: tradeSize === mode ? '#071a16' : COLORS.labelGray,
                transition: 'background 0.2s, color 0.2s'
              }}
            >
              {mode === 'fixed' ? 'Fixed Trade Size' : '% of Vault Balance'}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Visibility Settings */}
      <div style={{ marginBottom: '24px' }}>
        <p
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '13px',
            fontWeight: 600,
            color: COLORS.white,
            margin: '0 0 12px'
          }}
        >
          Visibility Settings
        </p>
        <div
          style={{
            background: COLORS.inputBg,
            border: `1px solid ${COLORS.inputBorder}`,
            borderRadius: '10px',
            padding: '0 16px'
          }}
        >
          <ToggleRow
            label='Show PnL publicly'
            active={visibility.pnl}
            onToggle={() => toggle('pnl')}
          />
          <ToggleRow
            label='Show win rate'
            active={visibility.winRate}
            onToggle={() => toggle('winRate')}
            showTopBorder
          />
          <ToggleRow
            label='Show drawdown metrics'
            active={visibility.drawdown}
            onToggle={() => toggle('drawdown')}
            showTopBorder
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: '12px' }}>
        <BackButton onClick={onBack} />
        <PrimaryButton onClick={onNext} label='CREATE MASTER VAULT' />
      </div>
    </motion.div>
  )
}

export default Step2ConfigureVault
