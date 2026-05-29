import React, { useState, useMemo } from 'react'

interface TokenLogoProps {
  src: string
  alt: string
  className?: string
  fallback?: string
  fallbacks?: string[]
}

export const TokenLogo: React.FC<TokenLogoProps> = ({
  src,
  alt,
  className = 'h-8 w-8 rounded-full',
  fallback = '/images/solana.svg',
  fallbacks
}) => {
  const allFallbacks = useMemo(() => {
    const fbs = fallbacks?.length ? fallbacks : [fallback]
    return [src, ...fbs.filter(f => f !== src)]
  }, [src, fallback, fallbacks])

  const [imgSrc, setImgSrc] = useState(() => allFallbacks[0])

  const handleError = () => {
    const idx = allFallbacks.indexOf(imgSrc)
    if (idx >= 0 && idx < allFallbacks.length - 1) {
      setImgSrc(allFallbacks[idx + 1])
    }
  }

  return (
    <img
      src={imgSrc}
      alt={alt}
      onError={handleError}
      className={`${className} bg-[#1a2e2a] object-cover`}
    />
  )
}
