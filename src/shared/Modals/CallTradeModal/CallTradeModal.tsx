import { useState, useEffect, type FC } from 'react'
import { Connection, PublicKey } from '@solana/web3.js'
import { endpoint } from '../../../core/config/solanaWallet'
import { BsChevronDown } from 'react-icons/bs'
import { HiLightningBolt, HiOutlineLightningBolt } from 'react-icons/hi'
import { HiOutlineUsers } from 'react-icons/hi2'
import { AnimatePresence, motion } from 'framer-motion'
import { FiAlertTriangle } from 'react-icons/fi'
import SolanaChart from './components/SolanaChart'
import { useVaultOperations } from '../../../features/master/useVaultOperations'
import { useUserVaults } from '../../../features/master/useUserVaults'
import { useSolPrice } from '../../../core/hooks/usePrice'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'
import { Link } from 'react-router-dom'
import { formatPrice } from '../../../utils/formatters'
import { useGeneralContext } from '../../../Context/GeneralContext'

const JUPITER_TOKEN_API = 'https://lite-api.jup.ag/tokens/v2'
const DEXSCREENER_API = 'https://api.dexscreener.com/latest/dex'

type Props = {
  open: boolean
  onClose: () => void
}

const SOL_MINT = 'So11111111111111111111111111111111111111112' // wSOL mint
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' // USDC mainnet

const CallTradeModal: FC<Props> = ({ open, onClose }) => {
  const [timeframe, setTimeframe] = useState('15M')
  const [slippage, setSlippage] = useState('0.5%')
  const [showImpact, setShowImpact] = useState(false)

  const [amount, setAmount] = useState('')
  const [tokenDecimals, setTokenDecimals] = useState(9)
  const [tradeType, setTradeType] = useState<'Buy' | 'Sell'>('Buy')

  const [manualBootstrap, setManualBootstrap] = useState(false)

  const [tokenAddress, setTokenAddress] = useState('')
  const [resolvedMint, setResolvedMint] = useState('')
  const [tokenSymbol, setTokenSymbol] = useState<string | null>(null)
  const [tokenQuote, setTokenQuote] = useState<string>('USDC')
  const [tokenPrice, setTokenPrice] = useState<number | null>(null)
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'success' | 'error'
  >('idle')
  const [localError, setLocalError] = useState<string | null>(null)

  // Vault token balance (for Sell flows) — UI-friendly (float)
  const [vaultTokenBalance, setVaultTokenBalance] = useState<number | null>(null)

  

  const {
    callTrade,
    initializeTierConfig,
    initializeRiskConfig,
    error: opError,
    clearError,
    getMasterVaultBalances,
  } = useVaultOperations()
  const { masterVault, metrics, refetchAll } = useUserVaults()
  const { data: solPrice } = useSolPrice()
  const { prefilledTokenAddress, setPrefilledTokenAddress, prefilledTradeType, setPrefilledTradeType, selectedVaultPda, setSelectedVaultPda } =
    useGeneralContext()

  // Track both total and spendable balances
  const [vaultTotal, setVaultTotal] = useState(0)
  const [vaultSpendable, setVaultSpendable] = useState(0)
  const [vaultRentExempt, setVaultRentExempt] = useState(0)
  // Estimated rent (in SOL) required to create an ATA (SPL Token account). Fetched on open.
  const [ataRentSol, setAtaRentSol] = useState<number>(0.00203928) // default fallback

  useEffect(() => {
    let cancelled = false
    const fetchBalances = async () => {
      try {
        const res = await getMasterVaultBalances()
        if (!cancelled) {
          setVaultTotal(res.totalLamports / LAMPORTS_PER_SOL)
          setVaultSpendable(res.spendableLamports / LAMPORTS_PER_SOL)
          setVaultRentExempt(res.rentExemptMin / LAMPORTS_PER_SOL)
        }

        // Also fetch current ATA rent-exempt amount (token account size ~165 bytes)
        try {
          const connection = new Connection(endpoint, 'confirmed')
          const ataRent = await connection.getMinimumBalanceForRentExemption(165)
          if (!cancelled) setAtaRentSol(ataRent / LAMPORTS_PER_SOL)
        } catch (rentErr) {
          console.debug('Failed to fetch ATA rent:', rentErr)
        }
      } catch (err) {
        console.debug('Failed to fetch master vault balances:', err)
      }
    }
    if (open) fetchBalances()
    return () => { cancelled = true }
  }, [open, getMasterVaultBalances])

  const [prevTokenAddress, setPrevTokenAddress] = useState(tokenAddress)
  if (tokenAddress !== prevTokenAddress) {
    setPrevTokenAddress(tokenAddress)
    setTokenPrice(null)
    setTokenError(null)
    setTokenSymbol(null)
  }

  const [prevOpen, setPrevOpen] = useState(open)
  if (open && !prevOpen) {
    setPrevOpen(true)
    setStatus('idle')
    setLocalError(null)
    clearError()
    setManualBootstrap(false)
    setAmount('')
    setTradeType('Buy')
    setTokenSymbol(null)
    setTokenQuote('USDC')
    setTokenPrice(null)
    setTokenError(null)

    if (prefilledTokenAddress) {
      setTokenAddress(prefilledTokenAddress)
      setPrefilledTokenAddress(null)
      // If this modal was opened to SELL, prefer showing price vs SOL
      if (prefilledTradeType === 'Sell') {
        setTokenQuote('SOL')
      }
    } else {
      setTokenAddress('')
    }

    // If a prefilled trade type exists (from ExitPositionModal), set it and clear
    if (prefilledTradeType) {
      setTradeType(prefilledTradeType)
      setPrefilledTradeType(null)
    }

    // If a selectedVaultPda is set in context, ensure that masterVault selection
    // inside the CallTrade modal will use it. The modal's vault hooks will read
    // selectedVaultPda from context elsewhere; ensure its value stays set.
    // (No-op here aside from ensuring the context value exists.)
    // NOTE: setSelectedVaultPda is a no-op if the same value is already set.
    if (selectedVaultPda) {
      setSelectedVaultPda(selectedVaultPda)
    }

  } else if (!open && prevOpen) {
    setPrevOpen(false)
  }


  const handleMax = () => {
    const platformFeeRate = (volumeFeeBps * 0.2) / 10000
    if (tradeType === 'Buy') {
      // When buying a token with SOL, SOL is the token_in.
      const maxAmount = vaultSpendable / (1 + platformFeeRate)
      setAmount(Math.max(0, maxAmount - 0.000001).toFixed(6))
    setLocalError(null)
    } else {
      // When selling a token for SOL, prefer vault token balance if known
      if (vaultTokenBalance !== null && vaultTokenBalance !== undefined) {
        const feeRate = platformFeeRate
        const safetyBuffer = 0.0001

        // If token is SOL, fee is paid in the same token → simpler calculation
        if (resolvedMint === SOL_MINT) {
          const maxAmount = vaultTokenBalance / (1 + feeRate)
          const truncated = Math.floor(Math.max(0, maxAmount - safetyBuffer) * 1_000_000) / 1_000_000
          setAmount(truncated.toString())
          setLocalError(null)
          return
        }

        // For SPL tokens, ensure the vault has enough SOL to cover platform fee.
        // We must estimate the platform fee in SOL: convert token amount -> USD -> SOL.
        const tokenPriceUsd = tokenPrice // USD per token
        const solPriceUsd = solPrice?.price

        if (!tokenPriceUsd || !solPriceUsd || feeRate <= 0) {
          // Unable to safely compute - fall back to token balance but warn user
          setAmount(vaultTokenBalance.toString())
          setLocalError('Unable to estimate platform fee — token price unavailable. Proceed with caution or deposit SOL to the vault.')
          return
        }

        // Compute maximum token amount that keeps estimated fee + ATA rent <= vaultSpendable
        // feeSol = (amount * tokenPriceUsd) * feeRate / solPriceUsd
        // We reserve ataRentSol + a small safety buffer so transaction does not fail due to account creation or rounding.
        const effectiveSpendable = Math.max(0, vaultSpendable - ataRentSol - safetyBuffer)
        const maxByFee = (effectiveSpendable * solPriceUsd) / (tokenPriceUsd * feeRate)

        // Use the lesser of on-chain token balance and the fee-constrained max
        const allowed = Math.min(vaultTokenBalance, maxByFee)

        if (allowed <= 0) {
          setAmount('0')
          setLocalError('Vault has insufficient SOL to cover platform fees. Please deposit SOL or reduce trade size.')
        } else {
          // Respect token decimals when formatting
          const factor = Math.pow(10, Math.max(0, tokenDecimals || 0))
          const truncated = Math.floor(allowed * factor) / factor
          setAmount(truncated.toString())
          setLocalError(null)
        }
      } else {
        setAmount('0')
      }
    }
  }

  const copierCount = metrics?.totalCopiers ?? masterVault?._count?.copierVaults ?? 0
  const totalAumUsd = metrics?.totalAumUsd ?? 0

  const tradeSizeNum = parseFloat(amount) || 0
  const volumeFeeBps = masterVault?.volumeFeeBps ?? 0
  const platformFeeRate = (volumeFeeBps * 0.2) / 10000 // fraction (e.g., 0.0002)

  // Estimate platform fee in SOL units. For Buy trades, tradeSizeNum is SOL already.
  // For Sell trades, tradeSizeNum is token units (e.g., USDC/JUP) — convert to USD then to SOL.
  const estimatedFeeSol = (() => {
    if (tradeSizeNum <= 0) return 0
    if (tradeType === 'Buy') {
      return tradeSizeNum * platformFeeRate
    }
    // Sell flow: need tokenPrice (USD per token) and solPrice (USD per SOL)
    const tokenPriceUsd = tokenPrice
    const solPriceUsd = solPrice?.price
    if (!tokenPriceUsd || !solPriceUsd || platformFeeRate <= 0) {
      // Unable to estimate fee in SOL safely — return a sentinel (0) so UI can warn.
      return 0
    }
    const feeUsd = tradeSizeNum * tokenPriceUsd * platformFeeRate
    return feeUsd / solPriceUsd
  })()

  // Total SOL that will be deducted from the vault PDA (only fees are taken in SOL for Sell)
  const totalSolRequired = estimatedFeeSol
  const isOverBalance = totalSolRequired > vaultSpendable

  const isInvalidAmount = tradeSizeNum <= 0

  const isTokenValid = resolvedMint.length > 0 && tokenSymbol !== null && !tokenError
  

  const defaultChartPair = 'SOL/USDC'
  const chartPair =
    tokenSymbol && !tokenError
      ? `${tokenSymbol}/${tokenQuote}`
      : defaultChartPair
  const shouldShowChart = tokenSymbol && !tokenError

  useEffect(() => {
    const trimmed = tokenAddress.trim()

    if (trimmed.length < 2) {
      return
    }

    let cancelled = false
    let timeoutId: ReturnType<typeof setTimeout> | null = null

    const tryJupiter = async (): Promise<boolean> => {
      try {
        const jupRes = await fetch(
          `${JUPITER_TOKEN_API}/search?query=${encodeURIComponent(trimmed)}`
        )
        if (cancelled) return false
        const jupData = await jupRes.json()
        if (cancelled) return false

        const list = Array.isArray(jupData) ? jupData : []
        const bestJup = list.length > 0 ? list[0] : null
        const jupAddress = bestJup?.id || bestJup?.address

        if (bestJup && jupAddress) {
          if (!cancelled) {
            setTokenSymbol(bestJup.symbol?.toUpperCase() || bestJup.name?.toUpperCase())
            setTokenQuote(jupAddress === SOL_MINT ? 'USDC' : 'SOL')
            setTokenPrice(bestJup.usdPrice || null)
            setResolvedMint(jupAddress)
            setTokenDecimals(bestJup.decimals || 9)
            setTokenError(null)
          }
          return true
        }
        return false
      } catch {
        return false
      }
    }

    const fetchToken = async () => {
      // Try DexScreener first (works for pool addresses)
      let dexResolved = false
      try {
        const dexRes = await fetch(`${DEXSCREENER_API}/pairs/solana/${trimmed}`)
        if (cancelled) return
        const dexData = await dexRes.json()
        if (cancelled) return

        if (dexData?.pairs && dexData.pairs.length > 0) {
            const pair = dexData.pairs[0]
            const baseToken = pair.baseToken
            if (!cancelled) {
              setTokenSymbol(baseToken.symbol.toUpperCase())
              setTokenQuote(baseToken.address === SOL_MINT ? 'USDC' : 'SOL')
              setTokenPrice(parseFloat(pair.priceUsd) || null)
              setResolvedMint(baseToken.address)
              setTokenDecimals(baseToken.decimals || 9)
              setTokenError(null)
            }
            dexResolved = true
          }
      } catch {
        // DexScreener failed — fall through to Jupiter
      }

      if (cancelled) return
      if (dexResolved) return

      // Try Jupiter as fallback (works for mint addresses and token symbols)
      const jupResolved = await tryJupiter()

      if (cancelled) return
      if (!jupResolved) {
        setTokenSymbol(null)
        setTokenPrice(null)
        setResolvedMint('')
        setTokenError('Token not found')
      }
    }

    timeoutId = setTimeout(() => {
      if (!cancelled) fetchToken()
    }, 500)

    return () => {
      cancelled = true
      if (timeoutId) clearTimeout(timeoutId)
    }
  }, [tokenAddress])

  useEffect(() => {
    // Intentionally omitting prefilledTokenAddress to prevent clearing the input
    // when setPrefilledTokenAddress(null) is called.
  }, [open])

  // Fetch vault token balance for SELL flows so user cannot sell more than owned
  useEffect(() => {
    let cancelled = false
    const fetchVaultTokenBalance = async () => {
      try {
        if (!resolvedMint || !masterVault) return
        const connection = new Connection(endpoint, 'confirmed')
        const vaultPub = new PublicKey(masterVault.vaultPda)

        if (resolvedMint === SOL_MINT) {
          if (cancelled) return
          setVaultTokenBalance(vaultSpendable)
          return
        }

        // For SPL tokens, use parsed RPC to get UI amount
        const parsed = await connection.getParsedTokenAccountsByOwner(vaultPub, { mint: new PublicKey(resolvedMint) })
        if (cancelled) return
        if (parsed.value && parsed.value.length > 0) {
          const info = parsed.value[0].account.data.parsed.info
          const uiAmount = info.tokenAmount.uiAmount || 0
          setVaultTokenBalance(uiAmount)
        } else {
          setVaultTokenBalance(0)
        }
      } catch (err) {
        console.debug('Failed to fetch vault token balance:', err)
        setVaultTokenBalance(null)
      }
    }

    if (open && tradeType === 'Sell') fetchVaultTokenBalance()

    return () => { cancelled = true }
  }, [resolvedMint, open, tradeType, masterVault])

  const isTierConfigError =
    manualBootstrap ||
    (opError?.includes('tier_config') && opError?.includes('3012')) ||
    opError?.includes('initialize_tier_config')
  const isRiskConfigError =
    opError?.includes('risk_config') && opError?.includes('3012')

  const currentPrice = tokenPrice ?? solPrice?.price ?? 150

  const timeframes = ['1M', '5M', '15M', '1H', '4H']
  const slippageOptions = ['0.3%', '0.5%', '1%']

  const handleBootstrap = async () => {
    setStatus('loading')
    setLocalError(null)
    try {
      if (isTierConfigError) {
        await initializeTierConfig()
      } else if (isRiskConfigError) {
        await initializeRiskConfig()
      }
      setStatus('idle')
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : 'Bootstrap failed'
      setLocalError(errorMessage)
      setStatus('error')
    }
  }

  const handleExecuteTrade = async () => {
    if (!masterVault) return

    setStatus('loading')
    setLocalError(null)

    try {
      const isCustomToken = resolvedMint && resolvedMint.length > 0 && tokenSymbol !== null
      const isActuallyCustom = isCustomToken && resolvedMint !== SOL_MINT

      // If it's a custom token (including USDC/USDT), 
      // Buy = Spend SOL to get Token
      // Sell = Spend Token to get SOL
      // If it's SOL (e.g. user entered SOL mint), then we default to SOL/USDC pair
      // Buy = Spend USDC to get SOL
      // Sell = Spend SOL to get USDC
      const tokenIn = isActuallyCustom
        ? (tradeType === 'Buy' ? SOL_MINT : resolvedMint)
        : (tradeType === 'Buy' ? USDC_MINT : SOL_MINT)
        
      const tokenOut = isActuallyCustom
        ? (tradeType === 'Buy' ? resolvedMint : SOL_MINT)
        : (tradeType === 'Buy' ? SOL_MINT : USDC_MINT)

      // Calculate amount in base units
      const decimals = tokenIn === SOL_MINT ? 9 : (tokenIn === USDC_MINT ? 6 : tokenDecimals)
      const amountIn = Math.floor(parseFloat(amount) * Math.pow(10, decimals))

      if (amountIn <= 0) throw new Error('Invalid trade amount')

      // Guard against buying SOL (base currency)
      if (resolvedMint === SOL_MINT && tradeType === 'Buy') {
        throw new Error('SOL is the base currency and cannot be bought as a position. SOL returns to vault capital automatically. To exit an existing position, use the SELL button on the position card.')
      }

      if (!tokenIn || !tokenOut) {
        throw new Error('Please select a token to trade')
      }

      // Prevent selling more than vault owns for Sell flows of SPL tokens
      if (tradeType === 'Sell' && resolvedMint !== SOL_MINT && vaultTokenBalance !== null) {
        const amountFloat = parseFloat(amount)
        if (amountFloat > (vaultTokenBalance + 1e-9)) {
          throw new Error('Trade amount exceeds vault token balance')
        }
      }

      const params = {
        tokenIn,
        tokenOut,
        amountIn,
        oraclePrice: Math.floor(currentPrice * 1e6),
        tradeType: tradeType as 'Buy' | 'Sell',
        slippage
      }

      await callTrade(params)

      setStatus('success')

      // Immediate refresh for on-chain state
      refetchAll()

      // Start polling for backend indexing (trade record, position state)
      const interval = setInterval(() => {
        refetchAll()
      }, 3000)

      // Clear interval after 15 seconds
      setTimeout(() => clearInterval(interval), 15000)

      setTimeout(() => {
        onClose()
        setStatus('idle')
      }, 2000)
    } catch (err: unknown) {
      console.error('Trade flow failed:', err)
      setStatus('error')
      const errorMessage =
        err instanceof Error ? err.message : 'Trade execution failed'
      setLocalError(errorMessage)
    }
  }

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
                Call Trade{' '}
                {/* {masterVault ? `(◎ ${masterVault.balance?.toFixed(2)})` : ''} */}
              </h2>

              <div className='flex items-center gap-3'>
                <Link
                  to={'https://t.me/ZephyrAssist'}
                  target='_blank'
                  style={{ backgroundImage: `url("/images/support.svg")` }}
                  className='bg-center bg-cover h-3 w-3 block'
                ></Link>
                <button
                  onClick={onClose}
                  className='text-[#7DAAA4] hover:text-white'
                >
                  ✕
                </button>
              </div>
            </div>

            <div className='flex flex-col gap-2 mb-4 p-3 bg-yellow-500/5 border border-yellow-500/20 rounded-xl'>
              <p className='text-[11px] font-bold text-yellow-500 uppercase tracking-wider flex items-center gap-2'>
                <FiAlertTriangle /> Protocol Admin Controls
              </p>
              <p className='text-[10px] text-yellow-200/60'>
                If you see "TierConfig" errors, the protocol needs to be
                initialized.
              </p>
              <button
                onClick={() => setManualBootstrap(prev => !prev)}
                className='text-[10px] bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-500 py-1 px-2 rounded border border-yellow-500/30 transition-colors w-fit'
              >
                {manualBootstrap
                  ? 'Hide Initialization'
                  : 'Show Initialization Buttons'}
              </button>
            </div>

            {/* CHART + TOGGLER */}
            <div className='bg-[#0A2B27] rounded-xl p-4 mb-4'>
              <div className='flex justify-between items-center mb-3'>
                <span className='text-[12px] text-white font-[900]'>
                  {chartPair}{' '}
                  <span className='text-[#22C55E] font-[700]'>
                    {formatPrice(currentPrice)}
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
              {shouldShowChart ? (
                <SolanaChart
                  key={chartPair}
                  pair={chartPair}
                  interval={timeframe}
                />
              ) : (
                <div className='w-full h-40 flex items-center justify-center bg-[#0A2B27] rounded-lg'>
                  <span className='text-[#607572] text-[12px]'>
                    Enter a valid token to view chart
                  </span>
                </div>
              )}
            </div>

            <div className='flex justify-between items-center gap-5'>
              {/* TARGET TOKEN */}
              <div className='relative w-full '>
                <input
                  value={tokenAddress}
                  onChange={e => setTokenAddress(e.target.value)}
                  placeholder='Paste token mint address (required)'
                  className={`w-full bg-[#0a1414] border pl-3 pr-3 py-3 rounded-xl mb-3 outline-none text-[#E8F6F3] font-mono text-[10px] transition-shadow duration-300 ${
                    tokenAddress.trim().length === 0
                      ? 'border-[#123F3A] shadow-none'
                      : isTokenValid
                        ? 'border-green-500/60 shadow-[0_0_3px_theme(colors.green.500/0.5)]'
                        : 'border-red-500/60 shadow-[0_0_3px_theme(colors.red.500/0.5)]'
                  }`}
                />
              </div>
              {/* DIRECTION */}
              <button
                onClick={() =>
                  setTradeType(t => (t === 'Buy' ? 'Sell' : 'Buy'))
                }
                className={`w-full ${
                  tradeType === 'Buy'
                    ? 'bg-dir text-[#00C896] border-dirborder'
                    : 'bg-red-900/20 text-red-500 border-red-500/30'
                } border py-3 rounded-2xl mb-4 font-medium transition-colors`}
              >
                <span className='text-[13px] font-[900] flex items-center justify-center gap-2'>
                  <HiLightningBolt size={16} />
                  {tradeType.toUpperCase()}
                </span>
              </button>
            </div>

            {/* TRADE SIZE */}
            <div className='mb-4 flex flex-col gap-2'>
              <div className='w-full flex justify-between items-end px-1'>
                <span className='font-[900] text-[11px] text-[#50706c] uppercase tracking-wider'>
                  Trade Size {tradeType === 'Sell' && resolvedMint && resolvedMint !== SOL_MINT ? `(${tokenSymbol || 'TOKEN'})` : '(SOL)'}
                </span>
                <div className='flex flex-col items-end gap-0.5'>
                  <span className='text-[10px] text-[#607572] font-[700]'>
                    Total: <span className='text-[#98A7A5]'>{vaultTotal.toFixed(6)} SOL</span>
                  </span>
                  <span className='text-[10px] text-[#607572] font-[700]'>
                    Rent: <span className='text-[#98A7A5]'>{vaultRentExempt.toFixed(6)} SOL</span>
                  </span>
                  <span className='text-[11px] text-[#50706c] font-[900]'>
                    Spendable:{' '}
                    <span className={vaultSpendable > 0.005 ? 'text-[#E8F6F3]' : 'text-[#F1948A]'}>
                      {vaultSpendable.toFixed(6)} SOL
                    </span>
                  </span>
                </div>
              </div>

              <div className='w-full relative flex items-center'>
                <input
                  type='number'
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder='0.5'
                  className='w-full bg-[#062421] font-[900] border border-[#123F3A] p-3 rounded-lg text-[20px] outline-none pr-16'
                />
                <button
                  onClick={handleMax}
                  className='absolute right-3 px-2 py-1 rounded bg-[#09211f] text-[#6ef3d6] border border-[#1f4d47] text-[10px] font-[900] hover:bg-[#0a2b27] transition-colors'
                >
                  MAX
                </button>
              </div>

              {tradeType === 'Sell' && (
                <div className='text-[11px] text-[#607572] mt-2'>
                  {resolvedMint === SOL_MINT ? 'SOL Balance:' : resolvedMint === USDC_MINT ? 'USDC Balance:' : tokenSymbol ? `${tokenSymbol} Balance:` : 'Token Balance:'} <span className='text-white font-[900]'>
                    {vaultTokenBalance !== null ? vaultTokenBalance.toFixed(Math.max(0, Math.min(6, tokenDecimals))) : 'Fetching...'} {resolvedMint === SOL_MINT ? 'SOL' : tokenSymbol || (resolvedMint ? `${resolvedMint.slice(0,4)}...` : '')}
                  </span>
                </div>
              )}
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
                  value={slippageOptions.includes(slippage) ? '' : slippage.replace('%', '')}
                  onChange={(e) => {
                    const val = e.target.value
                    if (val === '') {
                      setSlippage('0.5%')
                    } else {
                      setSlippage(val.endsWith('%') ? val : val + '%')
                    }
                  }}
                  className='bg-[#0a1414] border border-[#123F3A] px-3 py-4 rounded-2xl text-[11px] w-[40%] outline-none'
                />
              </div>
            </div>

            {/* WARNING: Buying SOL is not allowed */}
            {resolvedMint === SOL_MINT && tradeType === 'Buy' && (
              <div className='bg-yellow-900/20 border border-yellow-500/50 p-3 rounded-lg flex items-start gap-2 mb-4'>
                <FiAlertTriangle
                  className='text-yellow-500 shrink-0 mt-0.5'
                  size={14}
                />
                <div className='text-[11px] text-yellow-200 leading-tight'>
                  <p className='font-bold'>Cannot buy SOL directly</p>
                  <p>
                    SOL is the base currency and returns to vault capital automatically. 
                    If you want to exit an existing position, use the <span className='text-white font-bold'>SELL</span> button on the position card in My Positions.
                  </p>
                </div>
              </div>
            )}

            {/* ERROR MESSAGE */}
            {(localError || opError || isOverBalance) && (
              <div className='bg-red-900/20 border border-red-500/50 p-3 rounded-lg flex items-start gap-2 mb-4'>
                <FiAlertTriangle
                  className='text-red-500 shrink-0 mt-0.5'
                  size={14}
                />
                <div className='text-[11px] text-red-200 leading-tight space-y-1'>
                  {isOverBalance ? (
                    <>
                      <p className='font-bold'>Insufficient spendable balance.</p>
                      <p>
                        Your vault has {vaultTotal.toFixed(4)} SOL total, but {vaultRentExempt.toFixed(4)} SOL must remain in the vault to keep it active (rent exemption). 
                        Only {vaultSpendable.toFixed(4)} SOL is available for trading.
                      </p>
                    </>
                  ) : (
                    <p>{localError || opError}</p>
                  )}
                </div>
              </div>
            )}
            {/* COPIER IMPACT */}
            <div className='mt-4'>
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
                    {copierCount} COPIERS
                  </span>
                  <span className='text-[#607572] text-[10px] font-[700]'>
                    $
                    {totalAumUsd.toLocaleString(undefined, {
                      maximumFractionDigits: 0
                    })}{' '}
                    AUM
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

            {/* BOOTSTRAP BUTTON */}
            {(isTierConfigError || isRiskConfigError) && (
              <button
                onClick={handleBootstrap}
                className='mb-4 w-full bg-[#d4a800] text-black font-[900] py-3 rounded-xl shadow-[0_0_20px_rgba(212,168,0,0.35)] hover:brightness-110 transition-all text-[12px] tracking-[1px]'
              >
                BOOTSTRAP PROGRAM {isTierConfigError ? 'TIERS' : 'RISK'}{' '}
                (ONE-TIME)
              </button>
            )}

            {/* BUTTON */}
            {(() => {
              const isTokenEmpty = tokenAddress.trim().length === 0
              const isTokenResolving = !isTokenEmpty && !isTokenValid && !tokenError
              const isTokenInvalid = !isTokenEmpty && !isTokenValid && !!tokenError
              const isBuyingSol = resolvedMint === SOL_MINT && tradeType === 'Buy'
              const amountFloat = parseFloat(amount) || 0
              const hasEnoughToken = !(tradeType === 'Sell' && resolvedMint && resolvedMint !== SOL_MINT && vaultTokenBalance !== null && amountFloat > vaultTokenBalance)
              const canExecute = isTokenValid && !isInvalidAmount && !isOverBalance && !!masterVault && hasEnoughToken && !isBuyingSol
              const isDisabled = status === 'loading' || !canExecute

              let label: React.ReactNode
              if (status === 'loading') {
                label = 'EXECUTING TRADE...'
              } else if (status === 'success') {
                label = 'TRADE SUCCESSFUL!'
              } else if (!masterVault) {
                label = 'VAULT NOT READY'
              } else if (isTokenEmpty) {
                label = 'ENTER TOKEN ADDRESS'
              } else if (isTokenResolving) {
                label = 'RESOLVING TOKEN...'
              } else if (isTokenInvalid) {
                label = 'INVALID TOKEN ADDRESS'
              } else if (isBuyingSol) {
                label = 'CANNOT BUY SOL'
              } else if (isOverBalance) {
                label = 'INSUFFICIENT BALANCE'
              } else if (!hasEnoughToken) {
                label = 'AMOUNT EXCEEDS VAULT BALANCE'
              } else if (isInvalidAmount) {
                label = 'ENTER TRADE SIZE'
              } else {
                label = <><HiOutlineLightningBolt size={16} /> EXECUTE {tradeType.toUpperCase()} CALL</>
              }

              return (
                <button
                  disabled={isDisabled}
                  onClick={handleExecuteTrade}
                  className={`mt-4 w-full py-3 rounded-xl transition-all font-semibold
                    ${
                      isDisabled
                        ? 'bg-gray-800 cursor-not-allowed text-gray-500 shadow-none'
                        : status === 'success'
                        ? 'bg-green-500 text-black shadow-[0_0_20px_rgba(34,197,94,0.35)]'
                        : 'bg-gradient-to-r from-[#F59E0B] to-[#F97316] text-black hover:brightness-110 shadow-[0_0_20px_rgba(249,115,22,0.35)]'
                    }`}
                >
                  <span className='flex items-center justify-center gap-2'>{label}</span>
                </button>
              )
            })()}

            <div className='text-[10px] text-[#6B8F88] mt-3 text-center font-[900] flex justify-center items-center'>
              <div className='w-[60%] flex flex-col gap-3 lg:flex-row justify-between  items-center'>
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