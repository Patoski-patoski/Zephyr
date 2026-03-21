import { useEffect, useRef } from 'react'
import { createChart, ColorType, AreaSeries, type UTCTimestamp } from 'lightweight-charts'

const intervalMap: Record<string, string> = {
  '1M':  '1m',
  '5M':  '5m',
  '15M': '15m',
  '1H':  '1h',
  '4H':  '4h',
}

type Props = {
  interval?: string
}

const SolanaChart = ({ interval = '15M' }: Props) => {
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const loadingRef = useRef<HTMLDivElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)

  const showLoading = () => {
    if (loadingRef.current) loadingRef.current.style.display = 'flex'
    if (errorRef.current)   errorRef.current.style.display   = 'none'
  }
  const showError = () => {
    if (loadingRef.current) loadingRef.current.style.display = 'none'
    if (errorRef.current)   errorRef.current.style.display   = 'flex'
  }
  const hideOverlays = () => {
    if (loadingRef.current) loadingRef.current.style.display = 'none'
    if (errorRef.current)   errorRef.current.style.display   = 'none'
  }

  useEffect(() => {
    if (!chartContainerRef.current) return

    showLoading()

    // ✅ FIX: flag that flips to true when cleanup runs
    // The .then() callback checks this before opening the WebSocket
    let cancelled = false
    let ws: WebSocket | null = null
    const controller = new AbortController()

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#7DAAA4',
      },
      grid: {
        vertLines: { color: '#0f3a33' },
        horzLines: { color: '#0f3a33' },
      },
      crosshair: { mode: 1 },
      rightPriceScale: { borderColor: '#0f3a33' },
      timeScale: { borderColor: '#0f3a33', timeVisible: true },
      width: chartContainerRef.current.clientWidth,
      height: 160,
    })

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: '#00C896',
      topColor: 'rgba(0, 200, 150, 0.3)',
      bottomColor: 'rgba(0, 200, 150, 0.0)',
      lineWidth: 2,
    })

    const binanceInterval = intervalMap[interval] ?? '15m'

    fetch(
      `https://api.binance.com/api/v3/klines?symbol=SOLUSDT&interval=${binanceInterval}&limit=100`,
      { signal: controller.signal }
    )
      .then(res => {
        if (!res.ok) throw new Error('fetch failed')
        return res.json()
      })
      .then(data => {
        // ✅ FIX: if cleanup already ran, don't open the WebSocket
        if (cancelled) return

        const historical = data.map((k: number[]) => ({
          time: Math.floor(k[0] / 1000) as UTCTimestamp,
          value: parseFloat(String(k[4])),
        }))
        areaSeries.setData(historical)
        chart.timeScale().fitContent()
        hideOverlays()

        ws = new WebSocket(
          `wss://stream.binance.com:9443/ws/solusdt@kline_${binanceInterval}`
        )

        ws.onmessage = (event) => {
          const msg = JSON.parse(event.data)
          const candle = msg.k
          areaSeries.update({
            time: Math.floor(candle.t / 1000) as UTCTimestamp,
            value: parseFloat(candle.c),
          })
        }

        ws.onerror = () => showError()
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
      cancelled = true       // ✅ tells .then() not to open a WebSocket
      controller.abort()     // ✅ cancels the fetch if still in flight
      ws?.close()            // ✅ closes WebSocket if it was already opened
      window.removeEventListener('resize', handleResize)
      chart.remove()
    }
  }, [interval])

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
          Failed to load — check network connection
        </span>
      </div>
    </div>
  )
}

export default SolanaChart
