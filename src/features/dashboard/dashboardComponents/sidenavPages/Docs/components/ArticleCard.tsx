type Props = {
  title: string
  description: string
  readTime: string
  tag: string
}

export default function ArticleCard ({
  title,
  description,
  readTime,
  tag
}: Props) {
  return (
    <div
      className='
      bg-docsCard
      border border-docsBorder
      rounded-lg
      p-5
      hover:bg-[#122827]
      transition
      cursor-pointer
      flex flex-col
      justify-between
      '
    >
      <div>
        <div className='flex justify-between items-center mb-2'>
          <span className='text-xs text-docsPrimary'>{tag}</span>

          <span className='text-xs text-docsMuted'>{readTime}</span>
        </div>

        <h3 className='font-medium text-sm mb-2'>{title}</h3>

        <p className='text-xs text-docsMuted leading-relaxed'>{description}</p>
      </div>
    </div>
  )
}
