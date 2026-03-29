import { AnimatePresence, motion } from 'framer-motion'
import { FiX } from 'react-icons/fi'
import { useGeneralContext } from '../../../Context/GeneralContext'
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL
} from '@solana/web3.js'
import { useWallet } from '@solana/wallet-adapter-react'

type Props = {
  open: boolean
  onClose: () => void
}

const backdrop = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 }
}

const modal = {
  hidden: { opacity: 0, scale: 0.96, y: 20 },
  visible: { opacity: 1, scale: 1, y: 0 }
}

export const DepositModal = ({ open, onClose }: Props) => {
  const { setDepositConfirm } = useGeneralContext()

  const { publicKey, sendTransaction } = useWallet()

  const handleDeposit = async (amountSol: number, vaultPda: string) => {
    setDepositConfirm(true)
    const connection = new Connection('https://api.mainnet-beta.solana.com')

    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: publicKey!,
        toPubkey: new PublicKey(vaultPda),
        lamports: Math.round(amountSol * LAMPORTS_PER_SOL)
      })
    )

    const signature = await sendTransaction(transaction, connection)
    await connection.confirmTransaction(signature, 'confirmed')

    console.log('Deposit confirmed:', signature)
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* BACKDROP */}
          <motion.div
            variants={backdrop}
            initial='hidden'
            animate='visible'
            exit='hidden'
            onClick={onClose}
            className='fixed inset-0 bg-black/70 backdrop-blur-sm z-[90]'
          />

          {/* MODAL WRAPPER */}
          <motion.div
            className='fixed inset-0 z-[100] flex items-center justify-center px-4'
            initial='hidden'
            animate='visible'
            exit='hidden'
          >
            {/* MODAL */}
            <motion.div
              variants={modal}
              transition={{ duration: 0.25 }}
              onClick={e => e.stopPropagation()}
              className='
              w-full
              md:max-w-[400px]
              max-w-[360px]
              rounded-2xl
              border
              border-[#1f3c3c]
              bg-[#0d1f1f]
              shadow-[0_0_40px_rgba(0,0,0,0.6)]
              p-6
              flex
              flex-col
              gap-5
              '
            >
              {/* HEADER */}
              <div className='flex items-center justify-between'>
                <p className='text-white text-[14px] font-semibold tracking-wide'>
                  DEPOSIT FUNDS
                </p>

                <button onClick={onClose}>
                  <FiX className='text-[#6b8c8a]' size={16} />
                </button>
              </div>

              {/* SELECT ASSET */}
              <div className='flex flex-col gap-1'>
                <p className='text-[10px] text-[#B0E4DD4D] tracking-[1px] leading-[15px] uppercase font-[900]'>
                  SELECT ASSET
                </p>

                <div
                  className='
                  bg-[#00000066]
                  border
                  border-[#1c3535]
                  rounded-lg
                  px-3
                  py-3
                  flex
                  items-center
                  justify-between
                '
                >
                  <div className='flex items-center gap-2'>
                    <div className='h-[32px] w-[32px] flex justify-center items-center rounded-full bg-[#102221] border border-[#FFFFFF0D]'>
                      <span
                        className='h-[18px] w-[18px]  bg-center bg-cover  inline-block'
                        style={{
                          backgroundImage: `url("/images/whitethunder.svg")`
                        }}
                      ></span>
                    </div>
                    <span className='text-[20px] text-white font-[700]'>
                      Solana (SOL)
                    </span>
                  </div>

                  <span className='text-[#6b8c8a] text-xs'>▾</span>
                </div>
              </div>

              {/* AMOUNT */}
              <div className='flex flex-col gap-1'>
                <div className='flex justify-between'>
                  <p className='text-[10px] text-[#B0E4DD4D] tracking-[1px] leading-[15px] uppercase font-[900]'>
                    AMOUNT
                  </p>

                  <p className='text-[10px] text-[#B0E4DD4D] tracking-[1px] leading-[15px] uppercase font-[700]'>
                    Available: 152.08 SOL
                  </p>
                </div>

                <div
                  className='
                  bg-[#081a1a]
                  border
                  border-[#1c3535]
                  rounded-lg
                  px-3
                  py-3
                  flex
                  items-center
                  justify-between
                '
                >
                  <input
                    type='text'
                    placeholder='0.00'
                    className='
                    bg-transparent
                    outline-none
                    text-white
                    text-[14px]
                    w-full
                    placeholder:font-[900]
                    placeholder:text-[20px]
                    placeholder:text-[#FFFFFF0D]
                  '
                  />

                  <button
                    className='
                    ml-3
                    text-[10px]
                    px-2
                    py-1
                    rounded
                  bg-[#09211f]
                    text-[#6ef3d6]
                    border-[1px]
                    border-[#1f4d47]
                  '
                  >
                    MAX
                  </button>
                </div>
              </div>

              {/* FEE SECTION */}
              <div
                className='
                bg-[#081a1a]
                border
                border-[#1c3535]
                rounded-lg
                px-3
                py-3
                text-[11px]
                text-[#8fb3ae]
                flex
                flex-col
                gap-2
                '
              >
                <div className='flex justify-between text-[10px] font-[900] leading-[15px] tracking-[1px] text-[#B0E4DD33]'>
                  <span className=''>Estimated Impact</span>
                  <span className='text-white'>&lt;0.01%</span>
                </div>

                <div className='flex justify-between text-[10px] font-[900] leading-[15px] tracking-[1px] text-[#B0E4DD33]'>
                  <span className='flex justify-between text-[10px] font-[900] leading-[15px] tracking-[1px] text-[#B0E4DD33]'>
                    Network Fee
                  </span>
                  <span className='text-white'>~0.00004 SOL</span>
                </div>
              </div>

              {/* CONFIRM BUTTON */}
              <button
                onClick={() => {
                  // onClose()
                  handleDeposit(
                    1,
                    'FhZtVh3nL7y8sHjvXqj5z9w2a1b6cD4e5f6g7h8i9j0kLmN'
                  )
                }}
                className='
                mt-1
                w-full
                py-3
                rounded-xl
             font-[900]
              
                bg-[#14b8a6]
         
                hover:bg-[#0ea593]
                transition
                flex
                items-center
                justify-center
                gap-2
                leading-[24px]
                tracking-[3.2px]
                shadow-[0px_7px_10px_1px_rgb(14,165,147,0.3)]
                text-white
                text-[16px]
                uppercase
                '
              >
                CONFIRM DEPOSIT →
              </button>

              {/* FOOTER TEXT */}
              <p className='text-[9px] leading-[3.5px]  uppercase text-center text-[#B0E4DD1A]'>
                Secure transaction via Solana wallet signature
              </p>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
