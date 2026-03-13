export default function AccountSettings () {
  return (
    <div className='max-w-3xl'>
      <h1 className='text-xl font-semibold mb-2'>PROFILE & IDENTITY</h1>

      <p className='text-sm text-textMuted mb-6'>
        Manage your public profile and identity
      </p>

      <div className='bg-card border border-borderSubtle rounded-xl p-6 space-y-6'>
        <input
          className='w-full bg-panel border border-borderSubtle rounded-lg px-3 py-2'
          placeholder='Display Name'
        />

        <input
          className='w-full bg-panel border border-borderSubtle rounded-lg px-3 py-2'
          placeholder='Username'
        />

        <textarea
          className='w-full bg-panel border border-borderSubtle rounded-lg px-3 py-2'
          placeholder='Bio'
        />
      </div>
    </div>
  )
}
