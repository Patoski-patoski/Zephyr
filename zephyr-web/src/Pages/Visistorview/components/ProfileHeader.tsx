import { FaCopy, FaUserPlus, FaShareAlt } from 'react-icons/fa'
import type { ReactNode } from 'react'

type Profile = {
  name: string
  handle: string
  joined: string
  lastActive: string
}

type ProfileHeaderProps = {
  profile: Profile
}
type ActionBtnProps = {
  icon: ReactNode
  label: string
  primary?: boolean
}

export default function ProfileHeader ({ profile }: ProfileHeaderProps) {
  return (
    <div className='bg-gradient-to-r from-[#0b2c2c] to-[#062020] rounded-2xl p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition hover:scale-[1.01]'>
      <div className='flex items-center gap-4'>
        <div className='w-12 h-12 rounded-lg bg-teal-500 flex items-center justify-center font-bold'>
          AK
        </div>

        <div>
          <h2 className='text-lg font-semibold'>{profile.name}</h2>
          <p className='text-sm text-gray-400'>{profile.handle}</p>
          <p className='text-xs text-gray-500 mt-1'>
            Joined {profile.joined} • Last active {profile.lastActive}
          </p>
        </div>
      </div>

      <div className='flex gap-2'>
        <ActionBtn icon={<FaCopy />} label='Copy Trader' primary />
        <ActionBtn icon={<FaUserPlus />} label='Follow' />
        <ActionBtn icon={<FaShareAlt />} label='Share' />
      </div>
    </div>
  )
}

function ActionBtn ({ icon, label, primary }: ActionBtnProps) {
  return (
    <button
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition active:scale-95 ${
        primary
          ? 'bg-teal-600 hover:bg-teal-500'
          : 'bg-[#0f2f2f] hover:bg-[#154545]'
      }`}
    >
      {icon} {label}
    </button>
  )
}
