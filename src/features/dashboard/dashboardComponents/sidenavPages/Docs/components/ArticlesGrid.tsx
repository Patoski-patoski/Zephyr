
import ArticleCard from './ArticleCard'
import { useGeneralContext } from '../../../../../../Context/GeneralContext'
import { useEffect } from 'react'

// const articles = new Array(12).fill(0).map((_, i) => ({
//   title: 'Quick Start Guide',
//   description:
//     'Learn how to set up your account and start trading within minutes.',
//   readTime: '5 min read',
//   tag: 'GUIDE'
// }))

export default function ArticlesGrid ({
  searchQuery,
  onResultsChange
}: {
  searchQuery: string
  onResultsChange?: (count: number) => void
}) {
  const articles = [
    {
      id: 1,
      level: 'Beginner',
      icon: '/images/ship.svg',
      label: 'Getting Started',
      sub: 'Quick Start Guide',
      info: 'Get started with Zephyr in under 5 minutes. Connect your wallet, verify identity, and make your first copy trade.',
      time: '5 min read'
    },
    // ... rest of articles ...
    {
      id: 3,
      level: 'Beginner',
      icon: '/images/people.svg',
      label: 'Understanding Copy Trading',
      sub: 'Understanding Copy Trading',
      info: 'Learn how copy trading works on Zephyr, from selecting masters to managing allocation and risk parameters.',
      time: '12 min read'
    },
    {
      id: 5,
      level: 'Beginner',
      icon: '/images/docwall.svg',
      label: 'Transfers',
      sub: 'Deposit Methods & Limits',
      info: 'Available deposit methods, processing times, minimum/maximum limits, and fee structures.',
      time: '6 min read'
    },
    {
      id: 6,
      level: 'Beginner',
      icon: '/images/docwall.svg',
      label: 'Transfers',
      sub: 'Withdrawal Processing',
      info: 'How to withdraw funds, approval workflows, security checks, and settlement timeframes.',
      time: '8 min read'
    },
    {
      id: 8,
      level: 'Intermediate',
      icon: '/images/people.svg',
      label: 'Vault Security',
      sub: 'Smart Contract Security',
      info: "How Zephyr's non-custodial smart contracts work, audit reports, and security best practices.",
      time: '10 min read'
    },
    {
      id: 10,
      level: 'Intermediate',
      icon: '/images/round.svg',
      label: 'Fees & Payments',
      sub: 'Performance Fee Calculations',
      info: 'How high-water mark fees work, when fees are charged, and fee distribution mechanics',
      time: '9 min read'
    },
    {
      id: 12,
      level: 'Intermediate',
      icon: '/images/sheild.svg',
      label: 'Risk Management',
      sub: 'Risk Management Tools',
      info: 'Configure stop-loss, take-profit, position limits, and portfolio-level risk controls',
      time: '13 min read'
    }
  ]

  const { difficulty, category } = useGeneralContext()

  const filteredArticles = articles.filter(article => {
    const categoryMatch = category === 'All' || article.label === category
    const difficultyMatch = difficulty === 'All' || article.level === difficulty

    const searchLower = searchQuery.toLowerCase()
    const searchMatch =
      !searchQuery ||
      article.sub.toLowerCase().includes(searchLower) ||
      article.info.toLowerCase().includes(searchLower) ||
      article.label.toLowerCase().includes(searchLower)

    return categoryMatch && difficultyMatch && searchMatch
  })

  useEffect(() => {
    if (onResultsChange) {
      onResultsChange(filteredArticles.length)
    }
  }, [filteredArticles.length, onResultsChange])

  return (
    <div>
      <div className='flex justify-between items-center mb-4'>
        <h2 className='text-sm text-docsMuted tracking-wide'>ALL ARTICLES</h2>

        <span className='text-xs text-docsMuted'>{filteredArticles.length} Articles</span>
      </div>

      {filteredArticles.length > 0 ? (
        <div
          className='
          grid
          grid-cols-1
          md:grid-cols-2
          2xl:grid-cols-3
          gap-4
        '
        >
          {filteredArticles.map((a, i) => (
            <ArticleCard
              key={i}
              level={a.level}
              label={a.label}
              sub={a.sub}
              info={a.info}
              time={a.time}
              icon={a.icon}
            />
          ))}
        </div>
      ) : (
        <div className='text-center py-20 bg-docsCard border border-docsBorder border-dashed rounded-lg'>
          <p className='text-docsMuted'>No articles found for "{searchQuery}"</p>
        </div>
      )}
    </div>
  )
}
