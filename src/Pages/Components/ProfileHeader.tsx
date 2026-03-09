import Card from './Card'

export default function ProfileHeader () {
  return (
    <Card className='flex justify-between flex-col-reverse md:flex-row gap-6 md:gap-0 '>
      <div className='flex flex-col lg:flex-row  gap-4  w-full md:w-auto'>
        <div className='flex flex-col gap-10 lg:gap-14  items-center md:items-start '>
          <div className='w-[96px] h-[96px] rounded-lg flex items-center justify-center  font-[900] text-[30px] leading-[36px] text-white bg-gradient-to-b from-[#009883] to-[#00A991]'>
            AK
          </div>

          <div className='hidden md:block w-full md:w-auto '>
            <div className='flex justify-end'>
              <div className='h-[32px] w-[32px] bg-[#22C55E] flex justify-center items-center p-2 rounded-full'>
                <span
                  style={{ backgroundImage: `url("/images/Shield_pro.svg")` }}
                  className='bg-center bg-cover h-[16px] w-[16px] inline-block cursor-pointer'
                ></span>
              </div>
            </div>
          </div>
        </div>

        <div className='flex flex-col gap-4 w-full md:w-auto'>
          <div className='flex items-center gap-3'>
            <div>
              <h2 className=' text-[24px] font-[900] leading-[32px]'>
                Alpha King
              </h2>
            </div>

            <div className='inline-flex items-center gap-1 rounded-xl py-2 px-5 border border-medal_border bg-medal'>
              <span
                style={{ backgroundImage: `url("/images/medal.svg")` }}
                className='bg-center bg-cover h-[12px] w-[12px] inline-block cursor-pointer'
              ></span>

              <p className='text-[#FFB900] text-[12px] font-[900] uppercase leading-[16px]'>
                Elite
              </p>
            </div>
          </div>
          <div className='flex items-center gap-2 text-[#7c9b97]'>
            <p>@alpha_king</p>
            <span
              style={{ backgroundImage: `url("/images/wal.svg")` }}
              className='bg-center bg-cover h-[12px] w-[12px] inline-block cursor-pointer'
            ></span>
            <p className='text-[14px] font-[400] leading-[20px]'>
              8Kx7a...9Fm2e
            </p>
            <span
              style={{ backgroundImage: `url("/images/cop.svg")` }}
              className='bg-center bg-cover h-[12px] w-[12px] inline-block cursor-pointer'
            ></span>
          </div>
          <p className='text-sm text-teal-200/60 max-w-md'>
            Algorithmic trader specializing in high-conviction momentum
            strategies.
          </p>
          <div className='flex items-center gap-4'>
            <div className='prion  border-r-[1px] border-r-[#33564a] pr-4'>
              <p className='text-[#50706c] text-[12px] font-[700] leading-[16px] tracking-[1.2px] uppercase'>
                Joined
              </p>
              <p className='text-white text-[14px] font-[700] leading-[20px]'>
                Jan 2023
              </p>
            </div>
            <div className='prion border-r-[1px] border-r-[#33564a] pr-4'>
              <p className='text-[#50706c] text-[12px] font-[700] leading-[16px] tracking-[1.2px] uppercase'>
                Last Active
              </p>
              <p className='text-[#22C55E] text-[14px] font-[700] leading-[20px]'>
                2 hours ago
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className='flex flex-col gap-2'>
        <button className='btns px-4 py-2 rounded-lg bg-teal-500 text-black text-sm font-semibold flex items-center gap-2'>
          <span
            style={{ backgroundImage: `url("/images/edit3.svg")` }}
            className='bg-center bg-cover h-[16px] w-[16px] inline-block cursor-pointer '
          ></span>
          <span>EDIT PROFILE</span>
        </button>

        <button className='btns px-4 py-2 rounded-lg bg-profile_btn border border-[#23483b] text-sm flex items-center gap-2'>
          <span
            style={{ backgroundImage: `url("/images/zap.svg")` }}
            className='bg-center bg-cover h-[16px] w-[16px] inline-block cursor-pointer '
          ></span>
          <span>SWITCH TO COPIER</span>
        </button>

        <button className='btns px-4 py-2 rounded-lg bg-profile_btn border border-[#23483b] text-sm flex items-center gap-2'>
          <span
            style={{ backgroundImage: `url("/images/activity.svg")` }}
            className='bg-center bg-cover h-[16px] w-[16px] inline-block cursor-pointer '
          ></span>
          <span>VIEW PORTFOLIO</span>
        </button>
        <button className=' btns px-4 py-2 rounded-lg border border-medal_border bg-medal  text-sm  flex items-center gap-2'>
          <span
            style={{ backgroundImage: `url("/images/yellow_arrow.svg")` }}
            className='bg-center bg-cover h-[16px] w-[16px] inline-block cursor-pointer '
          ></span>
          <p
            className='font-[900] text-[14px] leading-[20px] tracking-[1.4px] text-[#FE9A00]
'
          >
            Claim Fees
          </p>
        </button>
      </div>
    </Card>
  )
}
