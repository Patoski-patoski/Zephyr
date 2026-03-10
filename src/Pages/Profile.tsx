import BottomStats from './Components/BottomStats'
import PerformanceChart from './Components/PerformanceChart'
import ProfileHeader from './Components/ProfileHeader'
import RiskCard from './Components/RiskCard'
import StatCard from './Components/StatCard'
import TierProgression from './Components/TierProgression/TierProgression'

export default function Profile () {
  const tire_stats = [
    {
      time: 'All-Time PnL',
      value: 142.8,
      duration: 'Since Jan 2023'
    },
    {
      time: '30D PnL',
      value: 8.3,
      duration: 'Last 30 days'
    },
    {
      time: 'Max Drawdown',
      value: -12.4,
      duration: 'Peak to trough'
    },
    {
      time: 'Win Rate',
      value: 68.5,
      duration: '412 total trades'
    }
  ]

  const indicator = {
    alert: '/images/alert_triangle.svg',
    progress: '/images/activity.svg',
    win: '/images/bar_chart3.svg'
  }

  return (
    <div className='min-h-screen bg-[#020c0c] text-white p-3 md:p-6 '>
      <div className='max-w-6xl mx-auto space-y-6'>
        <ProfileHeader />
        {/* STATS */}
        <div className='grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4'>
          {tire_stats.map((item, i) => (
            <div key={i}>
              <StatCard
                value={item.value}
                label={`${item.time}`}
                color={`${item.value < 0 ? 'text-[red]' : 'text-emerald-400'}`}
                duration={item.duration}
                indicator={indicator}
              />
            </div>
          ))}
        </div>
        {/* Tier Progression */}
        <TierProgression />
        {/* CHART */}
        <PerformanceChart />
        {/* RISK */}
        <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
          <RiskCard
            title='Risk Score'
            value='78 / 100'
            subtitle='Moderate risk profile'
          />

          <RiskCard
            title='Consistency'
            value='Stable'
            subtitle='Performance stability'
            color='text-emerald-400'
          />
        </div>

        {/* Drawdown + Trade Distribution */}
        <BottomStats />
      </div>
    </div>
  )
}
