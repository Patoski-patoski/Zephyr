import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLiveTradeStore } from './useLiveTradeStore'
import { ExitPositionModal } from './ExitPositionModal'
import { useWallet } from '@solana/wallet-adapter-react'
import { useGeneralContext } from '../../../../../Context/GeneralContext'
import { TierBadge } from '../../../../../Pages/Components/TierBadge'
import { useRecentTrades, useCopierTrades, useMasterTrades, type Trade, getTierLabel } from '../../../../trades/useTrades'
import { ActiveTradeSkeleton } from './LiveTradeSkeletons'
import { useSolPrice } from '../../../../../core/hooks/usePrice'
import { profileUrl } from '../../../../../utils/formatters'
import { useUserVaults } from '../../../../master/useUserVaults'
import { useTokenMetadata } from '../../../../../core/hooks/useTokenMetadata'
import { TokenLogo } from '../../../../../shared/TokenLogo'

import { explorerClusterParam } from '../../../../../core/config/solanaWallet'

const SOLSCAN_BASE_URL = `https://solscan.io/tx`

type Stat = {
  label: string
  value: string
  sub: string
  green?: boolean
}

type CallTradeMeta = {
  active: boolean
  openedAt: string
  masterTrader?: string
  masterVaultPda?: string
  vaultPda?: string
  protectionActive: boolean
}

type Position = {
  pair: string
  type: 'BUY' | 'SELL'
  mirror: string
  entry: string
  current: string
  allocation: string
  pnl: string
  pnlPercent: string
  drawdown: string
  tp: string
  sl: string
  opened: string
  mode: 'copier' | 'master'
  callTrade: CallTradeMeta
  tokenInAddress: string
  tokenOutAddress: string
  masterVaultPda?: string
  vaultPda: string
}
const toNumber = (val: unknown): number => {
  if (typeof val === 'number') return val
  if (typeof val === 'string') return parseFloat(val)
  return 0
}

// const formatAmount = (val: unknown) => toNumber(val).toFixed(2)


const LiveTrade = () => {
  const { connected, publicKey } = useWallet()
  const { setWalletModal } = useGeneralContext()
  const { data: solPriceData } = useSolPrice()
  const solPrice = solPriceData?.price ?? 150
  const { masterVault, copierVaults } = useUserVaults()

  const { activeTab, setActiveTab } = useLiveTradeStore()
  const [selectedPosition, setSelectedPosition] = useState<Position | null>(
    null
  )

  const { trades: recentTrades, loading: tradesLoading, error: tradesError, refetch: refetchRecent } = useRecentTrades(20)
  const { trades: copierTrades, refetch: refetchCopier } = useCopierTrades(
    publicKey?.toBase58() || '',
    100
  )
  const { trades: masterTrades, refetch: refetchMaster } = useMasterTrades(
    publicKey?.toBase58() || '',
    100
  )

  const allTradeMints = useMemo(() => {
    const mints = new Set<string>()
    for (const t of [...copierTrades, ...recentTrades, ...masterTrades]) {
      mints.add(t.tokenIn)
      mints.add(t.tokenOut)
    }
    // Include all active multi-position mints
    masterVault?.activePositions?.forEach(pos => {
      if (pos.assetMint) mints.add(pos.assetMint)
    })
    // Include all physically held mints
    masterVault?.physicalPositions?.forEach(pos => {
      if (pos.mint) mints.add(pos.mint)
    })
    return [...mints]
  }, [copierTrades, recentTrades, masterTrades, masterVault?.activePositions, masterVault?.physicalPositions])

  const { metadata } = useTokenMetadata(allTradeMints)

  const refreshTrades = useCallback(() => {
    refetchRecent()
    if (publicKey) {
      refetchCopier()
      refetchMaster()
    }
  }, [refetchRecent, refetchCopier, refetchMaster, publicKey])

  useEffect(() => {
    const interval = setInterval(() => {
      if (!document.hidden) refreshTrades()
    }, 10000)
    return () => clearInterval(interval)
  }, [refreshTrades])

  const formatWallet = (wallet: string) => {
    if (!wallet || wallet.length < 10) return wallet
    return `${wallet.slice(0, 4)}...${wallet.slice(-4)}`
  }

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString)
    const now = new Date()
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000)
    if (seconds < 60) return `${seconds}s ago`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
    return `${Math.floor(seconds / 86400)}d ago`
  }

  const getTokenSymbol = useCallback((address: string, preResolved?: string) => {
    return preResolved || metadata[address]?.symbol || `${address.slice(0, 4)}..${address.slice(-4)}`
  }, [metadata])


  const formatAmount = useCallback((val: unknown) => toNumber(val).toFixed(2), [])

  const liveTraders = useMemo(() => recentTrades.map((trade: Trade) => {
    const isMaster = trade.vaultType === 'MASTER'
    const trader = isMaster
      ? trade.masterExecutionVault?.user?.displayName || formatWallet(trade.masterExecutionVault?.masterWallet || '')
      : trade.copierVault?.copier?.displayName || formatWallet(trade.copierVault?.copier?.walletAddress || '')
    
    const avatar = isMaster
      ? trade.masterExecutionVault?.user?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${trade.masterExecutionVault?.masterWallet}`
      : trade.copierVault?.copier?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${trade.copierVault?.copier?.walletAddress}`
    
    const tierLabel = getTierLabel(trade.masterExecutionVault?.currentTier)
    const pair = `${getTokenSymbol(trade.tokenIn, trade.tokenInSymbol)}/${getTokenSymbol(trade.tokenOut, trade.tokenOutSymbol)}`
    
    const action = trade.status === 'CONFIRMED' 
      ? (getTokenSymbol(trade.tokenIn, trade.tokenInSymbol) === 'SOL' ? 'BUY' : 'SELL')
      : 'PENDING'
    
    const tokenInSymbol = getTokenSymbol(trade.tokenIn, trade.tokenInSymbol)
    const amountStr = `${formatAmount(trade.amountInDecimal)} ${tokenInSymbol}`
    
    return {
      name: trader,
      avatar,
      tier: tierLabel,
      pair,
      action: action as 'BUY' | 'SELL' | 'PENDING',
      amount: amountStr,
      status: trade.status === 'CONFIRMED' ? 'EXECUTED' : trade.status === 'PENDING' ? 'PENDING' : 'FAILED',
      time: formatTimeAgo(trade.executedAt),
      signature: trade.signature,
    }
   
  }), [recentTrades, getTokenSymbol, formatAmount])

  const SOL_MINT = 'So11111111111111111111111111111111111111112'
  const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

  const positions: Position[] = useMemo(() => {
    const result: Position[] = []
    const activeVaultPositions = masterVault?.activePositions || []

    // 1. Master vault positions from on-chain state (multi-position support)
    activeVaultPositions.forEach((pos) => {
      const state = String(pos.state || '').toLowerCase()
      const isOpen = state === 'open' || state === 'partialclosed'

      if (isOpen && pos.assetMint && pos.assetMint !== SOL_MINT) {
        const assetSymbol = getTokenSymbol(pos.assetMint)
        const entryPrice = pos.entryPrice / 1_000_000
        const physToken = masterVault?.physicalPositions?.find(
          (p) => p.mint.toLowerCase() === pos.assetMint.toLowerCase()
        ) || masterVault?.physicalPositions?.find(
          (p) => p.mint.toLowerCase().includes(pos.assetMint.toLowerCase().slice(0, 8))
        );
        const decimals = metadata[pos.assetMint]?.decimals ?? 6;
        const size =
          physToken?.amount ?? pos.size / Math.pow(10, decimals);
        const currentPriceVal = metadata[pos.assetMint]?.usdPrice || 0
        const pnl = (currentPriceVal - entryPrice) * size
        const pnlPct = entryPrice > 0 ? ((currentPriceVal - entryPrice) / entryPrice) * 100 : 0

        const tpBps = masterVault?.takeProfitTriggerBps || 0
        const slBps = masterVault?.stopLossTriggerBps || 0

        result.push({
          pair: `${assetSymbol}/SOL`,
          type: 'BUY',
          mirror: 'Self (Master)',
          entry: entryPrice > 0 ? `$${entryPrice.toFixed(2)}` : '--',
          current: currentPriceVal > 0 ? `$${currentPriceVal.toFixed(2)}` : '--',
          allocation: `${size.toFixed(4)} ${assetSymbol}`,
          pnl: `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`,
          pnlPercent: `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`,
          drawdown: pnl < 0 ? `${Math.abs(pnlPct).toFixed(1)}%` : '0.0%',
          tp: !tpBps || tpBps <= 0 ? 'N/A' : `${(tpBps / 100).toFixed(1)}%`,
          sl: !slBps || slBps <= 0 ? 'N/A' : `${(slBps / 100).toFixed(1)}%`,
          opened: formatTimeAgo(new Date(pos.lastUpdated * 1000).toISOString()),
          mode: 'master',
          callTrade: {
            active: true,
            openedAt: formatTimeAgo(new Date(pos.lastUpdated * 1000).toISOString()),
            masterTrader: 'Self',
            protectionActive: false,
          },
          tokenInAddress: SOL_MINT,
          tokenOutAddress: pos.assetMint,
          masterVaultPda: masterVault?.vaultPda,
          vaultPda: masterVault?.vaultPda || '',
        })
      }
    })

    // 1b. Fail-safe: Check physical on-chain balances (The Solscan Source of Truth)
    masterVault?.physicalPositions?.forEach(phys => {
      const alreadyListed = result.find(p => p.tokenOutAddress === phys.mint);
      if (!alreadyListed) {
        const assetSymbol = getTokenSymbol(phys.mint);
        const currentPriceVal = metadata[phys.mint]?.usdPrice || 0;

        // Try to find the most recent entry price from ALL user trade history
        const allUserTrades = [...masterTrades, ...copierTrades];
        const relevantTrade = allUserTrades
          .filter(t => t.tokenOut.toLowerCase() === phys.mint.toLowerCase())
          .sort((a, b) => {
            const timeA = new Date(a.executedAt).getTime();
            const timeB = new Date(b.executedAt).getTime();
            return timeB - timeA; // Newest first
          })[0];

        let entryPrice = 0;
        let entryPriceStr = '--';
        let pnlStr = '--';
        let pnlPctStr = '--';
        let drawdown = '0.0%';

        if (relevantTrade) {
          const amtIn = toNumber(relevantTrade.amountInDecimal);
          const amtOut = toNumber(relevantTrade.amountOutDecimal);
          const rawOracle = relevantTrade.oraclePrice && relevantTrade.oraclePrice > 0 ? relevantTrade.oraclePrice : 0;
          const computedEntry = amtIn > 0 && amtOut > 0 ? (amtIn * solPrice) / amtOut : 0;
          entryPrice = rawOracle || computedEntry;
          
          if (entryPrice > 0) {
            entryPriceStr = `$${entryPrice.toFixed(2)}`;
            if (currentPriceVal > 0) {
              const pnl = (currentPriceVal - entryPrice) * phys.amount;
              const pnlPct = ((currentPriceVal - entryPrice) / entryPrice) * 100;
              pnlStr = `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`;
              pnlPctStr = `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`;
              if (pnlPct < 0) drawdown = `${Math.abs(pnlPct).toFixed(1)}%`;
            }
          }
        }

        const tpBps = masterVault?.takeProfitTriggerBps || 0;
        const slBps = masterVault?.stopLossTriggerBps || 0;

        result.push({
          pair: `${assetSymbol}/SOL`,
          type: 'BUY',
          mirror: 'Self (Master)',
          entry: entryPriceStr,
          current: currentPriceVal > 0 ? `$${currentPriceVal.toFixed(2)}` : '--',
          allocation: `${phys.amount.toFixed(4)} ${assetSymbol}`,
          pnl: pnlStr,
          pnlPercent: pnlPctStr,
          drawdown: drawdown,
          tp: !tpBps || tpBps <= 0 ? 'N/A' : `${(tpBps / 100).toFixed(1)}%`,
          sl: !slBps || slBps <= 0 ? 'N/A' : `${(slBps / 100).toFixed(1)}%`,
          opened: relevantTrade ? formatTimeAgo(relevantTrade.executedAt) : 'Detected On-Chain',
          mode: 'master',
          callTrade: {
            active: true,
            openedAt: relevantTrade ? formatTimeAgo(relevantTrade.executedAt) : 'N/A',
            masterTrader: 'Self',
            protectionActive: false,
          },
          tokenInAddress: SOL_MINT,
          tokenOutAddress: phys.mint,
          masterVaultPda: masterVault?.vaultPda,
          vaultPda: masterVault?.vaultPda || '',
        });
      }
    });

    // 2. Copier vault positions derived from trade history
    const vaultGroups = new Map<string, typeof copierTrades>()
    for (const trade of copierTrades) {
      const existing = vaultGroups.get(trade.vaultPda) || []
      existing.push(trade)
      vaultGroups.set(trade.vaultPda, existing)
    }

    for (const [, trades] of vaultGroups) {
      const sorted = [...trades].sort(
        (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
      )

      let currentHolding: string | null = null
      let lastOpenTrade: (typeof copierTrades)[0] | null = null

      for (const trade of sorted) {
        const isBuyTrade = trade.tokenIn === SOL_MINT || trade.tokenIn === USDC_MINT
        const isSellTrade = trade.tokenOut === SOL_MINT

        if (isSellTrade) {
          currentHolding = SOL_MINT
          lastOpenTrade = null
        } else if (isBuyTrade) {
          currentHolding = trade.tokenOut
          lastOpenTrade = trade
        } else {
          currentHolding = trade.tokenOut
          lastOpenTrade = trade
        }
      }

      if (currentHolding && currentHolding !== SOL_MINT && lastOpenTrade) {
        const trade = lastOpenTrade
        // const tokenInSymbol = getTokenSymbol(trade.tokenIn, trade.tokenInSymbol)
        const tokenOutSymbol = getTokenSymbol(trade.tokenOut, trade.tokenOutSymbol)
        const amountIn = toNumber(trade.amountInDecimal)
        const amountOut = toNumber(trade.amountOutDecimal)

        const rawOraclePrice = trade.oraclePrice && trade.oraclePrice > 0 ? trade.oraclePrice : 0
        const computedEntry = amountIn > 0 && amountOut > 0 ? (amountIn * solPrice) / amountOut : 0
        const positionEntryPrice = rawOraclePrice || computedEntry
        const priceOut = metadata[trade.tokenOut]?.usdPrice || 0

        let tradePnl = 0
        let tradePnlPercent = 0
        if (positionEntryPrice > 0 && priceOut > 0) {
          tradePnl = amountOut * (priceOut - positionEntryPrice)
          tradePnlPercent = ((priceOut - positionEntryPrice) / positionEntryPrice) * 100
        }

        const tpBps = trade.copierVault?.takeProfitTriggerBps || 0
        const slBps = trade.copierVault?.stopLossTriggerBps || 0

        result.push({
          pair: `${tokenOutSymbol}/SOL`,
          type: 'BUY',
          mirror: trade.masterExecutionVault?.user?.displayName ||
            formatWallet(trade.masterExecutionVault?.masterWallet || ''),
          entry: positionEntryPrice > 0 ? `$${positionEntryPrice.toFixed(2)}` : '--',
          current: priceOut > 0 ? `$${priceOut.toFixed(2)}` : '--',
          allocation: `${toNumber(trade.amountOutDecimal).toFixed(4)} ${tokenOutSymbol}`,
          pnl: `${tradePnl >= 0 ? '+' : ''}$${tradePnl.toFixed(2)}`,
          pnlPercent: `${tradePnlPercent >= 0 ? '+' : ''}${tradePnlPercent.toFixed(1)}%`,
          drawdown: tradePnl < 0 ? `${Math.abs(tradePnlPercent).toFixed(1)}%` : '0.0%',
          tp: !tpBps || tpBps <= 0 ? 'N/A' : `${(tpBps / 100).toFixed(1)}%`,
          sl: !slBps || slBps <= 0 ? 'N/A' : `${(slBps / 100).toFixed(1)}%`,
          opened: formatTimeAgo(trade.executedAt),
          mode: 'copier',
          callTrade: {
            active: false,
            openedAt: formatTimeAgo(trade.executedAt),
            masterTrader: trade.masterTradeId || '',
            protectionActive: false,
          },
          tokenInAddress: trade.tokenIn,
          tokenOutAddress: trade.tokenOut,
          vaultPda: trade.vaultPda,
        })
      }
    }

    return result
  }, [copierTrades, masterVault?.activePositions, masterVault?.physicalPositions, getTokenSymbol, formatAmount,
      metadata, solPrice, masterTrades, masterVault?.vaultPda, masterVault?.takeProfitTriggerBps, masterVault?.stopLossTriggerBps])

  const activeAllocation = useMemo(() => {
    const masterBal = Number(masterVault?.balance || 0)
    const copierBal = copierVaults?.reduce((acc, vault) => acc + Number(vault.balance || 0), 0) || 0
    return masterBal + copierBal
  }, [masterVault?.balance, copierVaults])

  const totalPnlAgg = useMemo(() => {
    let pnl = 0
    let entryValue = 0

    // Standard DeFi Metric: Aggregating Unrealized PNL for open positions only
    positions.forEach(pos => {
      const pnlVal = parseFloat(pos.pnl.replace('$', '').replace('+', ''))
      const entryPriceVal = parseFloat(pos.entry.replace('$', ''))
      const sizeStr = pos.allocation.split(' ')[0]
      const sizeVal = parseFloat(sizeStr)
      
      if (!isNaN(pnlVal)) pnl += pnlVal
      if (!isNaN(entryPriceVal) && !isNaN(sizeVal)) {
        entryValue += entryPriceVal * sizeVal
      }
    })

    return {
      totalPnl: pnl,
      totalPnlPercent: entryValue > 0 ? (pnl / entryValue) * 100 : 0,
      totalDrawdown: pnl < 0 && entryValue > 0 ? Math.abs((pnl / entryValue) * 100) : 0,
    }
  }, [positions])

  const stats: Stat[] = useMemo(() => [
    {
      label: 'TOTAL VAULT BALANCE',
      value: `${activeAllocation.toFixed(2)} SOL`,
      sub: `~$${(activeAllocation * solPrice).toFixed(2)} USD`
    },
    {
      label: 'UNREALIZED PNL',
      value: totalPnlAgg.totalPnl >= 0 ? `+$${totalPnlAgg.totalPnl.toFixed(2)}` : `-$${Math.abs(totalPnlAgg.totalPnl).toFixed(2)}`,
      sub: `${totalPnlAgg.totalPnlPercent >= 0 ? '+' : ''}${totalPnlAgg.totalPnlPercent.toFixed(1)}% Total`,
      green: totalPnlAgg.totalPnl >= 0
    },
    {
      label: 'MAX DRAWDOWN',
      value: totalPnlAgg.totalDrawdown > 0 ? `${totalPnlAgg.totalDrawdown.toFixed(1)}%` : '0.0%',
      sub: 'Current Session'
    },
    {
      label: 'ACTIVE POSITIONS',
      value: String(positions.length),
      sub: '0 Pending Exits'
    }
  ], [activeAllocation, solPrice, totalPnlAgg, positions.length])

  // 🔥 Filter based on active tab
  // const filteredTrades =
  //   activeTab === 'all'
  //     ? liveTraders
  //     : liveTraders.filter(trader => trader.name === '@sol_whale') // simulate "my positions"
  // const { masterMode, callTrade } = useTradingModeStore()
  return (
    <div className='min-h-screen text-white  mb-48 lg:mb-0'>
      {/* Header */}
      <div className='flex justify-between items-center mb-8 bg-[#091114] p-8 flex-col lg:flex-row gap-5'>
        <div>
          <h1 className='text-[30px] font-bold'>LIVE TRADES</h1>
          <p className='text-sm text-[#B0E4DD80] text-[13px] font-[500]'>
            Real-time execution layer across the Zephyr protocol.
          </p>
        </div>

        {/* 🔥 Toggle Switch */}
        <div className='flex bg-[#0B2025] p-1 rounded-xl border border-teal-900/40'>
          <button
            onClick={() => setActiveTab('allTrades')}
            className={`flex justify-between items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
              activeTab === 'allTrades'
                ? 'bg-teal-500 text-white shadow-[0_0_20px_rgba(20,184,166,0.4)]'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <span
              style={{ backgroundImage: `url("/images/all.svg")` }}
              className='bg-center bg-cover h-[12px] w-[12px]'
            ></span>
            <span> All Zephyr Trades</span>
          </button>

          <button
            onClick={() => setActiveTab('positions')}
            className={`flex justify-between items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
              activeTab === 'positions'
                ? 'bg-teal-500 text-white shadow-[0_0_20px_rgba(20,184,166,0.4)]'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <span
              style={{ backgroundImage: `url("/images/trendd.svg")` }}
              className='bg-center bg-cover h-[12px] w-[12px]'
            ></span>
            <span className='text-white'> My Positions </span>
          </button>
        </div>
      </div>
      {activeTab === 'allTrades' && (
        <div className='w-full px-4 md:px-8 '>
          {/* Scroll Wrapper */}
          <div className='overflow-x-auto'>
            <div className='min-w-[900px]'>
              {/* Table Head */}
              <div className='grid grid-cols-4 text-xs text-[#B0E4DD4D] font-[900] px-4 mb-3'>
                <span>TRADER</span>
                <span>TRADE DETAILS</span>
                <span>EXECUTION</span>
                <span className='text-right'>EXPLORER</span>
              </div>

              {/* Loading */}
              {tradesLoading && (
                <div className='space-y-4'>
                  {[1, 2, 3].map(i => (
                    <ActiveTradeSkeleton key={i} />
                  ))}
                </div>
              )}

              {/* Error */}
              {!tradesLoading && tradesError && (
                <div className='flex flex-col items-center justify-center py-16 gap-4'>
                  <p className='text-red-400 text-sm'>Failed to load recent trades</p>
                  <button
                    onClick={() => refetchRecent()}
                    className='px-4 py-2 text-sm bg-teal-500/20 text-teal-400 rounded-lg hover:bg-teal-500/30 transition'
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Empty */}
              {!tradesLoading && !tradesError && liveTraders.length === 0 && (
                <div className='flex flex-col items-center justify-center py-16 gap-3'>
                  <span
                    className='bg-center bg-cover h-[40px] w-[40px] opacity-40'
                    style={{ backgroundImage: `url("/images/all.svg")` }}
                  ></span>
                  <p className='text-gray-400 text-sm'>No recent trades found</p>
                  <p className='text-gray-500 text-xs'>Trades from the last 7 days will appear here</p>
                </div>
              )}

              {/* Trades */}
              {!tradesLoading && !tradesError && liveTraders.length > 0 && (
              <div className='space-y-4'>
                {liveTraders.map((trader, index) => (
                  <div
                    key={index}
                    className='grid grid-cols-4 items-center px-4 py-4 rounded-xl 
            bg-[#102221] border border-teal-900/40 
            hover:border-teal-500/40 transition'
                  >
                    {/* Trader */}
                    <div className='flex items-center gap-2'>
                      <div className='rounded-lg bg-[#00000066] py-2 px-3 overflow-hidden'>
                        <img
                          src={trader.avatar}
                          alt=''
                          className='h-[20px] w-[20px] rounded object-cover'
                        />
                      </div>

                      <div className='flex flex-col gap-1'>
                        <p className='font-semibold text-sm md:text-base'>
                          {trader.name}
                        </p>
                        <TierBadge tierLabel={trader.tier} size='sm' />
                      </div>
                    </div>

                    {/* Trade Details */}
                    <div>
                      <div className='flex items-center gap-2'>
                        <span className='font-semibold text-sm'>
                          {trader.pair}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-1 rounded ${
                            trader.action === 'BUY'
                              ? 'bg-green-600/20 text-green-400'
                              : trader.action === 'SELL'
                              ? 'bg-red-600/20 text-red-400'
                              : 'bg-yellow-600/20 text-yellow-400'
                          }`}
                        >
                          {trader.action}
                        </span>
                      </div>
                      <p className='text-sm text-gray-400'>{trader.amount}</p>
                    </div>

                    {/* Execution */}
                    <div>
                      <div className={`font-semibold text-sm flex items-center gap-2 ${
                        trader.status === 'EXECUTED' 
                          ? 'text-green-400' 
                          : trader.status === 'FAILED'
                          ? 'text-red-400'
                          : 'text-yellow-400'
                      }`}>
                        <span
                          className='bg-center bg-cover h-[16px] w-[16px]'
                          style={{
                            backgroundImage: trader.status === 'EXECUTED' 
                              ? `url("/images/greencheck.svg")` 
                              : trader.status === 'FAILED'
                              ? `url("/images/redx.svg")`
                              : `url("/images/pending.svg")`
                          }}
                        ></span>
                        <span className='italic capitalize'>{trader.status}</span>
                      </div>

                      <div className='text-xs text-gray-400 flex items-center gap-2'>
                        <span
                          className='bg-center bg-cover h-[12px] w-[12px]'
                          style={{
                            backgroundImage: `url("/images/time.svg")`
                          }}
                        ></span>
                        <span>{trader.time}</span>
                      </div>
                    </div>

                    {/* Verification */}
                    <div className='flex justify-end'>
                      <Link
                        to={`${SOLSCAN_BASE_URL}/${trader.signature}${explorerClusterParam}`}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='flex items-center gap-3 px-3 py-1 
              bg-[#00000066] rounded-lg text-xs text-gray-300 
              border border-teal-800 whitespace-nowrap hover:text-teal-400 transition'
                      >
                        <p>{formatWallet(trader.signature)}</p>
                        <span
                          className='bg-center bg-cover h-[12px] w-[12px] cursor-pointer'
                          style={{
                            backgroundImage: `url("/images/redirectlive.svg")`
                          }}
                        ></span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
              )}
            </div>
          </div>
        </div>
      )}
      {activeTab === 'positions' && (
        <>
          {!connected ? (
            <div className='px-4 md:px-8 space-y-6'>
              {/* Top Stats (still show even if empty) */}
              <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
                {stats.map((stat, index) => (
                  <div
                    key={index}
                    className='bg-[#102221] border border-teal-900/40 rounded-xl p-4 flex flex-col gap-3'
                  >
                    <div className='text-[#B0E4DD66] font-semibold flex gap-2 items-center'>
                      <span
                        className='bg-center bg-cover h-[16px] w-[16px]'
                        style={{
                          backgroundImage: `url("/images/trend.svg")`
                        }}
                      ></span>
                      <p className='text-[10px] lg:text-xs'>{stat.label}</p>
                    </div>

                    <h3 className='text-lg font-bold text-white'>
                      {stat.value}
                    </h3>

                    <p className='text-xs text-[#B0E4DD80]'>{stat.sub}</p>
                  </div>
                ))}
              </div>

              {/* Empty Wallet Card */}
              <div className='w-full rounded-2xl p-10 md:p-16 bg-[#102221]  border border-teal-900/40 flex flex-col items-center justify-center text-center space-y-6'>
                {/* Icon Circle */}
                <div className='h-[72px] w-[72px] rounded-full bg-teal-500/10 flex items-center justify-center'>
                  <span
                    className='h-[32px] w-[32px] bg-center bg-cover'
                    style={{
                      backgroundImage: `url("/images/wallet.svg")`
                    }}
                  ></span>
                </div>

                {/* Title */}
                <h2 className='text-lg md:text-xl font-bold text-white tracking-wide'>
                  WALLET NOT CONNECTED
                </h2>

                {/* Description */}
                <p className='text-sm text-[#B0E4DD80] max-w-md leading-relaxed'>
                  Connect your wallet to view your active copy trading positions
                  and real-time performance metrics.
                </p>

                {/* Button */}
                <button
                  onClick={() => setWalletModal(true)}
                  className='px-8 py-3 bg-teal-500 hover:bg-teal-600 rounded-xl font-semibold text-sm transition shadow-[0_0_25px_rgba(20,184,166,0.35)]'
                >
                  CONNECT WALLET
                </button>
              </div>
            </div>
          ) : positions.length > 0 ? (
            <div className='px-4 md:px-8 space-y-6'>
              {/* Top Stats */}
              <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
                {stats.map((stat, index) => (
                  <div
                    key={index}
                    className='bg-[#102221] border border-teal-900/40 rounded-xl p-4 flex flex-col  gap-3'
                  >
                    <div className=' text-[#B0E4DD66] font-semibold flex gap-2'>
                      <span
                        className='bg-center bg-cover h-[16px] w-[16px] '
                        style={{
                          backgroundImage: `url("/images/trend.svg")`
                        }}
                      ></span>
                      <p className='text-[10px] lg:text-xs'>{stat.label}</p>
                    </div>

                    <h3
                      className={`text-lg font-bold ${
                        stat.green ? 'text-green-400' : 'text-white'
                      }`}
                    >
                      {stat.value}
                    </h3>

                    <p className='text-xs text-[#B0E4DD80]'>{stat.sub}</p>
                  </div>
                ))}
              </div>
              {/* Position Cards */}
              <div className='space-y-6'>
                {positions.map((pos, index) => (
                  <div
                    key={index}
                    className=' bg-[#102221]
          border border-teal-900/40 rounded-2xl p-6 space-y-6'
                  >
                    {/* Header */}
                    <div className='flex flex-col md:flex-row md:justify-between gap-4'>
                      <div className='flex gap-3 bg-'>
                        <TokenLogo
                          src={metadata[pos.tokenOutAddress]?.logoURI || '/images/solana.svg'}
                          alt={pos.tokenOutAddress}
                          className='h-[56px] w-[56px] rounded-lg'
                          fallbacks={metadata[pos.tokenOutAddress]?.fallbackURIs}
                        />
                        <div className=''>
                          <div className='flex items-center gap-2'>
                            <h3 className='font-bold text-lg'>{pos.pair} </h3>
                            <span className='text-[10px] px-2 py-1 rounded bg-green-600/20 text-green-400'>
                              {pos.type}
                            </span>
                          </div>
                          <p className='text-sm text-[#B0E4DD66]'>
                            {pos.callTrade.active ? `Called ` : 'Mirroring: '}

                            {pos.masterVaultPda ? (
                              <Link 
                                to={profileUrl(null, pos.masterVaultPda)}
                                className="text-[#B0E4DD] hover:text-teal-400 transition-colors"
                              >
                                {pos.mirror}
                      </Link>
                            ) : (
                              <span className='text-[#B0E4DD]'>{pos.mirror}</span>
                            )}
                          </p>

                        </div>
                      </div>

                      <div className='flex gap-10 text-sm'>
                        <div>
                          <p className='text-[#B0E4DD66] text-xs'>
                            ENTRY PRICE
                          </p>
                          <p className='font-semibold'>{pos.entry}</p>
                        </div>
                        <div>
                          <p className='text-[#B0E4DD66] text-xs'>
                            CURRENT PRICE
                          </p>
                          <p className='font-semibold'>{pos.current}</p>
                        </div>
                      </div>
                    </div>

                    <p className=' h-[0.5px] bg-[#23483b] w-full'></p>
                    {/* Stats Row */}
                    <div className='grid md:grid-cols-4 gap-4'>
                      <div className='row p-4 rounded-xl'>
                        <p className='text-xs my-1 text-[#B0E4DD66]'>ALLOCATION</p>
                        <p className='font-semibold'>{pos.allocation}</p>
                      </div>

                      <div className='row p-4 rounded-xl'>
                        <p className='text-xs my-1 text-[#B0E4DD66]'>
                          UNREALIZED PNL
                        </p>
                        <p
                          className={`font-semibold ${
                            pos.pnl.startsWith('+')
                              ? 'text-green-400'
                              : 'text-red-400'
                          }`}
                        >
                          {pos.pnl}
                        </p>
                        <p className='text-xs my-0.5 text-[#B0E4DD4D]'>
                          {pos.pnlPercent}
                        </p>
                      </div>

                      <div className=' row p-4 rounded-xl'>
                        <p className='text-xs my-1 text-[#B0E4DD66]'>DRAWDOWN</p>
                        <p className='font-semibold'>{pos.drawdown}</p>
                      </div>

                      <div className='row p-4 rounded-xl'>
                        <p className='text-xs my-1 text-[#B0E4DD66]'>SAFETY NET</p>
                        <p className='font-semibold'>TP: {pos.tp}</p>
                        <p className='text-xs my-1 text-[#B0E4DD4D]'>SL: {pos.sl}</p>
                      </div>
                    </div>
                    {/* Footer */}
                    <div className='flex flex-col md:flex-row justify-between items-center gap-6 lg:gap-0'>
                      <div className='flex gap-6 items-center'>
                        <div className='flex gap-2 items-center'>
                          <span
                            className='bg-center bg-cover h-[16px] w-[16px] inline-block '
                            style={{
                              backgroundImage: `url("/images/time.svg")`
                            }}
                          ></span>
                          <p className='text-[8px] lg:text-[11px] font-[700] leading-[16.5px] tracking-[1.1px] uppercase text-[#B0E4DD33]'>
                            {pos.opened}
                          </p>
                        </div>
                        <div className='flex gap-2 items-center'>
                          <span
                            className='bg-center bg-cover h-[16px] w-[16px] inline-block '
                            style={{
                              backgroundImage: `url("/images/cheksheild.svg")`
                            }}
                          ></span>
                          <p className='text-[11px] font-[700] leading-[16.5px] tracking-[1.1px] uppercase text-[#B0E4DD33]'>
                            {pos.callTrade.protectionActive
                              ? 'PROTECTION ACTIVE'
                              : 'NO PROTECTION'}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => setSelectedPosition(pos)}
                        className='w-full lg:w-auto px-6 py-2 bg-orange-500 hover:bg-orange-600 rounded-xl font-semibold transition flex items-center gap-2 justify-center'
                      >
                        <p>SELL</p>
                        <span
                          className='h-[16px] w-[16px] bg-center bg-cover inline-block'
                          style={{
                            backgroundImage: `url("/images/sell.svg")`
                          }}
                        ></span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className='px-4 md:px-8 space-y-6'>
              {/* Top Stats (still show even if empty) */}
              <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
                {stats.map((stat, index) => (
                  <div
                    key={index}
                    className='bg-[#102221] border border-teal-900/40 rounded-xl p-4 flex flex-col gap-3'
                  >
                    <div className='text-[#B0E4DD66] font-semibold flex gap-2 items-center'>
                      <span
                        className='bg-center bg-cover h-[16px] w-[16px]'
                        style={{
                          backgroundImage: `url("/images/trend.svg")`
                        }}
                      ></span>
                      <p className='text-[10px] lg:text-xs'>{stat.label}</p>
                    </div>

                    <h3 className='text-lg font-bold text-white'>{stat.value}</h3>

                    <p className='text-xs text-[#B0E4DD80]'>{stat.sub}</p>
                  </div>
                ))}
              </div>

              {/* Empty Wallet Card */}
              <div className='w-full rounded-2xl p-10 md:p-16 bg-[#102221]  border border-teal-900/40 flex flex-col items-center justify-center text-center space-y-6'>
                {/* Icon Circle */}
                {/* <div className='h-[72px] w-[72px] rounded-full bg-teal-500/10 flex items-center justify-center'>
                  <span
                    className='h-[32px] w-[32px] bg-center bg-cover'
                    style={{
                      backgroundImage: `url("/images/wallet.svg")`
                    }}
                  ></span>
                </div> */}

                {/* Title */}
                <h2 className='text-lg md:text-xl font-bold text-white tracking-wide'>
                  NO ACTIVE POSITIONS
                </h2>
                <p
                  className='text-[#B0E4DD
] text-[14px] font-[400]'
                >
                  You have no active copy trading positions.
                </p>
              </div>
            </div>
          )}
        </>
      )}
      <div className='px-8 py-4'>
        <div className='flex justify-center items-center gap-4 '>
          <span
            className='bg-center bg-cover h-[14px] w-[14px] '
            style={{
              backgroundImage: `url("/images/blackshild.svg")`
            }}
          ></span>
          <p className='text-[#B0E4DD4D] text-[8px] lg:text-[10px] text-center font-[700] leading-[15px] uppercase tracking-[2px]'>
            Verified Real-time Stream • Institutional Transparency •
            Non-Custodial Execution
          </p>
        </div>
      </div>

      <ExitPositionModal
        isOpen={!!selectedPosition}
        onClose={() => setSelectedPosition(null)}
        position={selectedPosition}
      />
    </div>
  )
}

export default LiveTrade
