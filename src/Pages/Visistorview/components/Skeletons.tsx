// ================= Skeletons.tsx =================
export function ProfileSkeleton () {
  return (
    <div className='min-h-screen bg-[#061414] p-6 animate-pulse'>
      <div className='max-w-7xl mx-auto space-y-6'>
        <div className='h-24 bg-[#0b2c2c] rounded-2xl' />

        <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
          {[...Array(4)].map((_, i) => (
            <div key={i} className='h-20 bg-[#081f1f] rounded-xl' />
          ))}
        </div>

        <div className='h-64 bg-[#081f1f] rounded-2xl' />

        <div className='grid md:grid-cols-2 gap-4'>
          <div className='h-32 bg-[#081f1f] rounded-2xl' />
          <div className='h-32 bg-[#081f1f] rounded-2xl' />
        </div>
      </div>
    </div>
  )
}
