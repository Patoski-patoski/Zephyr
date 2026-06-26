// import { useWallet } from '@solana/wallet-adapter-react'
import { useWalletStore } from './wallet.store'
import { useWalletBalance } from './useWalletQuery'

const WalletPage = () => {
  // const { connected } = useWallet()
  const { publicKey, connected } = useWalletStore()

  const { data, isLoading } = useWalletBalance(publicKey ?? undefined)

  if (!connected) {
    return (
      <div className='flex flex-col items-center justify-center min-h-[60vh] gap-4'>
        <h1 className='text-2xl font-bold text-white'>Wallet</h1>
        <p className='text-[#5f7d84]'>Please connect your wallet using the button in the navbar.</p>
      </div>
    )
  }

  return (
    <div className='flex flex-col items-center justify-center min-h-[60vh] gap-4'>
      <h1 className='text-2xl font-bold text-white'>Your Wallet</h1>
      <p className='text-[#5f7d84]'>Address: {publicKey}</p>
      {isLoading && <p className='text-[#5f7d84]'>Loading balance...</p>}
      {data && <p className='text-[#5f7d84]'>Balance: {data.balance} SOL</p>}
    </div>
  )
}

export default WalletPage
