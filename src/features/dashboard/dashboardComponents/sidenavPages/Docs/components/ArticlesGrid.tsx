import ArticleCard from './ArticleCard'

const articles = new Array(12).fill(0).map((_, i) => ({
  title: 'Quick Start Guide',
  description:
    'Learn how to set up your account and start trading within minutes.',
  readTime: '5 min read',
  tag: 'GUIDE'
}))

export default function ArticlesGrid () {
  return (
    <div>
      <div className='flex justify-between items-center mb-4'>
        <h2 className='text-sm text-docsMuted tracking-wide'>ALL ARTICLES</h2>

        <span className='text-xs text-docsMuted'>54 Articles</span>
      </div>

      <div
        className='
        grid
        sm:grid-cols-1
        md:grid-cols-2
   
        xl:grid-cols-3
        gap-4
      '
      >
        {articles.map((a, i) => (
          <ArticleCard key={i} {...a} />
        ))}
      </div>
    </div>
  )
}
