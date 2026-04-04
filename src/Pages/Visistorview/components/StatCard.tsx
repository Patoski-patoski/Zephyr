type StatCardProps = {
  label: string
  value: string | number
  positive?: boolean
  negative?: boolean
}

export default function StatCard ({
  label,
  value,
  positive,
  negative
}: StatCardProps) {
  return (
    <div className='bg-[#081f1f] p-4 rounded-xl transition hover:scale-[1.03] hover:bg-[#0c2a2a]'>
      <p className='text-xs text-gray-500'>{label}</p>
      <p
        className={`text-lg font-semibold mt-1 ${
          positive ? 'text-green-400' : negative ? 'text-red-400' : 'text-white'
        }`}
      >
        {value}
      </p>
    </div>
  )
}
