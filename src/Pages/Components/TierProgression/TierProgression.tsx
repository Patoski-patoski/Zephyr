import BenefitCard from './components/BenefitCard'
import RemainingCard from './components/RemainingCard'
import RequirementBar from './components/RequirementBar'
import TierStep from './components/TierStep'

export default function TierProgression () {
  // FIXME: use tis for mapping
  const progression = [
    {
      label: 'Community',
      value: '80 / 20',
      completed: false,
      active: true
    },
    {
      label: 'Rising',
      value: '85 / 15',
      completed: false,
      active: true
    },
    {
      label: 'Verified Alpha',
      value: '90 / 10',
      completed: true,
      active: false
    },
    {
      label: 'Elite Alpha',
      value: '92.5 / 7.5',
      completed: true,
      active: false
    },
    {
      label: 'Institutional Alpha',
      value: '95 / 5',
      completed: false,
      active: true
    }
  ]

  return (
    <div className='bg-gradient-to-br from-[#071b1b] to-[#041010] border border-teal-900/30 rounded-2xl p-6 space-y-6'>
      {/* HEADER */}

      <div className='flex flex-col md:flex-row justify-between items-start gap-4 md:gap-0'>
        <div>
          <h3 className='text-sm font-semibold text-teal-100 tracking-wide'>
            TIER PROGRESSION
          </h3>

          <p className='text-xs text-teal-200/50 mt-1'>
            Track your progress toward the next trader tier.
          </p>
        </div>

        <div className='bg-next text-[#C27AFF] text-xs px-3 py-1 rounded-lg border border-next2 flex items-center '>
          <span
            className='h-[16px] w-[16px]'
            style={{ backgroundImage: `url("/images/blue_award.svg")` }}
          ></span>
          <div className='text-center'>
            <span className='text-[12px] font-[900] text-[#C27AFF] leading-[16px]'>
              NEXT TIER
            </span>
            <p className='text-[12px] font-[400] text-[#C27AFF] leading-[16px]'>
              Institutional Alpha (95 / 5)
            </p>
          </div>
        </div>
      </div>

      {/* CURRENT TIER CARD */}

      <div className='border border-yellow-500/30 bg-yellow-500/5 rounded-xl p-4 flex items-center gap-4'>
        <div className='md:w-10 md:h-10 w-5 h-5 rounded-full bg-yellow-500 flex items-center justify-center text-black font-bold'>
          ★
        </div>

        <div>
          <p className='text-xs text-teal-200/60'>CURRENT TIER</p>

          <h4 className='font-semibold text-[1rem] md:text-lg text-yellow-400'>
            Elite Alpha
          </h4>

          <p className='text-xs text-teal-200/50'>
            Revenue Split:{' '}
            <span className='text-yellow-400 font-medium'>92.5% Trader</span> /
            <span className='text-teal-300'> 7.5% Protocol</span>
          </p>
        </div>
      </div>

      {/* STEP PROGRESSION */}

      <div className='grid grid-cols-3 md:grid-cols-5 gap-6 md:gap-4'>
        {progression.map((item, i) => (
          <div key={i}>
            <TierStep label={`${item.label}`} value={`${item.value}`} />
          </div>
        ))}

        {/* <TierStep label='Rising' value='85/75' completed />
        <TierStep label='Verified Alpha' value='90/90' completed />
        <TierStep label='Elite Alpha' value='85/75' active />
        <TierStep label='Institutional Alpha' value='' /> */}
      </div>

      {/* REQUIREMENTS */}

      <div className='space-y-3'>
        <h4 className='text-[12px] md:text-[18px] text-white font-[900] uppercase '>
          REQUIREMENTS FOR INSTITUTIONAL ALPHA
        </h4>

        <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
          <RequirementBar
            title='Trade Count'
            progress={85}
            value='412 / 500'
            info={'88 trades remaining'}
          />

          <RequirementBar
            title='Assets Under Management'
            progress={70}
            value='$1.3M / $2M'
            info={'$800k to go'}
          />

          <RequirementBar
            title='Risk Consistency Score'
            progress={78}
            value='78 / 80'
            info={'2 points needed'}
          />

          <RequirementBar
            title='Maximum Drawdown'
            progress={82}
            value='12.4% / 15%'
            info={'2.6% buffer'}
          />

          <RequirementBar
            title='Track Record Duration'
            progress={70}
            value='4 months / 6 months'
            info={'2 months required'}
          />

          <RequirementBar
            title='Copier Count'
            progress={75}
            value='152 / 200'
            info={'48 more copiers'}
          />
        </div>
      </div>

      {/* BOTTOM GRID */}

      <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
        <RemainingCard />

        <BenefitCard />
      </div>
    </div>
  )
}
