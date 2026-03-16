import type { FC } from 'react'
import { FiBell, FiX, FiSettings } from 'react-icons/fi'
import { FaChartLine } from 'react-icons/fa'
import { BsCopy } from 'react-icons/bs'
import { AiOutlineWarning } from 'react-icons/ai'
import { RiLineChartLine } from 'react-icons/ri'
import { TbRefresh } from 'react-icons/tb'
import { HiOutlineWallet } from 'react-icons/hi2'

interface Props {
  isOpen: boolean
  onClose: () => void
}

const notifications = [
  {
    icon: <FaChartLine />,
    title: 'Position Closed - Profit Taken',
    desc: 'Your $BONK long position closed at +12.5% profit. Vault balance updated.',
    time: '2m ago'
  },
  {
    icon: <BsCopy />,
    title: 'AlphaSeeker Opened New Position',
    desc: 'Copied trader opened SOL/USDC long with 3x leverage. Position size: $420.00',
    time: '14m ago'
  },
  {
    icon: <AiOutlineWarning />,
    title: 'Stop Loss Triggered',
    desc: 'Your $JUP position hit stop loss at -5%. Loss limited to configured maximum.',
    time: '1h ago'
  },
  {
    icon: <RiLineChartLine />,
    title: 'Weekly Performance Report',
    desc: 'Your vaults generated +$142.50 this week. Total ROI: +8.2%. View detailed report.',
    time: '3h ago',
    link: 'View Report'
  },
  {
    icon: <TbRefresh />,
    title: 'SolWhale Strategy Update',
    desc: 'Trader updated risk parameters. Your vault automatically adjusted to new settings.',
    time: '5h ago'
  },
  {
    icon: <HiOutlineWallet />,
    title: 'Vault Deposit Confirmed',
    desc: '10 SOL deposited to AlphaSeeker vault. Transaction fee: ~0.001 SOL.',
    time: '7h ago'
  }
]

const NotificationPanel: FC<Props> = ({ isOpen, onClose }) => {
  return (
    <>
      {/* BACKDROP */}
      <div
        className={`fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity z-40 ${
          isOpen ? 'opacity-100 visible' : 'opacity-0 invisible'
        }`}
        onClick={onClose}
      />

      {/* PANEL */}
      <div
        className={`fixed right-0 top-0 h-full w-full sm:w-[420px] md:w-[420px] 
  bg-[#061F1C] border-l border-[#0D3B37] z-[100] transform transition-transform duration-300
  flex flex-col
  ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* HEADER */}
        <div className='flex items-center justify-between px-6 py-5 border-b border-[#0D3B37]'>
          <div className='flex items-center gap-3'>
            <FiBell className='text-[#1ED2AF] text-lg' />

            <div>
              <h2 className='text-white text-[15px] font-semibold tracking-wide'>
                NOTIFICATIONS
              </h2>

              <p className='text-[12px] text-[#6B8F88]'>3 unread</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className='text-[#7FAAA2] hover:text-white transition'
          >
            <FiX size={18} />
          </button>
        </div>

        {/* FILTER TABS */}
        <div className='px-6 pt-4'>
          <div className='flex gap-2'>
            <button className='bg-[#11C5A3] text-black text-[11px] font-semibold px-4 py-1.5 rounded-md'>
              ALL
            </button>

            <button className='bg-[#0B2A27] text-[#8AA6A0] text-[11px] px-4 py-1.5 rounded-md flex items-center gap-1'>
              UNREAD
              <span className='bg-[#F24E4E] text-white text-[9px] px-1.5 rounded'>
                3
              </span>
            </button>

            <button className='bg-[#0B2A27] text-[#8AA6A0] text-[11px] px-4 py-1.5 rounded-md'>
              READ
            </button>
          </div>

          <button className='text-[#11C5A3] text-[11px] mt-3'>
            Mark all as read
          </button>
        </div>

        {/* LIST */}
        <div className='flex-1 overflow-y-auto mt-4 side'>
          {notifications.map((n, i) => (
            <div
              key={i}
              className='flex gap-4 px-6 py-5 border-t border-[#0D3B37] hover:bg-[#0A2B27] transition'
            >
              {/* ICON */}
              <div className='flex items-center justify-center w-[36px] h-[36px] rounded-full bg-[#0B2A27] text-[#1ED2AF] text-[16px]'>
                {n.icon}
              </div>

              {/* CONTENT */}
              <div className='flex-1'>
                <p className='text-white text-[13px] font-semibold'>
                  {n.title}
                </p>

                <p className='text-[#7FAAA2] text-[12px] mt-1 leading-relaxed'>
                  {n.desc}
                </p>

                <div className='flex items-center justify-between mt-2'>
                  <span className='text-[11px] text-[#557A74]'>{n.time}</span>

                  {n.link && (
                    <button className='text-[#11C5A3] text-[11px]'>
                      {n.link}
                    </button>
                  )}
                </div>
              </div>

              {/* UNREAD DOT */}
              {i < 3 && (
                <span className='w-[6px] h-[6px] rounded-full bg-[#11C5A3] mt-2'></span>
              )}
            </div>
          ))}
        </div>

        {/* FOOTER */}
     <div className="p-4 border-t border-[#0D3B37] bg-[#061F1C]">
          <button className='w-full flex items-center justify-center gap-2 bg-[#0B2A27] hover:bg-[#103D38] transition text-[#9BC3BC] text-[13px] py-3 rounded-lg border border-[#123F3A]'>
            <FiSettings />
            Notification Settings
          </button>
        </div>
      </div>
    </>
  )
}

export default NotificationPanel
