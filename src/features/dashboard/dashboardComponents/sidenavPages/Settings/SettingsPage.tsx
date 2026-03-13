import { useState } from 'react'
import { HiBars3 } from 'react-icons/hi2'

import Sidebar from './Sidebar'
import { useSettingsStore } from './stores/settingsStore'
import AccountSettings from './Account'



export default function SettingsPage () {
  const activeTab = useSettingsStore(state => state.activeTab)

  const [open, setOpen] = useState(false)

  function renderContent () {
    switch (activeTab) {
      case 'Account':
        return <AccountSettings />

      case 'Wallets':
        return <div>Wallet Settings</div>

      case 'Trading':
        return <div>Trading Settings</div>

      case 'Privacy':
        return <div>Privacy Settings</div>

      case 'Notifications':
        return <div>Notification Settings</div>

      case 'Integrations':
        return <div>Integration Settings</div>

      default:
        return <AccountSettings />
    }
  }

  return (
    <div className='flex min-h-screen bg-bgMain text-textMain'>
      <Sidebar open={open} setOpen={setOpen} />

      <div className='flex-1'>
        {/* MOBILE HEADER */}
        <div className='lg:hidden flex items-center gap-3 p-4 border-b border-borderSubtle'>
          <button onClick={() => setOpen(true)}>
            <HiBars3 size={22} />
          </button>

          <h1 className='font-semibold'>Settings</h1>
        </div>

        <main className='p-6 lg:p-12'>{renderContent()}</main>
      </div>
    </div>
  )
}
