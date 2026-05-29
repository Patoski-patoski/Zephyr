import { MdClose } from 'react-icons/md'

type DocsSearchProps = {
  searchQuery: string
  setSearchQuery: (query: string) => void
  resultsCount: number
}

export default function DocsSearch ({
  searchQuery,
  setSearchQuery,
  resultsCount
}: DocsSearchProps) {
  return (
    <div className='w-full relative'>
      <input
        type='text'
        placeholder='Search documentation...'
        value={searchQuery}
        onChange={e => {
          console.log('Docs Search Query Changed:', e.target.value)
          setSearchQuery(e.target.value)
        }}
        className='
        w-full
        bg-docsCard
        border border-docsBorder
        rounded-lg
        pl-4 pr-32 py-3
        text-sm
        outline-none
        focus:border-docsPrimary
        text-white
        '
      />
      {searchQuery && (
        <div className='absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-3'>
          <div className='text-[10px] text-docsPrimary font-mono'>
            {resultsCount > 0 ? `FOUND ${resultsCount}` : 'SEARCHING...'}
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
  )
}
