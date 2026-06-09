// src/features/dashboard/dashboardComponents/sidenavPages/DashboardView.tsx

import { Navigation, Autoplay } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'
import { MdKeyboardArrowLeft, MdKeyboardArrowRight, MdClose } from 'react-icons/md'
import 'swiper/css'
import 'swiper/css/navigation'
import { motion, AnimatePresence } from 'framer-motion'

import { useState, useMemo, useEffect } from 'react'
import { useGeneralContext } from '@/Context/GeneralContext'
import { useTokenMetadata } from '@core/hooks/useTokenMetadata'
import SocialFeed from '@features/dashboard/dashboardComponents/SocialFeed/SocialFeed'

import { Link } from 'react-router-dom'
import { useDashboardLeaderboard } from '../Leaderboard/useLeaderboard'
import { useMarketStats } from '@core/hooks/useMarketStats'
import { useFirstCallers } from './hooks/useFirstCallers'
import { TokenLogo } from '@shared/TokenLogo'
import SearchModeDropdown from '@shared/SearchModeDropdown'
import { useTypewriter } from './hooks/useTypewriter'
import { profileUrl } from '@utils/formatters'
import { explorerClusterParam } from '@core/config/solanaWallet'
import { useConnection } from '@solana/wallet-adapter-react'
import { PublicKey } from '@solana/web3.js'

type TimeRange = 'ALL' | '24H' | '7D' | '30D'

const DashboardView = () => {
  const [now] = useState(() => Date.now())

  const { openVaultFlow, activePlaceholder, handleSearch, visible } =
    useGeneralContext()
  const animatedPlaceholder = useTypewriter(activePlaceholder)

  const {
    leaders,
    loading: leadersLoading,
    error: leadersError
  } = useDashboardLeaderboard()
  const { data: firstCallers, isLoading: topTradesLoading } =
    useFirstCallers(10)
  // const { trades: recentTrades} =
  //   useRecentTrades(50)
  const {
    solPrice,
    solChange,
    solVolume,
    networkVolumeAllTime,
    trendingToken,
    trendingChange,
    volumeChange,
    isLoading: marketLoading
  } = useMarketStats()

  const [search, setSearch] = useState('')
  const [range, setRange] = useState<TimeRange>('ALL')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [showModal, setShowModal] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const { connection } = useConnection()
  const [onChainAum, setOnChainAum] = useState<Record<string, string>>({})

  const allMints = useMemo(() => {
    const mints: string[] = []
    if (firstCallers) {
      for (const t of firstCallers) {
        mints.push(t.tokenIn, t.tokenOut)
      }
    }
    return mints
  }, [firstCallers])
  const { metadata } = useTokenMetadata(allMints)

  const JUPITER_PRICE_API = 'https://api.jup.ag/price/v2'
  const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  const [tokenPrices, setTokenPrices] = useState<Record<string, number>>({})

  useEffect(() => {
    const fetchPrices = async () => {
      if (document.hidden || !firstCallers?.length) return
      const mints = new Set<string>([USDC_MINT])
      for (const t of firstCallers) {
        mints.add(t.tokenIn)
        mints.add(t.tokenOut)
      }
      const ids = [...mints].join(',')
      try {
        const res = await fetch(`${JUPITER_PRICE_API}?ids=${ids}`)
        const data = await res.json()
        if (data.data) {
          const prices: Record<string, number> = {}
          for (const key of Object.keys(data.data)) {
            prices[key] = parseFloat(data.data[key].price)
          }
          setTokenPrices(prices)
        }
      } catch {
        /* ignore */
      }
    }
    fetchPrices()
    const interval = setInterval(fetchPrices, 60000)
    return () => clearInterval(interval)
  }, [firstCallers])

  const zeroAumVaults = useMemo(
    () => leaders.filter(t => t.aum === '$0' && t.vaultAddress).map(t => t.vaultAddress!),
    [leaders]
  )

  useEffect(() => {
    if (zeroAumVaults.length === 0) return
    const fetchOnChainAum = async () => {
      try {
        const pks = zeroAumVaults.map(v => new PublicKey(v))
        const infos = await connection.getMultipleAccountsInfo(pks)
        const map: Record<string, string> = {}
        for (let i = 0; i < pks.length; i++) {
          const balanceLamports = infos[i]?.lamports ?? 0
          const aumUsd = (balanceLamports / 1e9) * (solPrice || 150)
          if (aumUsd > 0) {
            const fmt = aumUsd >= 1_000_000
              ? `${(aumUsd / 1_000_000).toFixed(1)}M`
              : aumUsd >= 1_000
                ? `${(aumUsd / 1_000).toFixed(1)}K`
                : aumUsd.toFixed(0)
            map[zeroAumVaults[i]] = `$${fmt}`
          }
        }
        if (Object.keys(map).length > 0) setOnChainAum(map)
      } catch { /* ignore */ }
    }
    fetchOnChainAum()
  }, [zeroAumVaults, connection, solPrice])
  // const getAvatarUrl = (url: string) =>
  //   url.replace('/svg?', '/png?').replace('seed=', 'size=128&seed=')

  const formatVolume = (val?: number) => {
    if (val === undefined || val === 0) return '$0.00'
    if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`
    if (val >= 1e6) return `$${(val / 1e6).toFixed(2)}M`
    return `$${val.toLocaleString()}`
  }

  const getStatValue = (title: string, value?: number | string) => {
    if (title === 'Trending Token') return value ?? '...'
    if (title === 'SOL/USD')
      return typeof value === 'number' ? `$${value.toFixed(2)}` : '...'
    return formatVolume(typeof value === 'number' ? value : undefined)
  }

  const marketStats = [
    { title: 'SOL/USD' as const, value: solPrice, change: solChange },
    {
      title: 'Protocol Volume' as const,
      value: networkVolumeAllTime,
      change: volumeChange
    },
    {
      title: 'Network Volume' as const,
      value: solVolume,
      change: solChange
    },
    {
      title: 'Trending Token' as const,
      value: trendingToken,
      change: trendingChange
    }
  ]

  const toggleRow = (signature: string) => {
    setOpenId(prev => (prev === signature ? null : signature))
  }

  const firstCall = useMemo(() => {
    return (
      firstCallers?.map(trade => {
        const timeAgo = Math.floor(
          (now - new Date(trade.executedAt).getTime()) / (60 * 60 * 1000)
        )
        const timeText =
          timeAgo < 1
            ? 'RECENT'
            : timeAgo < 24
            ? `${timeAgo} HOURS`
            : `${Math.floor(timeAgo / 24)} DAYS`

        const tokenOutMeta = metadata[trade.tokenOut]
        const symbol = tokenOutMeta?.symbol || trade.tokenOut.slice(0, 4).toUpperCase()
        const tokenName = tokenOutMeta?.name || symbol
        const tokenImage = tokenOutMeta?.logoURI || '/images/solana.svg'

        const amountIn = parseFloat(trade.amountInDecimal) || 0
        const amountOut = parseFloat(trade.amountOutDecimal) || 0

        const priceIn = tokenPrices[trade.tokenIn] || 0
        const priceOut = tokenPrices[trade.tokenOut] || 0
        const entryPriceUsd = amountIn > 0 && amountOut > 0 && priceIn > 0
          ? (amountIn / amountOut) * priceIn
          : 0
        const multiple = entryPriceUsd > 0 && priceOut > 0
          ? priceOut / entryPriceUsd
          : 0
        const gainPercent = multiple > 0 ? (multiple - 1) * 100 : 0
        
        // Always show multiplier if possible, baseline at 1.00x for recent trades
        const displayMultiple = multiple > 0 
          ? `${multiple.toFixed(2)}x` 
          : (timeText === 'RECENT' ? '1.00x' : '1.00x')
        
        const displayGain = gainPercent !== 0
          ? `${gainPercent >= 0 ? '+' : ''}${gainPercent.toFixed(1)}%`
          : '0.0%'

        return {
          name: tokenName,
          person:
            trade.masterExecutionVault?.user?.displayName ||
            `Trader ${
              trade.masterExecutionVault?.masterWallet?.slice(0, 4) || '??'
            }`,
          img: tokenImage,
          fallbackURIs: tokenOutMeta?.fallbackURIs || ['/images/solana.svg'],
          text: symbol,
          time: timeText,
          num: multiple > 0 ? multiple : 1.0,
          multiple: displayMultiple,
          multipleNum: multiple > 0 ? multiple : 1.0,
          gainPercent: displayGain,
          isGreen: gainPercent >= 0,
          col: 'yel',
          wallet: trade.masterExecutionVault?.masterWallet
            ? `${trade.masterExecutionVault.masterWallet.slice(
                0,
                4
              )}...${trade.masterExecutionVault.masterWallet.slice(-4)}`
            : 'N/A',
          cap: 100,
          peackCap: 150,
          titer:
            trade.masterExecutionVault?.currentTier === 5
              ? 'Institutional'
              : 'Verifieda',
          date: new Date(trade.executedAt).toLocaleDateString(),
          timestamp: new Date(trade.executedAt).toLocaleString(),
          signature: trade.signature,
          isFirstCaller: trade.isFirstCaller
        }
      }) || []
    )
  }, [firstCallers, now, metadata, tokenPrices])

  // const formatTimeAgo = (ms: number): string => {
  //   const minutes = Math.floor(ms / (60 * 1000))
  //   const hours = Math.floor(ms / (60 * 60 * 1000))
  //   const days = Math.floor(ms / (24 * 60 * 60 * 1000))
  //   const weeks = Math.floor(ms / (7 * 24 * 60 * 60 * 1000))
  //   const months = Math.floor(ms / (30 * 24 * 60 * 60 * 1000))

  //   if (minutes < 1) return 'just now'
  //   if (minutes < 60) return `${minutes}m ago`
  //   if (hours < 24) return `${hours}h ago`
  //   if (days < 7) return `${days}d ago`
  //   if (weeks < 4) return `${weeks}w ago`
  //   return `${months}mo ago`
  // }

  // const socials = useMemo(() => {
  //   return (recentTrades ?? []).map(trade => {
  //     const timeAgo = Math.floor(now - new Date(trade.executedAt).getTime())
  //     const timeText = formatTimeAgo(timeAgo)

  //     const isMaster = trade.vaultType === 'MASTER'
  //     const name = isMaster
  //       ? trade.masterExecutionVault?.user?.displayName ||
  //         `Trader ${trade.masterExecutionVault?.masterWallet?.slice(0, 4)}`
  //       : trade.copierVault?.copier?.displayName ||
  //         `Copier ${trade.copierVault?.copier?.walletAddress?.slice(0, 4)}`

  //     const img = isMaster
  //       ? trade.masterExecutionVault?.user?.avatar ||
  //         `https://api.dicebear.com/7.x/avataaars/svg?seed=${trade.masterExecutionVault?.masterWallet}`
  //       : trade.copierVault?.copier?.avatar ||
  //         `https://api.dicebear.com/7.x/avataaars/svg?seed=${trade.copierVault?.copier?.walletAddress}`

  //     return {
  //       name,
  //       action: isMaster ? 'executed a trade' : 'mirrored a trade',
  //       time: timeText,
  //       sell: Number(trade.amountInDecimal).toFixed(2),
  //       buy: `${Number(trade.amountOutDecimal).toFixed(2)} $${trade.tokenOut
  //         .slice(0, 4)
  //         .toUpperCase()}`,
  //       comment: 0,
  //       likes: 0,
  //       message: '',
  //       img,
  //       price: 0,
  //       signature: trade.signature,
  //       tokenOut: trade.tokenOut
  //     }
  //   })
  // }, [recentTrades, now])

  const filteredCalls = firstCall
    .filter(item => {
      const q = search.toLowerCase()
      return (
        item.name.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q)
      )
    })
    .filter(item => {
      if (range === 'ALL') return true
      if (range === '24H')
        return item.time.includes('HOURS') || item.time === 'RECENT'
      if (range === '7D')
        return !item.time.includes('DAYS') || parseInt(item.time) <= 7
      if (range === '30D') return true
      return true
    })
    .sort((a, b) => (sortDir === 'desc' ? b.multipleNum - a.multipleNum : a.multipleNum - b.multipleNum))

  return (
    <div className=' w-full flex flex-col lg:flex-row  justify-center p-5 gap-5 mb-28 lg:mb-0  '>
      <div className=' w-full  lg:w-[60%] '>
        {/* Market overview */}
        <section className='w-full'>
          {/* SEARCH — Mobile (UPDATED: wrapped with SearchModeDropdown) */}
          <div className='w-full flex lg:hidden justify-between items-center  mb-3 md:mt-4 bg-black gap-5'>
            <div
              className={`${
                visible ? '' : 'hidden'
              } flex items-center gap-2 w-[25%] md:w-1/3`}
            >
              <SearchModeDropdown />
            </div>
            
            <input
            
              placeholder={animatedPlaceholder}
              onKeyDown={handleSearch}
              className='bg-[#102221] px-4 py-2 rounded-lg w-[75%] placeholder:text-white text-white'
            />
          </div>

          <div className='flex justify-between items-center'>
            <p className='font-[700] text-white'>Market overview</p>
          </div>
          <div className='grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4'>
            {marketStats.map((stat, i) => {
              const changeValue = stat.change
              return (
                <div
                  key={i}
                  className='bg-[#0f1a18] border-[1px] border-[#23483B] rounded-md p-4 flex flex-col gap-2'
                >
                  <span className='text-xs text-[#B0E4DD]'>{stat.title}</span>
                  <div className='h-8 overflow-hidden relative'>
                    <AnimatePresence mode='wait'>
                      <motion.span
                        key={i === 3 ? (stat.value as string) : `stat-${i}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.3 }}
                        className='text-xl font-semibold text-white absolute inset-0'
                      >
                        {marketLoading
                          ? '...'
                          : getStatValue(stat.title, stat.value)}
                      </motion.span>
                    </AnimatePresence>
                  </div>

                  <div className='h-4 overflow-hidden relative'>
                    <AnimatePresence mode='wait'>
                      {!marketLoading && (
                        <motion.span
                          key={`stat-change-${i}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className={`text-xs absolute inset-0 ${
                            changeValue >= 0 ? 'text-green-400' : 'text-red-400'
                          }`}
                        >
                          {changeValue >= 0 ? '+' : ''}
                          {changeValue.toFixed(1)}%{' '}
                          <span className='text-white ml-1'>24h</span>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Content grid */}
        <section className='w-full mt-10'>
          <div className='w-full'>
            <h3 className='font-semibold text-white'>
              Top Traders Leaderboard
            </h3>
            <div className='flex flex-col gap-8 mt-4'>
              <Swiper
                modules={[Navigation, Autoplay]}
                loop={leaders.length >= 6}
                speed={1400}
                navigation={{ prevEl: '.swiper-prev', nextEl: '.swiper-next' }}
                autoplay={{ delay: 3000, disableOnInteraction: false }}
                spaceBetween={16}
                slidesPerView={1}
                breakpoints={{
                  640: { slidesPerView: 2 },
                  1024: { slidesPerView: 3 }
                }}
                className='w-full relative px-3'
              >
                <button className='flex justify-center items-center swiper-prev bg-swipnav border-[1.5px] border-[#23483B]  rounded-full absolute top-1/2 left-5 cursor-pointer'>
                  <MdKeyboardArrowLeft className='h-6 w-6 text-white' />
                </button>
                <button className='flex justify-center items-center swiper-next bg-swipnav border-[1.5px] border-[#23483B]  rounded-full absolute top-1/2 right-5 cursor-pointer'>
                  <MdKeyboardArrowRight className='h-6 w-6 text-white' />
                </button>

                {leadersLoading ? (
                  <div className='flex items-center justify-center h-44 text-gray-500'>
                    <div className='animate-pulse uppercase text-[10px] tracking-widest font-bold'>
                      Loading Leaders...
                    </div>
                  </div>
                ) : leadersError ? (
                  <div className='flex items-center justify-center h-44 text-red-500 text-xs'>
                    {leadersError}
                  </div>
                ) : leaders.length === 0 ? (
                  <div className='flex items-center justify-center h-44 text-gray-500 text-xs'>
                    No traders found
                  </div>
                ) : (
                  leaders.map((item, i) => (
                    <SwiperSlide
                      key={i}
                      className='rounded-xl flex flex-col items-center gap-3 overflow-hidden border-[#23483B] border-[1px] w-[100%]'
                    >
                      <Link
                        to={profileUrl(item.username, item.vaultAddress || '')}
                        className='h-80 lg:h-44 w-full flex flex-col justify-end p-4 bg-center bg-cover relative cursor-pointer hover:opacity-90 transition-opacity'
                        style={{
                          backgroundImage: `url(${item.image})`
                        }}
                      >
                        <div className='absolute top-0 left-0 w-full h-full bg-gradient-to-tr from-lead to-transparent'></div>
                        <div className='relative z-10'>
                          <span className='text-sm font-medium text-[12px] text-white'>
                            @{item.name}
                          </span>
                          <p className='text-[10px] font-[900] text-[#22C55E]'>
                            ROI: {item.rio}%
                          </p>
                        </div>
                      </Link>
                      <div className='bg-[#0f1a18] w-full p-4'>
                        <div className='flex gap-6 lg:gap-2'>
                          <div className='flex flex-col gap-3 w-[50%]'>
                            <p className='text-[#B0E4DD] text-[9px] font-[400]'>
                              Win Rate: {item.winRate}
                            </p>
                            <button
                              onClick={() => openVaultFlow(1, item)}
                              className='bg-teal-500 px-3 py-2 rounded text-xs text-white border border-transparent hover:border-teal-500 hover:text-teal-500 hover:bg-transparent transition ease-in-out duration-500 cursor-pointer'
                            >
                              Copy
                            </button>
                          </div>
                          <div className='flex flex-col gap-3 w-[50%]'>
                            <p className='text-[#B0E4DD] text-[9px] font-[400] text-end'>
                              Followers: {item.followsDisplay}
                            </p>
                            <button className='border border-teal-500 text-teal-400 px-3 py-2 rounded text-xs hover:bg-teal-500 transition ease-in-out duration-500 cursor-pointer hover:text-white'>
                              Follow
                            </button>
                          </div>
                        </div>
                      </div>
                    </SwiperSlide>
                  ))
                )}
              </Swiper>

              {/* Hot Performers */}
              <div className='bg-[#0f1a18] rounded-xl w-full py-4 mt-6 md:mt-auto'>
                <h4 className='text-[15px] font-[700] px-4 text-white'>
                  Hot Performers
                </h4>
                <div className='mt-4 h-[295px] overflow-y-auto scrollbar-hide'>
                  {leadersLoading ? (
                    <div className='p-4 text-gray-500 text-xs text-center animate-pulse uppercase font-bold tracking-widest'>
                      Syncing...
                    </div>
                  ) : leadersError ? (
                    <div className='p-4 text-red-500 text-xs text-center'>
                      {leadersError}
                    </div>
                  ) : leaders.length === 0 ? (
                    <div className='p-4 text-gray-500 text-xs text-center'>
                      No active traders
                    </div>
                  ) : (
                    leaders.map((item, i) => (
                      <div
                        key={i}
                        className='flex justify-between text-sm border-[#23483B] border-t-[1px] p-4'
                      >
                        <div className='flex justify-between gap-4'>
                          <Link
                            to={profileUrl(
                              item.username,
                              item.vaultAddress || ''
                            )}
                            className='bg-center bg-cover h-10 w-10 rounded-md'
                            style={{ backgroundImage: `url(${item.image})` }}
                          ></Link>
                          <div>
                            <Link
                              to={profileUrl(
                                item.username,
                                item.vaultAddress || ''
                              )}
                              className='text-[10.5px] font-[700] text-white'
                            >
                              @{item.name}
                            </Link>
                            <p className='text-[#B0E4DD] text-[9px] font-[400]'>
                              30d ROI: {item.pnl}
                            </p>
                          </div>
                        </div>
                        <div className='flex justify-between gap-3 items-center'>
                          <div>
                            <p className='text-[9px] text-[#B0E4DD] font-[400]'>
                              AUM
                            </p>
                            <p className='text-[10.5px] text-white font-[700]'>
                              {onChainAum[item.vaultAddress || ''] || item.aum}
                            </p>
                          </div>
                          <button
                            onClick={() => openVaultFlow(1, item)}
                            className='border border-[#0098834D] text-teal-400 px-3 py-2 rounded text-xs hover:bg-teal-500 transition ease-in-out duration-500 cursor-pointer hover:text-white'
                          >
                            Copy
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      {/* Right panel */}
      <div className=' w-full lg:w-[40%] mt-10  lg:mt-0 rightt'>
        <div className='flex justify-between items-center'>
          <p className='font-[700] text-[15px] text-white'>
            First Caller – Top X Trades
          </p>
          <p className='text-[6px] font-[900] uppercase text-white leading-[12px] tracking-[1.6px]'>
            The Hall of On-Chain Alpha
          </p>
        </div>

        <div className='flex flex-col gap-4 mt-4'>
          <div className='bg-[#0f1a18] border-[1px] border-[#23483B]  rounded-xl'>
            <h4 className='p-4 text-sm font-semibold mb-3 text-white'>
              First {firstCall.length} Tokens (24h)
            </h4>

            {topTradesLoading ? (
              <div className='p-8 text-center text-gray-500 text-xs animate-pulse font-bold tracking-widest uppercase'>
                Scanning Chain...
              </div>
            ) : firstCall.length === 0 ? (
              <div className='p-8 text-center text-gray-500 text-xs'>
                No first callers in the last 24h
              </div>
            ) : (
              firstCall.slice(0, 6).map((item, i) => (
                <div className='' key={i}>
                  {/* MAIN ROW */}
                  <div
                    onClick={() => toggleRow(item.signature)}
                    className='main flex justify-between border-[#23483B] border-t p-4 cursor-pointer'
                  >
                    <div className='flex items-center gap-3'>
                      <TokenLogo 
                        key={item.img}
                        src={item.img} 
                        alt={item.text} 
                        fallbacks={item.fallbackURIs} 
                      />

                      <div>
                        <p className='text-[11px] font-bold text-white uppercase'>
                          {item.text}
                        </p>
                        <p className='text-[9px] text-[#B0E4DD]'>{item.time}</p>
                      </div>
                    </div>

                    <div className='flex items-center gap-4'>
                      <div>
                        <p className={`text-[13px] font-black ${item.isGreen ? 'text-green-400' : item.gainPercent ? 'text-red-400' : 'text-white'}`}>
                          {item.multiple}
                        </p>
                        <p className='text-[7px] text-[#B0E4DD99] font-bold uppercase'>
                          {item.gainPercent || 'MULTIPLE'}
                        </p>
                      </div>

                      <div className='flex  gap-2 justify-between items-center'>
                        <p className='text-[9px] font-bold text-white'>
                          {item.person}
                        </p>
                        <div
                          className={`${
                            item.titer === 'community'
                              ? 'bg-verircom'
                              : 'bg-veriris'
                          } w-[16px] h-[16px] rounded-full p-1 flex justify-center items-center`}
                        >
                          <span
                            className={`inline-block  w-[12px] h-[12px]   bg-center bg-cover `}
                            style={{
                              backgroundImage: `url(${
                                item.titer === 'community'
                                  ? '/images/checkgreen.svg'
                                  : item.titer === 'rising'
                                  ? '/images/rising.svg'
                                  : item.titer === 'Verifieda'
                                  ? '/images/Verifieda.svg'
                                  : ''
                              })`
                            }}
                          ></span>
                        </div>
                      </div>
                      {/* DROPDOWN */}
                      <div
                        className={`cursor-pointer h-5 w-5 bg-center bg-cover transition-transform duration-300 ${
                          openId === item.signature ? 'rotate-180' : ''
                        }`}
                        style={{
                          backgroundImage: `url('/images/dropdown.svg')`
                        }}
                      ></div>
                    </div>
                  </div>

                  {/* EXPANDED DETAILS */}
                  {openId === item.signature && (
                    <div className='mx-4 mb-4 rounded-xl border border-[#23483B] bg-[#0b1513] p-4'>
                      <div className='grid grid-cols-3 gap-6 text-xs'>
                        <div>
                          <p className='text-[#6f9f97] text-[8px] uppercase font-bold tracking-tighter'>
                            Execution Status
                          </p>
                          <p className='font-bold text-white text-[10px]'>
                            CONFIRMED
                          </p>
                        </div>

                        <div>
                          <p className='text-[#6f9f97] text-[8px] uppercase font-bold tracking-tighter'>
                            On-Chain Proof
                          </p>
                          <a
                            href={`https://solscan.io/tx/${item.signature}${explorerClusterParam}`}
                            target='_blank'
                            rel='noopener noreferrer'
                            className='font-bold text-[#00A991] text-[10px] hover:underline'
                          >
                            VIEW SIG ↗
                          </a>
                        </div>

                        <div>
                          <p className='text-[#6f9f97] text-[8px] uppercase font-bold tracking-tighter'>
                            Caller Wallet
                          </p>
                          <p className='font-bold text-[#9fd5cc] text-[10px]'>
                            {item.wallet}
                          </p>
                        </div>
                      </div>

                      <div className='mt-4 rounded-lg bg-[#0f1f1c] p-3 text-[11px] text-[#9fd5cc]'>
                        This trade was captured at the exact moment the first
                        caller executed the buy. Zephyr verifies all entries
                        against on-chain transaction data to ensure accuracy.
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}

            <p
              onClick={() => setShowModal(true)}
              className=' cursor-pointer text-[12px] font-[700] text-[#00A991] text-center border-[#23483B] border-t-[1px] p-4'
            >
              View All Performance
            </p>
          </div>

          {/* Social Feeds */}
          <SocialFeed />
        </div>
      </div>

      <AnimatePresence>
        {showModal && (
          <>
            {/* BACKDROP */}
            <motion.div
              className='fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowModal(false)}
            />

            {/* MODAL */}
            <motion.div
              className='fixed inset-0 z-[100] flex items-center justify-center px-4'
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.95 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            >
              <div
                className='relative w-full max-w-5xl max-h-[85vh] overflow-y-auto scrollbar-hide rounded-2xl border border-[#23483B] bg-[#152625]'
                onClick={e => e.stopPropagation()}
              >
                {/* HEADER */}
                <div className='flex items-start justify-between border-b border-[#23483B] p-6'>
                  <div>
                    <h3 className='text-lg font-bold text-white'>
                      Full Performance Leaderboard
                    </h3>
                    <p className='text-xs text-[#6f9f97]'>
                      Comprehensive Alpha Discovery History
                    </p>
                  </div>
                  <div className='flex items-center gap-3'>
                    <Link
                      to={'https://t.me/ZephyrAssist'}
                      target='_blank'
                      style={{ backgroundImage: `url("/images/support.svg")` }}
                      className='bg-center bg-cover h-4 w-4 block'
                    ></Link>
                    <button
                      onClick={() => setShowModal(false)}
                      className='text-[#9fd5cc] text-xl cursor-pointer'
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* BODY */}
                <div className=''>
                  {/* SEARCH + FILTERS */}
                  <div className='mb-5 flex flex-wrap items-center gap-3 p-4'>
                    {/* SEARCH (WIDER) */}
                    <div className='relative flex items-center gap-3 rounded-xl border border-[#23483B] bg-[#0b1513] px-4 py-3.5 w-full md:w-[48.5%]'>
                      <span className='text-[#6f9f97] text-sm'>🔍</span>
                      <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder='Search token or symbol'
                        className='w-full bg-transparent text-sm outline-none text-white placeholder:text-[#6f9f97] pr-28'
                      />
                      {search && (
                        <div className='absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-3'>
                          <div className='text-[10px] text-[#009883] font-mono'>
                            {filteredCalls.length > 0 ? `FOUND ${filteredCalls.length}` : 'SEARCHING...'}
                          </div>
                          <button
                            onClick={() => setSearch('')}
                            className='text-gray-400 hover:text-white bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center rounded-full p-1'
                          >
                            <MdClose size={16} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* FILTER GROUP */}
                    <div className='flex items-center gap-2 rounded-xl border border-[#23483B] bg-[#0b1513] p-2'>
                      {(['ALL', '24H', '7D', '30D'] as TimeRange[]).map(r => (
                        <button
                          key={r}
                          onClick={() => setRange(r)}
                          className={`rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
                            range === r
                              ? 'bg-[#00A991] text-black'
                              : 'text-[#9fd5cc] hover:bg-[#122523]'
                          }`}
                        >
                          {r === '24H'
                            ? '24 HOURS'
                            : r === '7D'
                            ? '7 DAYS'
                            : r === '30D'
                            ? '30 DAYS'
                            : 'ALL'}
                        </button>
                      ))}
                    </div>

                    {/* SORT */}
                    <div className=' flex items-center gap-2 rounded-xl border border-[#23483B] bg-[#0b1513] px-4 py-3.5'>
                      <div className='flex flex-col'>
                        <button
                          onClick={() => setSortDir('asc')}
                          className={`text-[10px] leading-none cursor-pointer ${
                            sortDir === 'asc'
                              ? 'text-[#00A991]'
                              : 'text-[#6f9f97]'
                          }`}
                        >
                          ▲
                        </button>
                        <button
                          onClick={() => setSortDir('desc')}
                          className={`text-[10px] leading-none cursor-pointer ${
                            sortDir === 'desc'
                              ? 'text-[#00A991]'
                              : 'text-[#6f9f97]'
                          }`}
                        >
                          ▼
                        </button>
                      </div>
                      <span className='text-xs font-bold text-[#9fd5cc]'>
                        SORT: GAIN
                      </span>
                    </div>
                  </div>
                  {filteredCalls.length > 0 ? (
                    filteredCalls.map((item, i) => (
                      <div key={i} className=' overflow-x-auto'>
                      {/* MAIN ROW */}
                      <div
                        onClick={() => toggleRow(item.signature)}
                        className='flex justify-between border-t border-[#23483B] p-4 min-w-[500px]    lg:min-w-[700px]  flex-nowrap cursor-pointer'
                      >
                        <div className='flex items-center gap-3 '>
                          <TokenLogo 
                            key={item.img}
                            src={item.img} 
                            alt={item.name} 
                            fallbacks={item.fallbackURIs} 
                          />

                          <div>
                            <p className='text-[11px] font-bold text-white uppercase'>
                              {item.name}
                            </p>
                            <p className='text-[9px] text-[#B0E4DD]'>
                              {item.text}
                            </p>
                          </div>
                        </div>

                        <div className='flex items-center gap-4 lg:gap-8 '>
                          <div>
                            <p className={`text-[13px] font-black ${item.isGreen ? 'text-green-400' : item.gainPercent ? 'text-red-400' : 'text-white'}`}>
                              {item.multiple}
                            </p>
                            <p className='text-[7px] text-[#B0E4DD99] font-bold uppercase'>
                              {item.gainPercent || 'MULTIPLE'}
                            </p>
                          </div>

                            <p className='font-[700] text-[9px] text-white'>
                              {item.time}
                            </p>
                            <div className='flex  gap-2 justify-between items-center'>
                              <p className='text-[9px] font-bold text-white'>
                                {item.person}
                              </p>
                              <div
                                className={`${
                                  item.titer === 'community'
                                    ? 'bg-verircom'
                                    : 'bg-veriris'
                                } w-[16px] h-[16px] rounded-full p-1 flex justify-center items-center`}
                              >
                                <span
                                  className={`inline-block  w-[12px] h-[12px]   bg-center bg-cover `}
                                  style={{
                                    backgroundImage: `url(${
                                      item.titer === 'community'
                                        ? '/images/checkgreen.svg'
                                        : item.titer === 'rising'
                                        ? '/images/rising.svg'
                                        : item.titer === 'Verifieda'
                                        ? '/images/Verifieda.svg'
                                        : ''
                                    })`
                                  }}
                                ></span>
                              </div>
                            </div>

                            <div>
                              <p className='text-[9px] font-[500] text-[#B0E4DD80]'>
                                DATE
                              </p>
                              <p className='text-[11px] font-[700] text-white'>
                                {item.date}
                              </p>
                            </div>
                            {/* DROPDOWN */}
                            <button
                              className={`h-5 w-5 bg-cover bg-center transition-transform ml-0 md:ml-8 cursor-pointer ${
                                openId === item.signature ? 'rotate-180' : ''
                              }`}
                              style={{
                                backgroundImage: `url('/images/dropdown.svg')`
                              }}
                            ></button>
                          </div>
                        </div>

                        {/* EXPANDED DETAILS (animated) */}
                        <AnimatePresence>
                          {openId === item.signature && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.25 }}
                              className='overflow-hidden'
                            >
                              <div className=''>
                                <div className='mx-4 mb-4   flex justify-between flex-col md:flex-row '>
                                  <div className='flex justify-between gap-6 md:gap-24 flex-col md:flex-row  '>
                                    <div className='flex flex-col gap-4'>
                                      <div>
                                        <p className='text-[#6f9f97] text-[8px]  uppercase'>
                                          Execution Status
                                        </p>
                                        <p className='font-[700] text-[10px] text-white '>
                                          CONFIRMED
                                        </p>
                                      </div>

                                      <div>
                                        <p className='text-[#6f9f97] text-[8px] font-[900]'>
                                          Caller Wallet
                                        </p>
                                        <div className='flex items-center gap-1'>
                                          <p className='font-[400] text-[9px] text-[#9fd5cc]'>
                                            {item.wallet}
                                          </p>
                                          <span
                                            className='w-[10px] h-[10px] bg-center bg-cover'
                                            style={{
                                              backgroundImage: `url("/images/copy.svg")`
                                            }}
                                          ></span>
                                        </div>
                                      </div>
                                    </div>

                                    <div className='flex flex-col gap-4'>
                                      <div className=''>
                                        <p className='text-[#6f9f97] text-[8px] uppercase font-[900]'>
                                          On-Chain Proof
                                        </p>
                                        <a
                                          href={`https://solscan.io/tx/${item.signature}${explorerClusterParam}`}
                                          target='_blank'
                                          rel='noopener noreferrer'
                                          className=' text-[#22C55E] text-[10px] font-[700] hover:underline'
                                        >
                                          VIEW TRANSACTION ↗
                                        </a>
                                      </div>

                                      <div className=''>
                                        <p className='text-[8px] font-[900] text-[#587774]'>
                                          Timestamp
                                        </p>
                                        <p className='text-[10px] text-white font-[700]'>
                                          {item.timestamp}
                                        </p>
                                      </div>
                                    </div>
                                  </div>

                                  <p className='mt-4 w-full lg:w-1/2 rounded-lg  bg-[#FFFFFF08] p-3 text-[11px] text-[#9fd5cc]'>
                                    This trader was the FIRST to execute a trade
                                    on this token in the last 24h. Zephyr verifies
                                    all entries against on-chain transaction data
                                    to ensure accuracy.
                                  </p>
                                </div>
                                <div className='flex  items-center p-4 gap-2'>
                                  <div className=' px-5 py-2 rounded-md bg-socials border-[1px] border-socialsb flex justify-center items-center'>
                                    <span
                                      className='h-[14px] w-[14px] inline-block'
                                      style={{
                                        backgroundImage: `url("/images/twitter.svg")`
                                      }}
                                    ></span>
                                  </div>
                                  <div className=' px-5 py-2 rounded-md bg-socials border-[1px] border-socialsb flex justify-center items-center'>
                                    <span
                                      className='h-[14px] w-[14px] inline-block'
                                      style={{
                                        backgroundImage: `url("/images/telegram.svg")`
                                      }}
                                    ></span>
                                  </div>
                                  <div className=' px-5 py-2 rounded-md bg-socials border-[1px] border-socialsb flex justify-center items-center'>
                                    <span
                                      className='h-[14px] w-[14px] inline-block'
                                      style={{
                                        backgroundImage: `url("/images/redir.svg")`
                                      }}
                                    ></span>
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ))
                  ) : (
                    <div className='text-center py-10 border-t border-[#23483B]'>
                      <p className='text-gray-500'>
                        No results found for "{search}"
                      </p>
                      <button
                        onClick={() => setSearch('')}
                        className='text-[#00A991] text-sm mt-2 hover:underline'
                      >
                        Clear search
                      </button>
                    </div>
                  )}

                  <div className='border-t border-[#23483B]'>
                    <div
                      className='flex flex-col md:flex-row justify-between items-center border-t-[2px]  border-[#23483B] mt-4 p-4
'
                    >
                      <div className='  flex gap-2  items-center '>
                        <p className='w-[8px] h-[8px] rounded-full animate-pulse bg-[#00BC7D]'></p>
                        <p className='text-[8px] lg:text-[10px] font-[500] text-[#435f5c] leading-[15px] tracking-[2px] uppercase'>
                          Verified Real-time Performance indexing active
                        </p>
                      </div>

                      <p className='text-[8px] font-[400] text-[#37504e]'>
                        Data provided by Zephyr Core Engine v2.4
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

export default DashboardView
