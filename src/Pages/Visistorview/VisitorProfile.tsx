import { useState, useEffect, useMemo } from 'react'
import { useParams } from 'react-router-dom'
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

function isPublicKey(input: string): boolean {
  return /^[A-HJ-NP-Za-km-z1-9]{32,44}$/.test(input)
}

export default function VisitorProfile () {
  const { address } = useParams<Params>()
  const [vaultAddress, setVaultAddress] = useState<string | undefined>(undefined)
  const [resolving, setResolving] = useState(false)
  const [onChainAum, setOnChainAum] = useState<number | null>(null)

  const { connection } = useConnection()
  const { data: solPriceData } = useSolPrice()
  const solPrice = solPriceData?.price ?? 150

  const [prevAddress, setPrevAddress] = useState<string | undefined>(address)
  if (address !== prevAddress) {
    setPrevAddress(address)
    if (!address) {
      setVaultAddress(undefined)
    } else if (isPublicKey(address)) {
      setVaultAddress(address)
    }
  }

  useEffect(() => {
    if (!address || isPublicKey(address)) {
      return
    }

    const timer = setTimeout(() => {
      setResolving(true)
    }, 0)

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

    return () => clearTimeout(timer)
  }, [address])

  const { trader, loading, error } = useTraderProfile(vaultAddress)
  const isLoading = resolving || loading

  useEffect(() => {
    if (!trader?.vaultAddress || !trader.aum || trader.aum !== '$0') return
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
        ? `${(onChainAum / 1_000_000).toFixed(1)}M`
        : onChainAum >= 1_000
          ? `${(onChainAum / 1_000).toFixed(1)}K`
          : onChainAum.toFixed(0)
      return { ...trader, aum: `$${fmt}` }
    }
    return trader
  }, [trader, onChainAum])

  if (isLoading) return <ProfileSkeleton />
  if (error) return <div className='text-white'>{error}</div>
  if (!displayTrader) return <div className='text-white'>Trader not found</div>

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
