type DocsSearchProps = {
  searchQuery: string
  setSearchQuery: (query: string) => void
}

export default function DocsSearch ({ searchQuery, setSearchQuery }: DocsSearchProps) {
  return (
    <div className='w-full relative'>
      <input
        type='text'
        placeholder='Search documentation...'
        value={searchQuery}
        onChange={e => {
          console.log('Docs Search Query Changed:', e.target.value);
          setSearchQuery(e.target.value);
        }}
        className='
        w-full
        bg-docsCard
        border border-docsBorder
        rounded-lg
        px-4 py-3
        text-sm
        outline-none
        focus:border-docsPrimary
        text-white
        '
      />
      {searchQuery && (
        <div className='absolute right-4 top-1/2 -translate-y-1/2 text-[10px] text-docsPrimary font-mono'>
          SEARCHING...
        </div>
      )}
    </div>
  )
}
