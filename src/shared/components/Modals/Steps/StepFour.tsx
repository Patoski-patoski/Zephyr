type StepFourProps = {
  onClose: () => void
  onGoDashboard: () => void
}

export const StepFour = ({ onClose, onGoDashboard }: StepFourProps) => {
  return (
    <div className='flex flex-col h-full justify-between'>
      {/* ================= MAIN CONTENT ================= */}
      <div className='space-y-8 text-gray-300'>
        {/* SUCCESS ICON */}
        <div className='flex flex-col items-center pt-8'>
          <div className='relative flex items-center justify-center'>
            {/* Glow circle */}
            <div className='absolute h-24 w-24 bg-teal-400/20 rounded-full blur-2xl' />

            {/* Your custom check icon */}
            <div className='relative h-20 w-20 rounded-full border border-teal-400/40 flex items-center justify-center bg-[#0a1717]'>
              <span
                style={{ backgroundImage: `url("/images/check.svg")` }}
                className='inline-block bg-center bg-contain bg-no-repeat h-8 w-8'
              />
            </div>
          </div>

          <h2 className='text-white text-xl font-semibold mt-6'>
            Active Copy Enabled
          </h2>

          <p className='text-gray-400 text-sm text-center mt-2 max-w-md'>
            You are now mirroring{' '}
            <span className='text-white font-medium'>@AlphaPrime</span>. Your
            assets are deposited in the on-chain vault.
          </p>
        </div>

        {/* VAULT SUMMARY CARD */}
        <div className='bg-[#0a1717] border border-[#1c3535] rounded-xl p-5 space-y-5'>
          {/* HEADER */}
          <div className='flex justify-between items-center'>
            <div>
              <p className='text-white font-medium'>AlphaPrime Vault</p>
              <p className='text-xs text-gray-500'>7xWp...3aQ1</p>
            </div>

            <span className='text-xs bg-green-500/20 text-green-400 px-2 py-1 rounded-md'>
              • LIVE
            </span>
          </div>

          {/* GRID */}
          <div className='grid grid-cols-2 gap-6 text-sm'>
            <div>
              <p className='text-gray-400 text-xs mb-1'>INITIAL DEPOSIT</p>
              <p className='text-white font-semibold'>50.00 SOL</p>
            </div>

            <div>
              <p className='text-gray-400 text-xs mb-1'>STOP LOSS</p>
              <p className='text-red-400 font-semibold'>-15.0%</p>
            </div>

            <div>
              <p className='text-gray-400 text-xs mb-1'>POSITION SIZE</p>
              <p className='text-white font-semibold'>Fixed (2.5 SOL)</p>
            </div>

            <div>
              <p className='text-gray-400 text-xs mb-1'>TAKE PROFIT</p>
              <p className='text-white font-semibold'>None Set</p>
            </div>
          </div>

          {/* TRANSACTION ROW */}
          <div className='flex justify-between items-center text-xs text-gray-500 border-t border-[#1c3535] pt-4'>
            <span>Transaction ID</span>

            <button className='text-teal-400 hover:underline'>
              View on Solscan ↗
            </button>
          </div>
        </div>

        {/* PRIMARY CTA */}
        <button
          onClick={onGoDashboard}
          className='w-full py-3 rounded-lg bg-teal-400 text-black font-semibold hover:brightness-110 transition'
        >
          View Portfolio Dashboard
        </button>

        {/* CLOSE TEXT BUTTON */}
        <div className='text-center'>
          <button
            onClick={onClose}
            className='text-gray-400 text-sm hover:text-white transition'
          >
            Close
          </button>
        </div>
      </div>

      {/* ================= GUARANTEE STRIP ================= */}
      <div className='mt-10 bg-yellow-500/10 border-t border-yellow-500/20 px-6 py-4 text-xs text-yellow-400'>
        <p className='font-medium mb-1'>Non-Custodial Guarantee</p>
        <p>
          All vault permissions are enforced on-chain via smart contracts. The
          backend never holds your private keys or signs transactions on your
          behalf.
        </p>
      </div>
    </div>
  )
}
