import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { FiArrowRight } from 'react-icons/fi'
import { MdOutlineAccountBalanceWallet } from 'react-icons/md'
import { useWallet } from '@solana/wallet-adapter-react'
import { useUserVaults } from '../../../../features/master/useUserVaults'
import { useVaultOperations } from '../../../../features/master/useVaultOperations'
import { useVaultBalance } from '../../../../features/vault/useVaultBalance'
import { useWalletBalance } from '../../../../features/wallet/useWalletQuery'
import { useSolPrice } from '../../../../core/hooks/usePrice'
import { useGeneralContext } from '../../../../Context/GeneralContext'
import { DepositModal } from '../../DepositModal/DepositModal'

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Props {
  onNext: () => void
  onBack: () => void
  vaultAddress: string
}

// ─── INNER COMPONENTS ─────────────────────────────────────────────────────────

const StepIndicator = () => (
  <div className='flex items-center gap-2 mb-5'>
    <div className='flex gap-1.5'>
      {[true, true, true, true, false].map((active, i) => (
        <div
          key={i}
          className={`h-[3px] rounded-sm ${
            active ? 'w-7 bg-[#00d4a8]' : 'w-5 bg-[#1e3530]'
          }`}
        />
      ))}
    </div>
    <span
      className='text-[11px] text-[#8ba8a2] tracking-[0.08em] font-medium ml-1.5'
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      STEP 4 OF 5
    </span>
  </div>
)

const BackButton = ({ onClick }: { onClick: () => void }) => (
  <motion.button
    whileHover={{ scale: 1.02 }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    className='flex-1 py-[13px] bg-transparent border border-[#1a3530] rounded-[10px] text-white  text-[14px] tracking-[0.5px] cursor-pointer font-[900] leading-[21px] uppercase'
  >
    Skip
  </motion.button>
)

const PrimaryButton = ({
  onClick,
  label
}: {
  onClick: () => void
  label: string
}) => (
  <motion.button
    whileHover={{ scale: 1.02, filter: 'brightness(1.1)' }}
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    className='flex-[1.8] py-[13px] bg-[#00a08a] rounded-[10px] text-white  text-[14px] tracking-[0.5px] font-[900] leading-[21px] cursor-pointer border-none'
  >
    {label}
  </motion.button>
)

const TransferDiagram = () => (
  <div className='flex items-center justify-center gap-3 py-4'>
    {/* Wallet node */}
    <div className='flex flex-col items-center gap-1.5'>
      <div className='bg-mwallet h-[40px]  w-[40px]  flex justify-center items-center  p-2 rounded-full'>
        <span
          className='bg-center bg-cover h-[20px] w-[20px] text-[#00C0A8] '
          style={{ backgroundImage: `url("/images/wallet.svg")` }}
        ></span>
      </div>

      <span className='text-[10px] font-[700] tracking-[0.08em] leading-[15px] text-[#607572]'>
        WALLET
      </span>
    </div>

    {/* Arrow */}
    <FiArrowRight className='text-[#8ba8a2] text-[16px] mb-[18px]' />

    {/* Vault node */}
    <div className='flex flex-col items-center gap-1.5'>
      <div className='bg-[#00C0A8] h-[40px] w-[40px] flex justify-center items-center  p-2 rounded-full shadow-[0_4px_10px_0px_rgba(256,256,256,0.3)]'>
        <span
          className='bg-center bg-cover h-[20px] w-[20px] '
          style={{ backgroundImage: `url("/images/wallet_white.svg")` }}
        ></span>
      </div>
      <span className='text-[10px] font-[700] tracking-[0.08em] leading-[15px] text-[#607572]'>
        VAULT
      </span>
    </div>
  </div>
)

// ─── COMPONENT ────────────────────────────────────────────────────────────────

const Step4FundVault: React.FC<Props> = ({ onNext, vaultAddress }) => {

  const { publicKey, connected } = useWallet()
  const { setSelectedVaultPda } = useGeneralContext()

  const { refetchAll } = useUserVaults()

  const {
    error: opError
  } = useVaultOperations()

  const walletAddress = publicKey?.toBase58()
  const { data: balanceData } = useWalletBalance(walletAddress)
  const vaultBalance = useVaultBalance(vaultAddress)
  const { data: solPriceData } = useSolPrice()

  const balance = balanceData?.balance ?? null
  const solPrice = solPriceData?.price ?? 150

  const [showUsdc, setShowUsdc] = useState(false)
  const [depositModalOpen, setDepositModalOpen] = useState(false)

  const handleOpenDepositModal = () => {
    setSelectedVaultPda(vaultAddress)
    setDepositModalOpen(true)
  }

  const handleDepositModalClose = () => {
    setDepositModalOpen(false)
    refetchAll()
    onNext()
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -30 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
    >
      <StepIndicator />

      <h1 className='font-[900] text-[16px] md:text-[20px] leading-[38px] text-white mb-2.5 '>
        Fund Your Trading Vault
      </h1>
      <p className='text-[13px] font-[500] text-[#a3d2cb] mb-6'>
        Deposit funds to start executing trades from your vault.
      </p>

      {/* Balance cards */}
      <div className='grid grid-cols-2 gap-2.5 mb-[22px]'>
        {/* Wallet Balance */}
        <div className='bg-[#0d2420] border border-[#1a3d34] rounded-xl px-4 py-3.5'>
          <div className='flex items-center gap-1.5 mb-2'>
            <span
              style={{ backgroundImage: `url("/images/wallet.svg")` }}
              className='bg-center bg-cover w-[16px] h-[16px]'
            ></span>
            <span className='text-[11px] font-[700] leading-[16.5px] uppercase tracking-[0.08em] text-[#6e8885]'>
              WALLET BALANCE
            </span>
          </div>

          {connected && balance !== null && (
            <button
              onClick={() => setShowUsdc(!showUsdc)}
              className='flex items-center gap-2 text-[14px] font-[700] leading-[16.5px] uppercase tracking-[0.08em] text-[#6e8885]'
            >
              <span
                style={{
                  backgroundImage: `url("/images/${
                    showUsdc ? 'usdc.svg' : 'solana.svg'
                  }")`
                }}
                className='inline-block bg-enter bg-cover h-[16px] w-[16px]'
              ></span>
              {showUsdc
                ? `${(balance * solPrice).toFixed(2)} USDC`
                : `${balance.toFixed(2)} SOL`}
            </button>
          )}
        </div>

        {/* Vault Balance */}
        <div className='bg-[#0d2420] border border-[#1a3d34] rounded-xl px-4 py-3.5'>
          <div className='flex items-center gap-1.5 mb-2'>
            <MdOutlineAccountBalanceWallet className='text-[#8ba8a2] text-[12px]' />
            <span className='text-[11px] font-[700] leading-[16.5px] uppercase tracking-[0.08em] text-[#6e8885]'>
              VAULT BALANCE
            </span>
          </div>
          <p className='text-[20px] font-extrabold text-white m-0 leading-none'>
            <span className='text-[20px] font-[900] leading-[30px] text-white'>
              {vaultBalance.data !== undefined
                ? `${vaultBalance.data.toFixed(4)} SOL`
                : '0.0000 SOL'}
            </span>
          </p>
          {vaultAddress && (
            <p className='text-[10px] text-[#6e8885] mt-1 truncate'>
              {vaultAddress.slice(0, 4)}...{vaultAddress.slice(-4)}
            </p>
          )}
        </div>
      </div>

      {/* Transfer diagram */}
      <TransferDiagram />

      {/* Actions */}
      <div className='flex flex-col gap-3 mt-2'>
        {opError && (
          <p className='text-red-400 text-[13px] font-[700] mb-2'>{opError}</p>
        )}

        <div className='flex items-center gap-3'>
          <PrimaryButton
            onClick={handleOpenDepositModal}
            label='DEPOSIT FUNDS'
          />
          <BackButton onClick={onNext} />
        </div>
      </div>

      <DepositModal
        open={depositModalOpen}
        onClose={handleDepositModalClose}
      />
    </motion.div>
  )
}

export default Step4FundVault
