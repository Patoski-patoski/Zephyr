import { useState, type FC } from 'react'
import { BsChevronDown } from 'react-icons/bs'
import { HiLightningBolt, HiOutlineLightningBolt } from 'react-icons/hi'
import { HiOutlineUsers } from 'react-icons/hi2'
import { AnimatePresence, motion } from 'framer-motion'
import { CiSearch } from 'react-icons/ci'
import SolanaChart from './components/SolanaChart'

type Props = {
  open: boolean
  onClose: () => void
}

const CallTradeModal: FC<Props> = ({ open, onClose }) => {
  const [timeframe, setTimeframe] = useState('15M')
  const [amountType, setAmountType] = useState('percent')
  const [slippage, setSlippage] = useState('0.5%')
  const [showImpact, setShowImpact] = useState(false)

  const timeframes = ['1M', '5M', '15M', '1H', '4H']
  const slippageOptions = ['0.3%', '0.5%', '1%']

  return (
    <AnimatePresence>
      {open && (
        <div className='fixed inset-0 z-[100] flex items-center justify-center p-4'>
          {/* BACKDROP */}
          <motion.div
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className='absolute inset-0 bg-black/60 backdrop-blur-sm'
          />

          {/* MODAL */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.25 }}
            className='relative z-[100] w-full max-w-[540px] max-h-[90vh] overflow-y-auto bg-[#071E1B] text-[#E8F6F3] rounded-2xl p-6 shadow-2xl border border-[#0D3B37] side'
          >
            {/* HEADER */}
            <div className='flex justify-between items-center mb-1'>
              <h2 className='text-[16px] font-[900] tracking-wide flex items-center gap-2'>
                <HiLightningBolt className='text-[#FE9A00]' size={18} />
                Call Trade
              </h2>

              <button
                onClick={onClose}
                className='text-[#7DAAA4] hover:text-white'
              >
                ✕
              </button>
            </div>

            <p className='text-[13px] font-[500] text-[#7DAAA4] mb-4'>
              Execute a trade from your Master Vault. Connected copiers will
              mirror this position automatically.
            </p>

            {/* CHART + TOGGLER */}
            <div className='bg-[#0A2B27] rounded-xl p-4 mb-4'>
              <div className='flex justify-between items-center mb-3'>
                <span className='text-[12px] text-white font-[900]'>
                  USDC → SOL{' '}
                  <span className='text-[#22C55E] font-[700]'>
                    142.50 (+5.2%)
                  </span>
                </span>

                <div className='flex bg-[#062421] rounded-lg p-1'>
                  {timeframes.map(t => (
                    <button
                      key={t}
                      onClick={() => setTimeframe(t)}
                      className={`px-2 py-1 text-[11px] rounded-md transition ${
                        timeframe === t
                          ? 'bg-[#11C5A3] text-black font-semibold'
                          : 'text-[#607572]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* ✅ BIGGER CHART */}
              <SolanaChart />
            </div>

            <div className='flex justify-between items-center gap-5'>
              {/* TARGET TOKEN */}
              <div className='relative w-full '>
                <CiSearch className='absolute top-[40%] left-3 -translate-y-1/2 text-[#6B8F88] text-sm' />

                <input
                  placeholder='Solana (SOL)'
                  className='w-full bg-[#0a1414] border border-[#123F3A] pl-10 pr-3 py-3 rounded-2xl mb-3 text-[13px] outline-none text-[#E8F6F3] placeholder:text-[#222b2b] placeholder:font-[700] placeholder:text-[14px]'
                />
              </div>
              {/* DIRECTION */}
              <button className='w-full bg-dir text-[#00C896] border border-dirborder py-3 rounded-2xl mb-4 font-medium'>
                <span className='text-[13px] font-[900] flex items-center justify-center gap-2 text-[#22C55E]'>
                  <HiLightningBolt className='text-[#22C55E]' size={16} />
                  BUY
                </span>
              </button>
            </div>

            {/* TRADE SIZE */}
            <div className='mb-4 flex flex-col gap-1'>
              <div className='w-full flex justify-between items-center'>
                <span className='font-[900] text-[10px] text-[#50706c]'>
                  Trade Size
                </span>

                <div className='flex bg-[#062421] p-1 rounded-lg w-fit mb-2'>
                  <button
                    onClick={() => setAmountType('percent')}
                    className={`px-3 py-1 text-[9px] font-[900] rounded-md ${
                      amountType === 'percent'
                        ? 'bg-[#11C5A3] text-white'
                        : 'text-[#50706c]'
                    }`}
                  >
                    % OF VAULT
                  </button>
                  <button
                    onClick={() => setAmountType('fixed')}
                    className={`px-3 py-1 text-[9px] font-[900]  rounded-md ${
                      amountType === 'fixed'
                        ? 'bg-[#11C5A3] text-white'
                        : 'text-[#50706c]'
                    }`}
                  >
                    FIXED AMOUNT
                  </button>
                </div>
              </div>

              <div className='w-full relative'>
                <span className='absolute top-[38%] right-2 text-[14px] font-[900] text-[#3b4343]'>
                  PERCENT
                </span>
                <input
                  type='text'
                  defaultValue={10}
                  className='w-full bg-[#062421] font-[900] border border-[#123F3A] p-3 rounded-lg text-[20px] outline-none'
                />
              </div>
            </div>

            {/* SLIPPAGE */}
            <div className='mb-4'>
              <p className='text-[10px] leading-[15px] text-[#607572] mb-2 font-[900] uppercase tracking-[1px]'>
                Slippage Tolerance
              </p>

              <div className='flex gap-2 '>
                {slippageOptions.map(s => (
                  <button
                    key={s}
                    onClick={() => setSlippage(s)}
                    className={`px-3 py-4 rounded-2xl text-[11px] w-[23%] border border-sliborder ${
                      slippage === s
                        ? 'bg-sli text-white '
                        : 'bg-[#102221] text-[#6B8F88]'
                    }`}
                  >
                    {s}
                  </button>
                ))}

                <input
                  placeholder='Custom'
                  className='bg-[#0a1414] border border-[#123F3A] px-3 py-4 rounded-2xl text-[11px] w-[40%] outline-none'
                />
              </div>
            </div>

            {/* COPIER IMPACT */}
            <div className='mt-8'>
              <button
                onClick={() => setShowImpact(!showImpact)}
                className='w-full flex justify-between items-center p-3 rounded-lg text-[13px]'
              >
                <span className='flex items-center gap-2 text-[12px] font-[900] text-white leading-[18px] uppercase tracking-[1.2px]'>
                  <HiOutlineUsers className='text-[#00C896] ' />
                  Copier Impact
                </span>

                <div className='flex items-center gap-4'>
                  <span className='text-[#607572] text-[10px] font-[700] leading-[15px]'>
                    152 COPIERS
                  </span>
                  <span className='text-[#607572] text-[10px] font-[700]'>
                    $4.8M AUM
                  </span>
                  <BsChevronDown
                    className={`transition ${showImpact ? 'rotate-180' : ''}`}
                    size={16}
                  />
                </div>
              </button>

              <AnimatePresence>
                {showImpact && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className='overflow-hidden'
                  >
                    <div className='bg-[#062421] p-3 mt-2 rounded-lg text-[11px] space-y-2'>
                      <div className='flex justify-between'>
                        <span className='text-[#546462] text-[11px] font-[700]'>
                          Liquidity Depth
                        </span>
                        <span className='text-[#22C55E] text-[11px] font-[900]'>
                          EXCELLENT
                        </span>
                      </div>
                      <div className='flex justify-between'>
                        <span className='text-[#546462] text-[11px] font-[700]'>
                          Estimated Impact
                        </span>
                        <span className='text-white text-[11px] font-[900]'>
                          &lt;0.01%
                        </span>
                      </div>
                      <div className='flex justify-between'>
                        <span className='text-[#546462] text-[11px] font-[700]'>
                          Execution Priority
                        </span>
                        <span className='text-white text-[11px] font-[900]'>
                          HIGH
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* BUTTON */}
            <button className=' mt-4 w-full bg-gradient-to-r from-[#F59E0B] to-[#F97316] text-black font-semibold py-3 rounded-xl  shadow-[0_0_20px_rgba(249,115,22,0.35)]'>
              <span className='flex items-center justify-center gap-2'>
                <HiOutlineLightningBolt size={16} />
                EXECUTE CALL TRADE
              </span>
            </button>

            <div className='text-[10px] text-[#6B8F88] mt-3 text-center font-[900] flex justify-center items-center'>
              <div className='w-[60%] flex justify-between gap-4'>
                <div className='flex items-center gap-2'>
                  <span className='text-[#2f4441] '>Estimated Gas: </span>
                  <span className='text-[#808080]'>0.0004 SOL</span>
                </div>
                <div className='flex items-center gap-2'>
                  <span className='text-[#2f4441]'>Execution:</span>
                  <span className='text-[#808080]'>Immediate</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export default CallTradeModal
