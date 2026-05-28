import { useState, useEffect } from 'react'
import emailjs from '@emailjs/browser'
import { BiChevronDown } from 'react-icons/bi'
import { LuMessagesSquare } from 'react-icons/lu'
import { MdClose, MdMessage } from 'react-icons/md'
import { Link } from 'react-router-dom'

// Safely pulling environment variables using Vite's context system
const EMAILJS_SERVICE_ID = import.meta.env.VITE_EMAILJS_SERVICE_ID
const EMAILJS_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID
const EMAILJS_PUBLIC_KEY = import.meta.env.VITE_EMAILJS_PUBLIC_KEY

// Debugging: Log if any required env vars are missing
if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY) {
  console.warn(
    'EmailJS environment variables are missing. Email functionality will not work.',
    {
      SERVICE_ID: !!EMAILJS_SERVICE_ID,
      TEMPLATE_ID: !!EMAILJS_TEMPLATE_ID,
      PUBLIC_KEY: !!EMAILJS_PUBLIC_KEY
    }
  )
}

type FAQ = {
  question: string
  answer: string
}

const faqData: FAQ[] = [
  {
    question: 'How does copy trading work on Zephyr?',
    answer:
      "Copy trading allows you to automatically replicate the trades of experienced traders. When you create a vault and allocate funds, our smart contract mirrors the trader's positions in real-time while respecting your configured risk parameters."
  },
  {
    question: 'Are my funds safe? Who has custody?',
    answer:
      "Zephyr is completely non-custodial. Your funds remain in your wallet at all times, secured by audited smart contracts. Neither the platform nor the trader you're copying can withdraw your funds - only you control your assets."
  },
  {
    question: 'What fees do I pay when copy trading?',
    answer:
      'You pay a performance fee only on profitable trades, enforced by high-water mark rules. This means fees are only charged when your vault reaches new profit highs. There are no monthly subscription fees or platform fees - you only pay when you profit.'
  },
  {
    question: 'Can I stop copying a trader at any time?',
    answer:
      'Yes, you have full control. You can pause copying, close all positions, or withdraw your funds at any time. There are no lock-up periods or minimum commitment requirements.'
  },
  {
    question: "What's the difference between max drawdown and stop loss?",
    answer:
      "Max Vault Drawdown is a safety limit that stops all trading if your total vault equity drops by the specified amount of SOL. Stop Loss Override applies to individual positions and overrides the trader's stop loss with your own conservative fixed SOL limit."
  },
  {
    question: 'How do I choose the right trader to copy?',
    answer:
      "Review each trader's 30-day PNL, win rate, maximum drawdown, and trading strategy. Look for consistent performance rather than just high returns. Diversifying across multiple traders with different strategies can help manage risk."
  },
  {
    question: 'What happens if a trader makes a bad trade?',
    answer:
      "Your risk parameters protect you. If a trade hits your configured stop loss or if total losses approach your max drawdown limit, positions will be automatically closed. You're never exposed to more risk than you've explicitly configured."
  },
  {
    question: 'Can I adjust my risk settings after creating a vault?',
    answer:
      'Yes, you can modify your risk parameters including max drawdown, trade size limits, and slippage tolerance at any time. Changes take effect immediately for new trades, while existing positions continue with their original parameters.'
  }
]

const feedbackSubjects = [
  'Bug Report',
  'Feature Request',
  'General Feedback',
  'Trading Issue'
]

export default function Support () {
  const [open, setOpen] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [emailModal, setEmailModal] = useState(false)
  const [emailForm, setEmailForm] = useState({
    from_name: '',
    reply_to: '',
    subject: '',
    message: ''
  })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Initialize EmailJS on mount
  useEffect(() => {
    if (EMAILJS_PUBLIC_KEY) {
      emailjs.init(EMAILJS_PUBLIC_KEY)
    }
  }, [])

  // Filter FAQs based on search query
  const filteredFaqs = faqData.filter(
    faq =>
      faq.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      faq.answer.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const handleSendEmail = async () => {
    setError(null)
    if (
      !emailForm.from_name ||
      !emailForm.reply_to ||
      !emailForm.subject ||
      !emailForm.message
    )
      return

    if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY) {
      setError(
        'Email service is not configured. Please use Telegram for support.'
      )
      return
    }

    if (!navigator.onLine) {
      setError('No internet connection detected.')
      return
    }

    setSending(true)
    try {
      // Passing public key directly to send() as a fallback for init()
      // This can sometimes bypass issues where the global state is lost or blocked
      const result = await emailjs.send(
        EMAILJS_SERVICE_ID,
        EMAILJS_TEMPLATE_ID,
        {
          from_name: emailForm.from_name,
          reply_to: emailForm.reply_to,
          subject: emailForm.subject,
          message: emailForm.message
        },
        EMAILJS_PUBLIC_KEY
      )

      if (result.status === 200) {
        setSent(true)
        setTimeout(() => {
          setEmailModal(false)
          setSent(false)
          setEmailForm({
            from_name: '',
            reply_to: '',
            subject: '',
            message: ''
          })
        }, 2000)
      } else {
        throw new Error(`EmailJS returned status ${result.status}`)
      }
    } catch (err) {
      console.error('EmailJS Error Detail:', err)

      // Detailed check for fetch failures
      const isFetchError = 
        err instanceof TypeError || 
        (err instanceof Error && (
          err.message.toLowerCase().includes('fetch') || 
          err.message.toLowerCase().includes('network') ||
          err.message.toLowerCase().includes('blocked')
        ))

      if (isFetchError) {
        setError(
          'Connection blocked. This is usually caused by an Ad-Blocker or Wallet extension (like Phantom) blocking the request. Please disable them and try again.'
        )
      } else {
        setError('Failed to send. Please check your connection and try again.')
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <div className='bg-supportBg min-h-screen text-supportText font-inter px-6 pt-12 mb-60 lg:mb-0'>
      <div className='max-w-5xl mx-auto'>
        {/* Header */}
        <h1 className='text-[30px] font-[900] leading-[72px] uppercase text-white mb-2'>
          SUPPORT CENTER
        </h1>

        <p className='text-[14px] md:text-[18px] text-[#89ada8] mb-6 font-[400]'>
          Access institutional-grade assistance, key trading resources, and
          account management guidance.
        </p>

        {/* Search */}
        <div className='mb-10 relative'>
          <input
            type='text'
            placeholder='Search articles, guides, and common issues...'
            value={searchQuery}
            onChange={e => {
              console.log('Search Query Changed:', e.target.value);
              setSearchQuery(e.target.value);
            }}
            className='w-full bg-supportCard border border-supportBorder rounded-lg pl-4 pr-32 py-3 text-sm outline-none focus:border-supportAccent text-white'
          />
          {searchQuery && (
            <div className='absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-3'>
              <div className='text-[10px] text-[#009883] font-mono'>
                {filteredFaqs.length > 0 ? `FOUND ${filteredFaqs.length}` : 'SEARCHING...'}
              </div>
              <button
                onClick={() => setSearchQuery('')}
                className='text-gray-400 hover:text-white bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center rounded-full p-1'
              >
                <MdClose size={16} />
              </button>
            </div>
          )}
        </div>

        {/* FAQ */}
        <div className='mb-12'>
          <div className='flex justify-between items-center mb-4'>
            <h2 className='text-sm tracking-wider text-gray-400 font-[900]'>
              FREQUENTLY ASKED QUESTIONS
            </h2>
            <span className='text-xs text-gray-500'>
              {filteredFaqs.length} QUESTIONS
            </span>
          </div>

          <div className='space-y-3'>
            {filteredFaqs.length > 0 ? (
              filteredFaqs.map((faq) => {
                // Find the original index in faqData for the 'open' state to work correctly
                const originalIndex = faqData.findIndex(f => f.question === faq.question)
                const isOpen = open === originalIndex

                return (
                  <div
                    key={originalIndex}
                    className='bg-supportCard border border-supportBorder rounded-lg overflow-hidden'
                  >
                    <button
                      onClick={() => setOpen(isOpen ? null : originalIndex)}
                      className='w-full flex justify-between items-center px-4 py-4 text-left hover:bg-[#0f1e1e] transition'
                    >
                      <span className='text-sm text-[16px] font-[600] leading-[24px] text-white'>
                        {faq.question}
                      </span>

                      <BiChevronDown
                        size={18}
                        className={`transition ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {isOpen && (
                      <div className='px-4 pb-4 text-sm text-[#89ada8] font-[400] flex flex-col gap-4 mt-4'>
                        <p className='h-[1px] bg-[#23483b] w-full'></p>
                        <p>{faq.answer}</p>
                      </div>
                    )}
                  </div>
                )
              })
            ) : (
              <div className='text-center py-10 bg-supportCard border border-supportBorder border-dashed rounded-lg'>
                <p className='text-gray-500'>
                  No results found for "{searchQuery}"
                </p>
                <button
                  onClick={() => setSearchQuery('')}
                  className='text-[#009883] text-sm mt-2 hover:underline'
                >
                  Clear search
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Contact + Community */}
        <div className='grid md:grid-cols-2 gap-10 md:gap-8 mb-12'>
          {/* Contact Support */}
          <div>
            <h3 className='text-white font-[900] text-[24px] lg:text-[30px]  mb-2'>
              CONTACT SUPPORT
            </h3>

            <div className='space-y-3'>
              <div className='bg-supportCard border border-supportBorder rounded-lg p-4 flex justify-between items-center flex-col md:flex-row gap-4 md:gap-0'>
                <div className='flex items-center gap-3  w-full md:w-auto'>
                  <span>
                    <MdMessage className='w-[28px] h-[42px] text-[#009883]' />
                  </span>
                  <div>
                    <p className='text-[16px] font-[600] text-white'>
                      Live Multi-Brand Chat
                    </p>
                    <p className='text-xs text-gray-400 text-[12px] leading-[18px] font-[400] '>
                      AVERAGE WAIT: 2 MIN
                    </p>
                  </div>
                </div>

                <Link
                  to={'https://t.me/ZephyrAssist'}
                  target='_blank'
                  className='text-white text-[14px] font-[600] text-xs px-4 py-2 rounded-md leading-[21px] bg-[#009883] w-full md:w-auto text-center hover:bg-[#425b5b] transition ease-in-out duration-500'
                >
                  START CHAT
                </Link>
              </div>

              <div className='bg-supportCard border border-supportBorder rounded-lg p-4 flex justify-between items-center flex-col md:flex-row gap-4 md:gap-0'>
                <div className='w-full md:w-auto'>
                  <p className='text-sm text-white'>
                    Email Share Your Feedback
                  </p>
                  <p className='text-xs text-gray-400'>24 hour response</p>
                </div>

                <button
                  onClick={() => setEmailModal(true)}
                  className='border border-[#009883] text-[#009883] text-[14px] font-[600] px-4 py-2 rounded-md hover:bg-[#0f1e1e] w-full md:w-auto'
                >
                  SEND FEEDBACK
                </button>
              </div>
            </div>
          </div>

          {/* Community */}
          <div>
            <h3 className='text-white font-[900] text-[24px] lg:text-[30px]  mb-2'>
              COMMUNITY
            </h3>

            <div className='bg-supportCard border border-supportBorder rounded-lg p-6'>
              <div className='flex items-center gap-3'>
                <span>
                  <LuMessagesSquare className='w-[28px] h-[42px] text-[#5865F2]' />
                </span>

                <div>
                  <p className='text-sm text-white mb-2'>
                    Join the Telegram Community
                  </p>

                  <p className='text-xs text-gray-400 mb-5'>
                    Connect with traders, get platform updates, and share
                    strategies
                  </p>
                </div>
              </div>

              <Link
                to={'https://t.me/zephyrlabscommunity'}
                target='_blank'
                className='w-full flex justify-center items-center text-white bg-[#5865F2] hover:bg-indigo-600 transition text-sm py-3 rounded-md font-medium'
              >
                JOIN TELEGRAM
              </Link>
            </div>
          </div>
        </div>

        {/* Security Notice */}
        <div className='mt-10 bg-yellow-900/20 border border-[#EAB308] rounded-lg p-4 text-[14px] flex justify-center item-center gap-2'>
          <p className='text-[24px] flex items-center justify-center'>⚠️</p>
          <div className='flex flex-col gap-2'>
            <p className='text-[#EAB308] font-[700] text-[16px] leading-[24px]'>
              Security Protocol Reminder
            </p>
            <p>
              Security Reminder: Never share private keys, passwords, or
              recovery phrases with anyone. Official Telegram administrators
              will never ask for this information.
            </p>
          </div>
        </div>
      </div>

      {/* Email Modal */}
      {emailModal && (
        <div className='fixed inset-0 bg-black/60 flex items-center justify-center z-[100] px-4'>
          <div className='bg-[#0a1a1a] border border-[#23483b] rounded-xl w-full max-w-md p-6'>
            <div className='flex justify-between items-center mb-5'>
              <h2 className='text-white font-[700] text-[18px]'>
                SHARE YOUR FEEDBACK
              </h2>
              <button
                onClick={() => {
                  setEmailModal(false)
                  setSent(false)
                  setError(null)
                  setEmailForm({
                    from_name: '',
                    reply_to: '',
                    subject: '',
                    message: ''
                  })
                }}
                className='text-gray-400 hover:text-white text-xl leading-none'
              >
                ✕
              </button>
            </div>

            {sent ? (
              <p className='text-[#009883] text-center py-8 font-[600]'>
                ✓ Message sent! We'll get back to you within 24 hours.
              </p>
            ) : (
              <div className='flex flex-col gap-4'>
                {error && (
                  <div className='bg-red-500/10 border border-red-500/20 text-red-400 text-xs py-2 px-3 rounded-lg flex items-center gap-2'>
                    <span>⚠️</span>
                    {error}
                  </div>
                )}
                <input
                  type='text'
                  placeholder='Your name'
                  value={emailForm.from_name}
                  onChange={e =>
                    setEmailForm(p => ({ ...p, from_name: e.target.value }))
                  }
                  className='bg-[#102221] border border-[#23483b] rounded-lg px-4 py-3 text-sm text-white outline-none focus:border-[#009883] placeholder-gray-500'
                />
                <input
                  type='email'
                  placeholder='Your email'
                  value={emailForm.reply_to}
                  onChange={e =>
                    setEmailForm(p => ({ ...p, reply_to: e.target.value }))
                  }
                  className='bg-[#102221] border border-[#23483b] rounded-lg px-4 py-3 text-sm text-white outline-none focus:border-[#009883] placeholder-gray-500'
                />
                <select
                  value={emailForm.subject}
                  onChange={e =>
                    setEmailForm(p => ({ ...p, subject: e.target.value }))
                  }
                  className='bg-[#102221] border border-[#23483b] rounded-lg px-4 py-3 text-sm text-white outline-none focus:border-[#009883] appearance-none cursor-pointer'
                  style={{
                    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3E%3Cpath stroke='%23009883' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3E%3C/svg%3E")`,
                    backgroundPosition: 'right 0.75rem center',
                    backgroundRepeat: 'no-repeat',
                    backgroundSize: '1.5em 1.5em',
                    paddingRight: '2.5rem'
                  }}
                >
                  <option value='' disabled className='text-gray-500'>
                    Select feedback subject
                  </option>
                  {feedbackSubjects.map(subject => (
                    <option
                      key={subject}
                      value={subject}
                      className='bg-[#102221] text-white'
                    >
                      {subject}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={4}
                  placeholder='Describe your issue...'
                  value={emailForm.message}
                  onChange={e =>
                    setEmailForm(p => ({ ...p, message: e.target.value }))
                  }
                  className='bg-[#102221] border border-[#23483b] rounded-lg px-4 py-3 text-sm text-white outline-none focus:border-[#009883] placeholder-gray-500 resize-none'
                />
                <button
                  onClick={handleSendEmail}
                  disabled={
                    sending ||
                    !emailForm.from_name ||
                    !emailForm.reply_to ||
                    !emailForm.subject ||
                    !emailForm.message
                  }
                  className='bg-[#009883] hover:bg-[#007a6a] disabled:opacity-40 disabled:cursor-not-allowed text-white font-[600] text-[14px] py-3 rounded-lg transition ease-in-out duration-300'
                >
                  {sending ? 'SENDING...' : 'SEND FEEDBACK'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
