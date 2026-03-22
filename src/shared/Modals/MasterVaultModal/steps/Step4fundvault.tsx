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
  stepInactive: '#1e3530',
  balanceCardBg: '#0d2420',
  balanceCardBorder: '#1a3d34'
} as const

const WALLET_BALANCE = 42.5
const SOL_USD_RATE = 148.32 // mock rate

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
      {[true, true, true, true, false].map((active, i) => (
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
      STEP 4 OF 5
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

// SOL token icon — matches the dark green circle with "◎" in the design
const SolIcon = () => (
  <div
    style={{
      width: '36px',
      height: '36px',
      borderRadius: '50%',
      background: '#0d3028',
      border: '1.5px solid #1a4a3a',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0
    }}
  >
    <span
      style={{
        fontSize: '15px',
        color: COLORS.teal,
        fontWeight: 700,
        fontFamily: 'system-ui'
      }}
    >
      ◎
    </span>
  </div>
)

// Transfer flow diagram (Wallet → Vault)
const TransferDiagram = () => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '12px',
      padding: '16px 0'
    }}
  >
    {/* Wallet node */}
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '6px'
      }}
    >
      <div
        style={{
          width: '44px',
          height: '44px',
          borderRadius: '50%',
          background: COLORS.inputBg,
          border: `1.5px solid ${COLORS.inputBorder}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <BsWallet2 style={{ color: COLORS.labelGray, fontSize: '18px' }} />
      </div>
      <span
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '10px',
          fontWeight: 600,
          letterSpacing: '0.08em',
          color: COLORS.labelGray
        }}
      >
        WALLET
      </span>
    </div>

    {/* Arrow */}
    <FiArrowRight
      style={{
        color: COLORS.labelGray,
        fontSize: '16px',
        marginBottom: '18px'
      }}
    />

    {/* Vault node */}
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '6px'
      }}
    >
      <div
        style={{
          width: '44px',
          height: '44px',
          borderRadius: '50%',
          background: '#0d2e28',
          border: `1.5px solid ${COLORS.teal}50`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <MdOutlineAccountBalanceWallet
          style={{ color: COLORS.teal, fontSize: '20px' }}
        />
      </div>
      <span
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '10px',
          fontWeight: 600,
          letterSpacing: '0.08em',
          color: COLORS.labelGray
        }}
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
    // Allow empty, or valid number up to 9 digits
    if (val === '' || /^\d*\.?\d*$/.test(val)) {
      setAmount(val)
    }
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
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontWeight: 800,
          fontSize: 'clamp(20px, 4vw, 26px)',
          color: COLORS.white,
          margin: '0 0 6px',
          lineHeight: 1.2
        }}
      >
        Fund Your Trading Vault
      </h1>
      <p
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: '13px',
          color: COLORS.labelGray,
          margin: '0 0 22px'
        }}
      >
        Deposit funds to start executing trades from your vault.
      </p>

      {/* Balance cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '10px',
          marginBottom: '22px'
        }}
      >
        {/* Wallet Balance */}
        <div
          style={{
            background: COLORS.balanceCardBg,
            border: `1px solid ${COLORS.balanceCardBorder}`,
            borderRadius: '12px',
            padding: '14px 16px'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '8px'
            }}
          >
            <BsWallet2 style={{ color: COLORS.labelGray, fontSize: '12px' }} />
            <span
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '10px',
                fontWeight: 600,
                letterSpacing: '0.08em',
                color: COLORS.labelGray
              }}
            >
              WALLET BALANCE
            </span>
          </div>
          <p
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: '20px',
              fontWeight: 800,
              color: COLORS.white,
              margin: 0,
              lineHeight: 1
            }}
          >
            {WALLET_BALANCE}{' '}
            <span style={{ fontSize: '14px', fontWeight: 700 }}>SOL</span>
          </p>
        </div>

        {/* Vault Balance */}
        <div
          style={{
            background: COLORS.balanceCardBg,
            border: `1px solid ${COLORS.balanceCardBorder}`,
            borderRadius: '12px',
            padding: '14px 16px'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '8px'
            }}
          >
            <MdOutlineAccountBalanceWallet
              style={{ color: COLORS.labelGray, fontSize: '12px' }}
            />
            <span
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '10px',
                fontWeight: 600,
                letterSpacing: '0.08em',
                color: COLORS.labelGray
              }}
            >
              VAULT BALANCE
            </span>
          </div>
          <p
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: '20px',
              fontWeight: 800,
              color: COLORS.white,
              margin: 0,
              lineHeight: 1
            }}
          >
            0 <span style={{ fontSize: '14px', fontWeight: 700 }}>SOL</span>
          </p>
        </div>
      </div>

      {/* Deposit Amount */}
      <div style={{ marginBottom: '6px' }}>
        <p
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: '13px',
            fontWeight: 700,
            color: COLORS.white,
            margin: '0 0 10px'
          }}
        >
          Deposit Amount
        </p>

        {/* Token selector row */}
        <div
          style={{
            background: COLORS.inputBg,
            border: `1px solid ${COLORS.inputBorder}`,
            borderRadius: '12px 12px 0 0',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            borderBottom: 'none'
          }}
        >
          <SolIcon />
          <div>
            <p
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '13px',
                fontWeight: 700,
                color: COLORS.white,
                margin: 0
              }}
            >
              SOL
            </p>
            <p
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '11px',
                color: COLORS.labelGray,
                margin: 0
              }}
            >
              Solana
            </p>
          </div>
        </div>

        {/* Amount input row */}
        <div
          style={{
            background: COLORS.inputBg,
            border: `1px solid ${COLORS.inputBorder}`,
            borderRadius: '0 0 12px 12px',
            padding: '12px 14px',
            borderTop: `1px solid ${COLORS.divider}`
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '4px'
            }}
          >
            <input
              type='text'
              inputMode='decimal'
              placeholder='0.0'
              value={amount}
              onChange={handleAmountChange}
              style={{
                background: 'transparent',
                border: 'none',
                outline: 'none',
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '22px',
                fontWeight: 700,
                color: amount ? COLORS.white : COLORS.labelGray,
                width: '100%',
                padding: 0
              }}
            />
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleMax}
              style={{
                background: COLORS.teal + '18',
                border: `1px solid ${COLORS.teal}40`,
                borderRadius: '6px',
                padding: '4px 10px',
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '11px',
                fontWeight: 700,
                color: COLORS.teal,
                cursor: 'pointer',
                flexShrink: 0,
                letterSpacing: '0.06em'
              }}
            >
              MAX
            </motion.button>
          </div>
          <p
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: '12px',
              color: COLORS.labelGray,
              margin: 0
            }}
          >
            ≈ ${usdValue} USD
          </p>
        </div>
      </div>

      {/* Transfer diagram */}
      <TransferDiagram />

      {/* Actions */}
      <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
        <BackButton onClick={onBack} />
        <PrimaryButton onClick={onNext} label='DEPOSIT FUNDS' />
      </div>
    </motion.div>
  )
}

export default Step4FundVault
