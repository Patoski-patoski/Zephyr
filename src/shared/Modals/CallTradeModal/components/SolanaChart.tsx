import { useEffect, useRef } from 'react'
import {
  createChart,
  ColorType,
  CandlestickSeries,
  LineSeries,
  type UTCTimestamp
} from 'lightweight-charts'

// ✅ Point these at your actual indexer URLs when ready
const INDEXER_API = 'https://your-indexer.zephyr.xyz'
const INDEXER_WS = 'wss://your-indexer.zephyr.xyz/ws'

const intervalMap: Record<string, string> = {
  '1M': '1m',
  '5M': '5m',
  '15M': '15m',
  '1H': '1h',
  '4H': '4h'
}

type Props = {
  interval?: string
  pair?: string
}

const SolanaChart = ({ interval = '15M', pair = 'SOL/USDC' }: Props) => {
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const loadingRef = useRef<HTMLDivElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)

  const showLoading = () => {
    if (loadingRef.current) loadingRef.current.style.display = 'flex'
    if (errorRef.current) errorRef.current.style.display = 'none'
  }
  const showError = () => {
    if (loadingRef.current) loadingRef.current.style.display = 'none'
    if (errorRef.current) errorRef.current.style.display = 'flex'
  }
  const hideOverlays = () => {
    if (loadingRef.current) loadingRef.current.style.display = 'none'
    if (errorRef.current) errorRef.current.style.display = 'none'
  }

  useEffect(() => {
    if (!chartContainerRef.current) return

    showLoading()

    let cancelled = false
    let ws: WebSocket | null = null
    let oraclePoll: ReturnType<typeof setInterval> | null = null
    const controller = new AbortController()

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#7DAAA4'
      },
      grid: {
        vertLines: { color: '#0f3a33' },
        horzLines: { color: '#0f3a33' }
      },
      crosshair: { mode: 1 },
      rightPriceScale: { borderColor: '#0f3a33' },
      timeScale: { borderColor: '#0f3a33', timeVisible: true },
      width: chartContainerRef.current.clientWidth,
      height: 160
    })

    // ✅ Candlestick series — indexer gives full OHLC so use candles not area
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#00C896',
      downColor: '#EF4444',
      borderUpColor: '#00C896',
      borderDownColor: '#EF4444',
      wickUpColor: '#00C896',
      wickDownColor: '#EF4444'
    })

    // ✅ Oracle price line — separate series, overlays on top of candles
    const oracleLine = chart.addSeries(LineSeries, {
      color: '#F59E0B',
      lineWidth: 1,
      lineStyle: 2, // dashed
      priceLineVisible: false,
      lastValueVisible: true,
      title: 'Oracle'
    })

    const cgInterval = intervalMap[interval] ?? '15m'

    // ─── STEP 1: Load historical OHLC candles from your indexer ───
    fetch(
      `${INDEXER_API}/chart?pair=${encodeURIComponent(
        pair
      )}&interval=${cgInterval}`,
      { signal: controller.signal }
    )
      .then(res => {
        if (!res.ok) throw new Error('fetch failed')
        return res.json()
      })
      .then(data => {
        if (cancelled) return

        // Your indexer returns: [{ timestamp, open, high, low, close, volume }]
        const candles = data.map(
          (c: {
            timestamp: number
            open: number
            high: number
            low: number
            close: number
          }) => ({
            time: Math.floor(c.timestamp / 1000) as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close
          })
        )

        candleSeries.setData(candles)
        chart.timeScale().fitContent()
        hideOverlays()

        // ─── STEP 2: Open WebSocket for live candle updates ───
        ws = new WebSocket(
          `${INDEXER_WS}?pair=${encodeURIComponent(
            pair
          )}&interval=${cgInterval}`
        )

        ws.onmessage = event => {
          const msg = JSON.parse(event.data)
          // Your indexer pushes: { timestamp, open, high, low, close }
          candleSeries.update({
            time: Math.floor(msg.timestamp / 1000) as UTCTimestamp,
            open: msg.open,
            high: msg.high,
            low: msg.low,
            close: msg.close
          })
        }

        ws.onerror = () => showError()

        // ─── STEP 3: Poll oracle price every 500ms (doc says 400ms–1s) ───
        // This is the yellow dashed line — fills gaps when no trades occur
        const fetchOraclePrice = () => {
          fetch(`${INDEXER_API}/price?pair=${encodeURIComponent(pair)}`)
            .then(res => res.json())
            .then(data => {
              if (cancelled) return
              oracleLine.update({
                time: Math.floor(Date.now() / 1000) as UTCTimestamp,
                value: data.price
              })
            })
            .catch(() => {}) // silently fail — oracle is a fallback, not critical
        }

        fetchOraclePrice()
        oraclePoll = setInterval(fetchOraclePrice, 500)
      })
      .catch(err => {
        if (err.name === 'AbortError') return
        showError()
      })

    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth })
      }
    }
    window.addEventListener('resize', handleResize)

    return () => {
      cancelled = true
      controller.abort()
      ws?.close()
      if (oraclePoll) clearInterval(oraclePoll)
      window.removeEventListener('resize', handleResize)
      chart.remove()
    }
  }, [interval, pair])

  return (
    <div className='relative w-full'>
      <div ref={chartContainerRef} className='w-full h-40' />

      <div
        ref={loadingRef}
        style={{ display: 'flex' }}
        className='absolute inset-0 items-center justify-center bg-[#0A2B27] rounded-lg z-10'
      >
        <span className='text-[#00C896] text-[12px] animate-pulse'>
          Loading chart...
        </span>
      </div>

      <div
        ref={errorRef}
        style={{ display: 'none' }}
        className='absolute inset-0 items-center justify-center bg-[#0A2B27] rounded-lg z-10'
      >
        <span className='text-red-400 text-[12px]'>
          Failed to load — indexer unavailable
        </span>
      </div>
    </div>
  )
}

export default SolanaChart
