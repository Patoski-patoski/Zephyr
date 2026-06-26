import { Outlet } from 'react-router-dom'
import { useAuthStore } from './auth.store'
import { useAuthReady } from './useAuthReady'
import { useGeneralContext } from '../../Context/GeneralContext'

export default function AuthGuard () {
  const authReady = useAuthReady()
  const authenticated = useAuthStore(s => s.authenticated)
  const { setWalletModal } = useGeneralContext()

  // ⏳ WAIT for Zustand rehydration
  if (!authReady) {
    return (
      <div className='min-h-[60vh] flex items-center justify-center text-white'>
        <div className='flex flex-col items-center gap-4'>
          <div className='w-10 h-10 border-2 border-teal-400 border-t-transparent rounded-full animate-spin' />
          <p className='text-sm text-[#5f7d84]'>Restoring session…</p>
        </div>
      </div>
    )
  }

  // 🔒 NOT authenticated → show inline auth gate
  if (!authenticated) {
    return (
      <div className='min-h-[60vh] flex items-center justify-center'>
        <div className='flex flex-col items-center gap-6 max-w-sm text-center'>
          <div className='w-16 h-16 rounded-2xl bg-[#0a1d20] border border-[#123c42] flex items-center justify-center'>
            <span className='text-3xl'>🔒</span>
          </div>
          <div>
            <h2 className='text-lg font-bold text-white mb-2'>
              Authentication Required
            </h2>
            <p className='text-sm text-[#5f7d84] leading-relaxed'>
              Connect your Solana wallet and sign in to access this page.
            </p>
          </div>
          <button
            onClick={() => setWalletModal(true)}
            className='bg-[#19d3c5] hover:opacity-90 transition text-black font-bold text-sm px-8 py-3 rounded-xl cursor-pointer'
          >
            CONNECT WALLET
          </button>
        </div>
      </div>
    )
  }

  // ✅ ALLOW ACCESS
  return <Outlet />
}
