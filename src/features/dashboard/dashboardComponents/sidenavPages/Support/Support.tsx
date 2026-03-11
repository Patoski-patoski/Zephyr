import { useState } from 'react'
import { BiChevronDown } from 'react-icons/bi'


type FAQ = {
  question: string
  answer: string
}

const faqData: FAQ[] = [
  {
    question: 'How do I create a trading account?',
    answer: 'You can create an account from the signup page.'
  },
  {
    question: 'Are my funds safe with this exchange?',
    answer: 'Yes, we use institutional grade security.'
  },
  {
    question: 'What fees do you apply for trading?',
    answer: 'Trading fees depend on the tier you are in.'
  },
  {
    question: 'Can I stop my margin trade at any time?',
    answer: 'Yes, positions can be closed anytime.'
  },
  {
    question: "What's the difference between maker and taker fees?",
    answer: 'Maker adds liquidity, taker removes liquidity.'
  },
  {
    question: 'How do I choose the right trader to copy?',
    answer: 'Check performance metrics and history.'
  },
  {
    question: 'What happens if a trader makes a bad trade?',
    answer: 'Risk management tools help mitigate losses.'
  },
  {
    question: 'Can I adjust my risk settings after creating a vault?',
    answer: 'Yes, settings can be edited anytime.'
  }
]

export default function Support () {
  const [open, setOpen] = useState<number | null>(null)

  return (
    <div className='bg-supportBg min-h-screen text-supportText font-inter px-6 py-12'>
      <div className='max-w-5xl mx-auto'>
        {/* Header */}
        <h1 className='text-3xl font-semibold text-white mb-2'>
          SUPPORT CENTER
        </h1>

        <p className='text-sm text-gray-400 mb-6'>
          Access institutional-grade assistance, key trading resources, and
          account management guidance.
        </p>

        {/* Search */}
        <div className='mb-10'>
          <input
            type='text'
            placeholder='Search articles, guides, and common issues...'
            className='w-full bg-supportCard border border-supportBorder rounded-lg px-4 py-3 text-sm outline-none focus:border-supportAccent'
          />
        </div>

        {/* FAQ */}
        <div className='mb-12'>
          <div className='flex justify-between items-center mb-4'>
            <h2 className='text-sm tracking-wider text-gray-400'>
              FREQUENTLY ASKED QUESTIONS
            </h2>
            <span className='text-xs text-gray-500'>8 QUESTIONS</span>
          </div>

          <div className='space-y-3'>
            {faqData.map((faq, index) => {
              const isOpen = open === index

              return (
                <div
                  key={index}
                  className='bg-supportCard border border-supportBorder rounded-lg overflow-hidden'
                >
                  <button
                    onClick={() => setOpen(isOpen ? null : index)}
                    className='w-full flex justify-between items-center px-4 py-4 text-left hover:bg-[#0f1e1e] transition'
                  >
                    <span className='text-sm'>{faq.question}</span>

                    <BiChevronDown
                      size={18}
                      className={`transition ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div className='px-4 pb-4 text-sm text-gray-400'>
                      {faq.answer}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Contact + Community */}
        <div className='grid md:grid-cols-2 gap-6 mb-12'>
          {/* Contact Support */}
          <div>
            <h3 className='text-sm text-gray-400 mb-4'>CONTACT SUPPORT</h3>

            <div className='space-y-3'>
              <div className='bg-supportCard border border-supportBorder rounded-lg p-4 flex justify-between items-center'>
                <div>
                  <p className='text-sm text-white'>Live Multi-Brand Chat</p>
                  <p className='text-xs text-gray-400'>Instant assistance</p>
                </div>

                <button className='bg-supportAccent text-black text-xs px-4 py-2 rounded-md font-medium'>
                  START CHAT
                </button>
              </div>

              <div className='bg-supportCard border border-supportBorder rounded-lg p-4 flex justify-between items-center'>
                <div>
                  <p className='text-sm text-white'>Email Support</p>
                  <p className='text-xs text-gray-400'>24 hour response</p>
                </div>

                <button className='border border-supportBorder text-xs px-4 py-2 rounded-md hover:bg-[#0f1e1e]'>
                  SEND EMAIL
                </button>
              </div>
            </div>
          </div>

          {/* Community */}
          <div>
            <h3 className='text-sm text-gray-400 mb-4'>COMMUNITY</h3>

            <div className='bg-supportCard border border-supportBorder rounded-lg p-6'>
              <p className='text-sm text-white mb-2'>
                Join the Community Discord
              </p>

              <p className='text-xs text-gray-400 mb-5'>
                Connect with traders, get platform updates, and share strategies
              </p>

              <button className='w-full bg-indigo-500 hover:bg-indigo-600 transition text-sm py-3 rounded-md font-medium'>
                JOIN DISCORD
              </button>
            </div>
          </div>
        </div>

        {/* Knowledge Base */}
        <div>
          <div className='flex justify-between mb-4'>
            <h3 className='text-sm text-gray-400'>KNOWLEDGE BASE</h3>

            <button className='text-xs text-supportAccent'>
              View all articles →
            </button>
          </div>

          <div className='grid md:grid-cols-3 gap-4'>
            {['Vault Security', 'Risk Management', 'Performance Metrics'].map(
              item => (
                <div
                  key={item}
                  className='bg-supportCard border border-supportBorder rounded-lg p-5 hover:bg-[#0f1e1e] cursor-pointer transition'
                >
                  <p className='text-white text-sm mb-1'>{item}</p>

                  <p className='text-xs text-gray-400'>
                    Learn more about {item.toLowerCase()}
                  </p>
                </div>
              )
            )}
          </div>
        </div>

        {/* Security Notice */}
        <div className='mt-10 bg-yellow-900/20 border border-yellow-700 rounded-lg p-4 text-sm text-yellow-200'>
          Security Reminder: Never share private keys, passwords, or recovery
          phrases with anyone. Official Discord administrators will never ask
          for this information.
        </div>
      </div>
    </div>
  )
}
