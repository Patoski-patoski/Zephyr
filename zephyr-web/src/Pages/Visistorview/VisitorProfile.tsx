// ================= VisitorProfile.tsx =================
import { useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'

import { ProfileSkeleton } from './components/Skeletons'
import ProfileHeader from './components/ProfileHeader'
import StatsGrid from './components/StatsGrid'
import PerformanceSection from './components/PerformanceSection'
import RiskSection from './components/RiskSection'

type Params = {
  userId?: string
}

export default function VisitorProfile () {
  const { userId } = useParams<Params>()
  const [loading, setLoading] = useState(true)

  // simulate API call using userId
  useEffect(() => {
    if (!userId) return

    const t = setTimeout(() => {
      console.log('Fetching user:', userId)
      setLoading(false)
    }, 1500)

    return () => clearTimeout(t)
  }, [userId])

  const profile = {
    name: 'Alpha King',
    handle: '@alphaking',
    joined: 'Jan 2025',
    lastActive: '2 hours ago'
  }

  if (loading) return <ProfileSkeleton />

  return (
    <div className='min-h-screen bg-[#061414] text-white p-4 md:p-6'>
      <div className='max-w-7xl mx-auto space-y-6'>
        <ProfileHeader profile={profile} />
        <StatsGrid />
        <PerformanceSection />
        <RiskSection />
      </div>
    </div>
  )
}
