interface Props {
  label: string
  value?: string
  // completed?: string
  // active?: boolean
}

export default function TierStep ({ label, value }: Props) {
  return (
    <div className={`flex flex-col items-center text-center w-full `}>
      <div
        className={`w-[56px] h-[56px] rounded-full border-2 flex items-center justify-center text-xs bg-tier  ${
          label === 'Elite Alpha'
            ? 'border-[#FFB900] text-[#FFB900] text-[12px] '
            : 'border-tier_border'
        } font-[700] leading-[18px] uppercase ${
          label === 'Institutional Alpha'
            ? 'shadow-[0px_0px_12px_8px_rgba(194,122,255,0.2)]'
            : ''
        }`}
      >
        <span
          style={{
            backgroundImage: `url(${
              label === 'Elite Alpha'
                ? '/images/yellow_award.svg'
                : label === 'Institutional Alpha'
                ? '/images/green_award.svg'
                : '/images/white_check.svg'
            })`
          }}
          className='bg-center bg-cover h-[24px] w-[24px] '
        ></span>
      </div>

      <p
        className={`text-[9px] md:text-[12px] font-[700] leading-[18px]  mt-2 uppercase ${
          label === 'Elite Alpha' ? ' text-[#FFB900] ' : 'text-teal-200/60'
        }`}
      >
        {label}
      </p>

      {value && (
        <p
          className={`${
            label === 'Elite Alpha' ? ' text-[#FFB900] ' : 'text-teal-200/60'
          } text-[8px] md:text-[11px] font-[900] `}
        >
          {value}
        </p>
      )}
    </div>
  )
}
