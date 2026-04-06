// ================= RiskSection.tsx =================
export default function RiskSection () {
  return (
    <div className='grid md:grid-cols-2 gap-4'>
      <div className='bg-[#081f1f] p-5 rounded-2xl hover:bg-[#0c2a2a] transition'>
        <h3 className='text-sm text-gray-400 mb-4'>Risk & Consistency</h3>
        <p className='text-xl font-semibold'>78/100</p>
      </div>

      <div className='bg-[#081f1f] p-5 rounded-2xl hover:bg-[#0c2a2a] transition'>
        <h3 className='text-sm text-gray-400 mb-4'>Drawdown</h3>
        <p className='text-red-400 text-lg'>-12.4%</p>
      </div>
    </div>
  )
}
