import { useState, useEffect, useMemo } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useConnection } from '@solana/wallet-adapter-react'
import { PublicKey } from '@solana/web3.js'

import { ProfileSkeleton } from './components/Skeletons'
import ProfileHeader from './components/ProfileHeader'
import StatsGrid from './components/StatsGrid'
import PerformanceSection from './components/PerformanceSection'
import RiskSection from './components/RiskSection'
import { useTraderProfile } from '../../features/dashboard/dashboardComponents/sidenavPages/Leaderboard/useLeaderboard'
import { useSolPrice } from '../../core/hooks/usePrice'
import { API_BASE } from '../../core/query/authClient'

type Params = {
  address?: string
}

function isValidSolanaAddress(input: string): boolean {
  if (!input || input.length < 32 || input.length > 44) return false
  try {
    new PublicKey(input)
    return true
  } catch {
    return false
  }
}

export default function VisitorProfile () {
  const { address } = useParams<Params>()
  const [vaultAddress, setVaultAddress] = useState<string | undefined>(undefined)
  const [resolving, setResolving] = useState(false)
  const [onChainAum, setOnChainAum] = useState<number | null>(null)

  const { connection } = useConnection()
  const { data: solPriceData } = useSolPrice()
  const solPrice = solPriceData?.price ?? 150

  // Standardize vaultAddress resolution
  useEffect(() => {
    if (!address) {
      setVaultAddress(undefined)
      return
    }

    if (isValidSolanaAddress(address)) {
      setVaultAddress(address)
      setResolving(false)
      return
    }

    // It's a username - resolve to wallet
    setResolving(true)
    fetch(`${API_BASE}/api/users/by-username/${encodeURIComponent(address)}`)
      .then(res => res.json())
      .then(data => {
        if (data.success && data.user) {
          setVaultAddress(data.user.walletAddress)
        } else {
          setVaultAddress(undefined)
        }
      })
      .catch(() => {
        setVaultAddress(undefined)
      })
      .finally(() => setResolving(false))
  }, [address])

  const { trader, loading, error } = useTraderProfile(vaultAddress)
  const isLoading = resolving || loading

  useEffect(() => {
    if (!trader?.vaultAddress || !trader.aum || trader.aum === '$0') return
    const fetchOnChain = async () => {
      try {
        const pk = new PublicKey(trader.vaultAddress!)
        const balanceLamports = await connection.getBalance(pk)
        const aumUsd = (balanceLamports / 1e9) * solPrice
        if (aumUsd > 0) setOnChainAum(aumUsd)
      } catch { /* ignore */ }
    }
    fetchOnChain()
  }, [trader?.vaultAddress, trader?.aum, connection, solPrice])

  const displayTrader = useMemo(() => {
    if (!trader) return null
    if (onChainAum !== null) {
      const fmt = onChainAum >= 1_000_000
        ? `${(onChainAum / 1_000_000).toFixed(2)}M`
        : onChainAum >= 1_000
          ? `${(onChainAum / 1_000).toFixed(2)}K`
          : onChainAum.toFixed(2)
      return { ...trader, aum: `$${fmt}` }
    }
    return trader
  }, [trader, onChainAum])

  if (isLoading) return <ProfileSkeleton />

  if (error || !displayTrader) {
    return (
      <div className='min-h-screen bg-[#061414] text-white flex flex-col items-center justify-center p-6'>
        <div className='bg-[#0b2c2c] border border-white/10 rounded-2xl p-8 max-w-md w-full text-center shadow-2xl'>
          <div className='bg-red-500/20 text-red-400 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6'>
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className='text-2xl font-bold mb-2'>Trader Not Found</h2>
          <p className='text-gray-400 mb-8'>
            The profile you are looking for does not exist or hasn't created a master vault yet.
          </p>
          <Link 
            to="/leaderboard"
            className='inline-block bg-teal-600 hover:bg-teal-500 text-white font-bold py-3 px-8 rounded-xl transition active:scale-95'
          >
            Back to Leaderboard
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className='min-h-screen bg-[#061414] text-white p-4 md:p-6 pb-40 lg:pb-0'>
      <div className='max-w-7xl mx-auto space-y-6'>
        <ProfileHeader trader={displayTrader} />
        <StatsGrid trader={displayTrader} />
        <PerformanceSection trader={displayTrader} />
        <RiskSection trader={displayTrader} />
      </div>
    </div>
  )
}
