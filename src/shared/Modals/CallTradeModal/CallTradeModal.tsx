import { useState, type FC } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FiX } from 'react-icons/fi'
import { IoFlash } from 'react-icons/io5'

type Props = {
  open: boolean
  onClose: () => void
}

const CallTradeModal: FC<Props> = ({ open, onClose }) => {
  const [slippage, setSlippage] = useState('0.5%')
  const [size, setSize] = useState(10)

  return (
    <AnimatePresence>
      {open && (
        <div className='fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3'>
          {/* BACKDROP */}
          <motion.div
            className='absolute inset-0'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* MODAL */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ duration: 0.25 }}
            className='
              relative z-[90]
              w-full max-w-[480px]
              max-h-[90vh]
              overflow-y-auto
              side
              rounded-2xl
              border border-[#123F3A]
              bg-[#061F1C]
              text-white
              shadow-2xl
            '
          >
            {/* HEADER */}
            <div className='flex justify-between items-start p-5 border-b border-[#0D3B37]'>
              <div className='flex gap-3'>
                <IoFlash className='text-[#FACC15] mt-1' />

                <div>
                  <h2 className='font-semibold text-[16px]'>Call Trade</h2>
                  <p className='text-[12px] text-[#6B8F88] mt-1'>
                    Execute a trade from your Master Vault. Connected copiers
                    will mirror this position automatically.
                  </p>
                </div>
              </div>

              <button onClick={onClose}>
                <FiX className='text-[#7FAAA2]' />
              </button>
            </div>

            {/* BODY */}
            <div className='p-5 space-y-5'>
              {/* CHART */}
              <div className='bg-[#0B2A27] rounded-xl p-4 border border-[#123F3A]'>
                <div className='flex justify-between text-xs mb-3'>
                  <span>USDC → SOL</span>
                  <span className='text-[#1ED2AF]'>142.50 (+5.2%)</span>
                </div>

                {/* Fake chart */}
                <div className='h-[120px] w-full bg-gradient-to-t from-[#0B2A27] to-[#0e3a35] rounded-lg flex items-end'>
                  <div className='w-full h-[2px] bg-gradient-to-r from-transparent via-[#1ED2AF] to-transparent opacity-50' />
                </div>
              </div>

              {/* TARGET + DIRECTION */}
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                <input
                  className='bg-[#0B2A27] border border-[#123F3A] rounded-lg p-3 text-sm outline-none'
                  placeholder='Solana (SOL)'
                />

                <button className='bg-[#0f3a2f] border border-[#1ED2AF]/30 rounded-lg p-3 text-[#1ED2AF] font-semibold text-sm flex justify-center gap-2 items-center'>
                  <IoFlash /> BUY
                </button>
              </div>

              {/* TRADE SIZE */}
              <div>
                <p className='text-[11px] text-[#6B8F88] mb-2'>TRADE SIZE</p>

                <div className='bg-[#0B2A27] border border-[#123F3A] rounded-lg p-4 flex justify-between items-center'>
                  <input
                    value={size}
                    onChange={e => setSize(Number(e.target.value))}
                    className='bg-transparent outline-none text-lg font-semibold w-full'
                  />
                  <span className='text-[#6B8F88] text-sm'>PERCENT</span>
                </div>
              </div>

              {/* SLIPPAGE */}
              <div>
                <p className='text-[11px] text-[#6B8F88] mb-2'>
                  SLIPPAGE TOLERANCE
                </p>

                <div className='flex gap-2'>
                  {['0.3%', '0.5%', '1%', 'Custom'].map(s => (
                    <button
                      key={s}
                      onClick={() => setSlippage(s)}
                      className={`
                        px-4 py-2 rounded-lg text-sm border
                        ${
                          slippage === s
                            ? 'bg-[#1ED2AF]/20 border-[#1ED2AF] text-white'
                            : 'bg-[#0B2A27] border-[#123F3A] text-[#6B8F88]'
                        }
                      `}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* IMPACT BOX */}
              <div className='bg-[#0B2A27] border border-[#123F3A] rounded-xl p-4 text-sm'>
                <div className='flex justify-between text-[#6B8F88]'>
                  <span>Liquidity Depth</span>
                  <span className='text-[#1ED2AF]'>EXCELLENT</span>
                </div>

                <div className='flex justify-between mt-2 text-[#6B8F88]'>
                  <span>Estimated Impact</span>
                  <span>&lt;0.01%</span>
                </div>

                <div className='flex justify-between mt-2 text-[#6B8F88]'>
                  <span>Execution Priority</span>
                  <span>HIGH</span>
                </div>
              </div>

              {/* INFO BOX */}
              <div className='bg-[#0e2f2b] border border-[#123F3A] rounded-lg p-4 text-xs text-[#6B8F88] text-center'>
                You are about to execute this trade from your Master Vault. This
                will replicate across connected copiers who meet risk
                parameters.
              </div>
            </div>

            {/* FOOTER */}
            <div className='p-5 border-t border-[#0D3B37]'>
              <button className='w-full py-4 rounded-xl bg-[#F59E0B] text-black font-bold tracking-widest flex justify-center items-center gap-2 shadow-lg'>
                <IoFlash />
                EXECUTE CALL TRADE
              </button>

              <div className='flex justify-between text-[10px] text-[#6B8F88] mt-3'>
                <span>ESTIMATED GAS: 0.0004 SOL</span>
                <span>EXECUTION: IMMEDIATE</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export default CallTradeModal
