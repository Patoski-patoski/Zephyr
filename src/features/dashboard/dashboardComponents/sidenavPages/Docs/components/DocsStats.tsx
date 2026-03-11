const stats = [
  { label: 'Articles', value: '54' },
  { label: 'Guides', value: '18' },
  { label: 'API Docs', value: '15 min' },
  { label: 'Weekly Updates', value: 'Weekly' }
]

export default function DocsStats () {
  return (
    <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
      {stats.map((s, i) => (
        <div
          key={i}
          className='
          bg-docsCard
          border border-docsBorder
          rounded-lg
          p-4
          '
        >
          <p className='text-xl font-semibold'>{s.value}</p>

          <p className='text-xs text-docsMuted mt-1'>{s.label}</p>
        </div>
      ))}
    </div>
  )
}
