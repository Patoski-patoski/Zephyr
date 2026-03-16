// import { motion, AnimatePresence } from 'framer-motion'
// import { useWallet } from '@solana/wallet-adapter-react'
// import { useEffect, useRef } from 'react'

// type Props = {
//   open: boolean
//   onClose: () => void
// }

// export const CustomWalletModal = ({ open, onClose }: Props) => {
//   const { wallets, wallet, select, connect } = useWallet()
//   const justSelected = useRef(false)

//   // Watch for wallet changes and connect automatically
//   useEffect(() => {
//     if (wallet && justSelected.current) {
//       justSelected.current = false // reset immediately
//       connect()
//         .then(() => onClose())
//         .catch(err => {
//           console.error(err)
//           onClose()
//         })
//     }
//   }, [wallet, connect, onClose])

//   return (
//     <AnimatePresence>
//       {open && (
//         <>
//           {/* BACKDROP */}
//           <motion.div
//             className='fixed inset-0 bg-black/70 backdrop-blur-[2px] z-[90]'
//             onClick={onClose}
//             initial={{ opacity: 0 }}
//             animate={{ opacity: 1 }}
//             exit={{ opacity: 0 }}
//           />

//           {/* MODAL */}
//           <motion.div
//             className='fixed inset-0 z-[100] flex items-center justify-center'
//             initial={{ scale: 0.96, opacity: 0 }}
//             animate={{ scale: 1, opacity: 1 }}
//             exit={{ scale: 0.96, opacity: 0 }}
//           >
//             <div
//               className='
//                 w-[340px]
//                 rounded-2xl
//                 bg-[#22403f]
//                 border border-[#2a6b63]
//                 px-4 py-5
//               '
//               onClick={e => e.stopPropagation()}
//             >
//               {/* HEADER */}
//               <div className='flex items-start justify-between mb-4'>
//                 <div className='w-full flex flex-col gap-4'>
//                   <h3 className='text-[17px] font-[900] text-white'>
//                     Connect Wallet
//                   </h3>
//                   <div>
//                     <p className='text-[10px]  font-[700] text-white '>
//                       Select Wallet
//                     </p>
//                     {/* SELECT WALLET DIVIDER */}
//                     <div className='relative mb-4 mt-2 w-full'>
//                       {/* full line */}
//                       <div className='h-px w-full bg-[#303c62]' />

//                       {/* active indicator */}
//                       <div className='absolute left-0 top-0 h-[2px] w-10 bg-white rounded-full' />
//                     </div>
//                   </div>
//                 </div>

//                 <button
//                   onClick={onClose}
//                   className='text-[#9fd5cc] hover:text-white transition'
//                 >
//                   ✕
//                 </button>
//               </div>
//               {/* SECURITY NOTICE */}
//               <p className='mb-4 text-[11px] leading-relaxed text-[#b7e9df] bg-[#03463d]'>
//                 Choose your preferred wallet to start trading on Solana. Your
//                 privacy and security are our top priorities.
//               </p>
//               <div className='mb-4  bg-[#03463d] p-3 '>
//                 <p className='text-[11px] font-semibold text-[#7fffd4] mb-1'>
//                   🔒 Non-Custodial Security
//                 </p>
//                 <p className='text-[10px] text-[#b7e9df] leading-relaxed'>
//                   Zephyr never has access to your private keys or funds. All
//                   transactions are signed by you.
//                 </p>
//               </div>
//               {/* WALLET LIST */}
//               <div className='flex flex-col gap-2'>
//                 {wallets.map(w => (
//                   <button
//                     key={w.adapter.name}
//                     // onClick={() => {
//                     //   select(wallet.adapter.name)
//                     //   onClose()
//                     // }}
//                     onClick={() => {
//                       justSelected.current = true // ✅ mark as intentional
//                       select(w.adapter.name) // (rename map variable to 'w' — see below)
//                     }}
//                     // Before
//                     // disabled={wallet.readyState !== 'Installed'}
//                     // After
//                     disabled={
//                       w.readyState !== 'Installed' &&
//                       w.readyState !== 'Loadable'
//                     }
//                     className='
//                       flex items-center justify-between
//                       rounded-lg
//                       px-3 py-2.5
//                       bg-[#03463d]
//                       hover:bg-[#13443e]
//                       transition
//                     '
//                   >
//                     {/* LEFT */}
//                     <div className='flex items-center gap-3'>
//                       <img
//                         src={w.adapter.icon}
//                         alt={w.adapter.name}
//                         className='h-5 w-5'
//                       />

//                       <div className='flex flex-col items-start'>
//                         <span className='text-[11px] font-semibold text-white'>
//                           {w.adapter.name}
//                         </span>

//                         {w.adapter.name === 'Phantom' && (
//                           <span className='text-[9px] text-[#00f5c4]'>
//                             Recommended
//                           </span>
//                         )}
//                       </div>
//                     </div>

//                     {/* RIGHT ARROW */}
//                     <span className='text-[#6f9f97] text-sm'>→</span>
//                   </button>
//                 ))}
//               </div>
//               {/* FOOTER */}
//               <p className='mt-4 text-center text-[10px] text-[#9fd5cc]'>
//                 New to Solana?
//                 <span className='ml-1 text-[#00f5c4] cursor-pointer hover:underline'>
//                   Learn how to set up a wallet
//                 </span>
//               </p>
//             </div>
//           </motion.div>
//         </>
//       )}
//     </AnimatePresence>
//   )
// }
import { motion, AnimatePresence } from 'framer-motion'
import { useWallet } from '@solana/wallet-adapter-react'

type Props = {
  open: boolean
  onClose: () => void
}

export const CustomWalletModal = ({ open, onClose }: Props) => {
  const { wallets, select, connect, disconnect, wallet } = useWallet()

  // ← removed connect, wallet, ref

  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

  const visibleWallets = isMobile
    ? wallets.filter(w => w.adapter.name === 'Mobile Wallet Adapter')
    : wallets.filter(w => w.adapter.name !== 'Mobile Wallet Adapter')

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className='fixed inset-0 bg-black/70 backdrop-blur-[2px] z-[90]'
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          <motion.div
            className='fixed inset-0 z-[100] flex items-center justify-center'
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
          >
            <div
              className='w-[340px] rounded-2xl bg-[#22403f] border border-[#2a6b63] px-4 py-5'
              onClick={e => e.stopPropagation()}
            >
              <div className='flex items-start justify-between mb-4'>
                <div className='w-full flex flex-col gap-4'>
                  <h3 className='text-[17px] font-[900] text-white'>
                    Connect Wallet
                  </h3>
                  <div>
                    <p className='text-[10px] font-[700] text-white'>
                      Select Wallet
                    </p>
                    <div className='relative mb-4 mt-2 w-full'>
                      <div className='h-px w-full bg-[#303c62]' />
                      <div className='absolute left-0 top-0 h-[2px] w-10 bg-white rounded-full' />
                    </div>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className='text-[#9fd5cc] hover:text-white transition'
                >
                  ✕
                </button>
              </div>

              <p className='mb-4 text-[11px] leading-relaxed text-[#b7e9df] bg-[#03463d]'>
                Choose your preferred wallet to start trading on Solana. Your
                privacy and security are our top priorities.
              </p>

              <div className='mb-4 bg-[#03463d] p-3'>
                <p className='text-[11px] font-semibold text-[#7fffd4] mb-1'>
                  🔒 Non-Custodial Security
                </p>
                <p className='text-[10px] text-[#b7e9df] leading-relaxed'>
                  Zephyr never has access to your private keys or funds. All
                  transactions are signed by you.
                </p>
              </div>

              <div className='flex flex-col gap-2'>
                {visibleWallets.map(w => (
                  <button
                    key={w.adapter.name}
                    onClick={async () => {
                      try {
                        if (wallet) await disconnect()
                      } catch {
                        // ignore — just resetting stuck adapter state
                      }

                      select(w.adapter.name)
                      await new Promise(r => setTimeout(r, 100))

                      try {
                        await connect()
                      } catch (err) {
                        console.error(err)
                      }
                      onClose()
                    }}
                    disabled={
                      w.readyState !== 'Installed' &&
                      w.readyState !== 'Loadable'
                    }
                    className='
                      flex items-center justify-between
                      rounded-lg px-3 py-2.5
                      bg-[#03463d] hover:bg-[#13443e]
                      transition
                      disabled:opacity-40 disabled:cursor-not-allowed
                    '
                  >
                    <div className='flex items-center gap-3'>
                      <img
                        src={w.adapter.icon}
                        alt={w.adapter.name}
                        className='h-5 w-5'
                      />
                      <div className='flex flex-col items-start'>
                        <span className='text-[11px] font-semibold text-white'>
                          {w.adapter.name === 'Mobile Wallet Adapter'
                            ? 'Connect Wallet App'
                            : w.adapter.name}
                        </span>
                        {w.adapter.name === 'Phantom' && (
                          <span className='text-[9px] text-[#00f5c4]'>
                            Recommended
                          </span>
                        )}
                      </div>
                    </div>
                    <span className='text-[#6f9f97] text-sm'>→</span>
                  </button>
                ))}
              </div>

              <p className='mt-4 text-center text-[10px] text-[#9fd5cc]'>
                New to Solana?
                <span className='ml-1 text-[#00f5c4] cursor-pointer hover:underline'>
                  Learn how to set up a wallet
                </span>
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
