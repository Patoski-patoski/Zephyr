import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import LiveTrade from './LiveTrade'

vi.mock('@solana/wallet-adapter-react', () => ({
  useWallet: vi.fn(() => ({
    connected: false,
    publicKey: null
  }))
}))

vi.mock('../../../../trades/useTrades', () => ({
  useRecentTrades: vi.fn(() => ({
    trades: [],
    refetch: vi.fn()
  })),
  useCopierTrades: vi.fn(() => ({
    trades: [],
    refetch: vi.fn()
  })),
  useMasterTrades: vi.fn(() => ({
    trades: [],
    refetch: vi.fn()
  }))
}))

vi.mock('./useLiveTradeStore', () => ({
  useLiveTradeStore: vi.fn(() => ({
    activeTab: 'allTrades',
    setActiveTab: vi.fn()
  }))
}))

vi.mock('../../../../../Context/GeneralContext', () => ({
  useGeneralContext: vi.fn(() => ({
    setWalletModal: vi.fn()
  }))
}))

vi.mock('../../../../../core/config/solanaWallet', () => ({
  explorerClusterParam: vi.fn(() => ''),
  SOLANA_NETWORK: 'mainnet-beta'
}))

vi.mock('../../../../../core/hooks/usePrice', () => ({
  useSolPrice: vi.fn(() => ({ data: 150, isLoading: false }))
}))

vi.mock('../../../../master/useUserVaults', () => ({
  useUserVaults: vi.fn(() => ({ data: [], isLoading: false }))
}))

vi.mock('../../../../../core/hooks/useTokenMetadata', () => ({
  useTokenMetadata: vi.fn(() => ({ data: {}, isLoading: false }))
}))

describe('LiveTrade', () => {
  it('renders Live Trade header', () => {
    const { getByText } = render(
      <BrowserRouter>
        <LiveTrade />
      </BrowserRouter>
    )
    expect(getByText('LIVE TRADES')).toBeDefined()
  })

  it('renders both tabs', () => {
    const { getByText } = render(
      <BrowserRouter>
        <LiveTrade />
      </BrowserRouter>
    )
    expect(getByText('All Zephyr Trades')).toBeDefined()
    expect(getByText('My Positions')).toBeDefined()
  })
})