// ================= StatsGrid.tsx =================

import StatCard from "./StatCard";


export default function StatsGrid () {
  return (
    <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
      <StatCard label='All-time PnL' value='+142.8%' positive />
      <StatCard label='30d PnL' value='+8.3%' positive />
      <StatCard label='Max Drawdown' value='-12.4%' negative />
      <StatCard label='Win Rate' value='68.5%' />
    </div>
  )
}
