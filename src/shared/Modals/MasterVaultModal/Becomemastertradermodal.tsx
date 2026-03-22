import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FiLink, FiTrendingUp, FiDollarSign } from 'react-icons/fi'
import { useGeneralContext } from '../../../Context/GeneralContext'

// ─── CONSTANTS ────────────────────────────────────────────────────────────────

const FEATURES = [
  {
    icon: <FiLink />,
    title: 'Execute trades on-chain',
    desc: 'All your trades are transparently executed and recorded on Solana.'
  },
  {
    icon: <FiTrendingUp />,
    title: 'Build a transparent performance track record',
    desc: 'Your trading history is publicly verifiable and immutable.'
  },
  {
    icon: <FiDollarSign />,
    title: 'Earn performance fees from copiers',
    desc: 'Receive a percentage of profits generated for your copiers.'
  }
]

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const IconBox = ({ children }: { children: React.ReactNode }) => (
  <div className='w-9 h-9 rounded-lg bg-[#0d2620] border border-[#1a3d36] flex items-center justify-center shrink-0 text-[#00d4a8] text-[15px]'>
    {children}
  </div>
)

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const BecomeMasterTraderModal: React.FC = () => {
  const { masterTraderOpen, setMasterTraderOpen, setMasterTradingFlowOpen } =
    useGeneralContext()

  const handleContinue = () => {
    setMasterTraderOpen(false)
    setTimeout(() => setMasterTradingFlowOpen(true), 200)
  }

  return (
    <AnimatePresence>
      {masterTraderOpen && (
        <motion.div
          key='become-master-backdrop'
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => setMasterTraderOpen(false)}
          className='fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[1000] p-4'
        >
          <motion.div
            key='become-master-card'
            initial={{ scale: 0.92, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 20 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            onClick={e => e.stopPropagation()}
            className='bg-[#0f2320] border border-[#1a3530] rounded-[18px] p-6 w-full max-w-[440px] max-h-[90vh] overflow-y-auto shadow-[0_24px_80px_rgba(0,0,0,0.6),0_0_0_1px_rgba(0,212,168,0.06)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden side'
          >
            {/* Heading */}
            <h2
              className='font-extrabold text-[clamp(20px,4vw,24px)] text-white mb-2.5 leading-tight'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              Become a Master Trader
            </h2>

            {/* Subtitle */}
            <p
              className='text-[13px] text-[#a8c4be] leading-relaxed mb-[22px]'
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              Execute trades from your personal vault and allow other users to
              copy your strategy. Earn performance fees when copiers profit from
              your trades.
            </p>

            {/* Feature list */}
            <div className='bg-[#0c1f1c] border border-[#1e3530] rounded-xl overflow-hidden mb-6'>
              {FEATURES.map((f, i) => (
                <motion.div
                  key={f.title}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + i * 0.08 }}
                  className={`flex gap-3 items-start px-4 py-[14px] ${
                    i < FEATURES.length - 1 ? 'border-b border-[#1e3530]' : ''
                  }`}
                >
                  <IconBox>{f.icon}</IconBox>
                  <div>
                    <p
                      className='font-bold text-[13px] text-white mb-[3px]'
                      style={{ fontFamily: "'DM Sans', sans-serif" }}
                    >
                      {f.title}
                    </p>
                    <p
                      className='text-[12px] text-[#8ba8a2] leading-[1.5] m-0'
                      style={{ fontFamily: "'DM Sans', sans-serif" }}
                    >
                      {f.desc}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>

            {/* Actions */}
            <div className='flex gap-3'>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setMasterTraderOpen(false)}
                className='flex-1 py-[13px] bg-transparent border border-[#1a3530] rounded-[10px] text-[#8ba8a2] font-bold text-[13px] tracking-[0.1em] cursor-pointer'
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                CANCEL
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
                whileTap={{ scale: 0.97 }}
                onClick={handleContinue}
                className='flex-[1.8] py-[13px] bg-gradient-to-br from-[#00d4a8] to-[#00c49a] rounded-[10px] text-[#071a16] font-extrabold text-[13px] tracking-[0.1em] cursor-pointer border-none'
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                CONTINUE
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default BecomeMasterTraderModal
