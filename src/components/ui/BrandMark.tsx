interface BrandMarkProps {
  className?: string
  size?: number
}

export function BrandMark({ className, size = 24 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V13c0 3.7-2.85 6.45-8 7.5-5.15-1.05-8-3.8-8-7.5V5.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <rect x="7.5" y="11.5" width="2.2" height="4.5" rx="0.6" fill="currentColor" opacity="0.65" />
      <rect x="10.9" y="9.2" width="2.2" height="6.8" rx="0.6" fill="currentColor" opacity="0.82" />
      <rect x="14.3" y="7" width="2.2" height="9" rx="0.6" fill="currentColor" />
    </svg>
  )
}
