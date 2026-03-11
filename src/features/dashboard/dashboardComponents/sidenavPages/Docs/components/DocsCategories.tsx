const categories = [
  'All',
  'Getting Started',
  'Trading',
  'Vaults',
  'Risk Management',
  'API',
  'Security',
  'Integrations',
  'Performance'
]

export default function DocsCategories () {
  return (
    <div className='flex flex-wrap gap-2'>
      {categories.map((c, i) => (
        <button
          key={i}
          className='
          px-3 py-1.5
          text-xs
          rounded-md
          border border-docsBorder
          bg-docsCard
          hover:bg-[#122827]
          transition
          '
        >
          {c}
        </button>
      ))}
    </div>
  )
}
