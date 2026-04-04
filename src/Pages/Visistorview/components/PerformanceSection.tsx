type InfoProps = {
  label: string
  value: string | number
}

export default function PerformanceSection () {
  return (
    <div className='bg-[#081f1f] rounded-2xl p-5 hover:bg-[#0c2a2a] transition'>
      <h3 className='text-sm text-gray-400 mb-4'>Performance Overview</h3>

      <div className='h-48 w-full bg-gradient-to-r from-transparent via-teal-500/20 to-transparent rounded-lg animate-pulse' />

      <div className='grid grid-cols-2 md:grid-cols-4 mt-6 gap-4 text-center'>
        <Info label='Equity' value='$1.2M' />
        <Info label='Open Pos' value={152} />
        <Info label='Total Trades' value={412} />
        <Info label='Avg Trade' value='$2,914' />
      </div>
    </div>
  )
}

function Info ({ label, value }: InfoProps) {
  return (
    <div className='transition hover:scale-105'>
      <p className='text-xs text-gray-500'>{label}</p>
      <p className='text-sm mt-1'>{value}</p>
    </div>
  )
}
