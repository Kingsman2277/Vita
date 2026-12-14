const VARIANTS = {
  primary: 'bg-white-btn text-bg font-semibold rounded-full',
  secondary: 'bg-card text-fg font-semibold',
  ghost: 'bg-transparent text-fg font-semibold',
}

const SIZES = {
  // 54px is the mockup's primary button height; md stays above the 44px
  // minimum tap target.
  lg: 'h-[54px] text-[18px] rounded-[27px] px-6',
  md: 'h-[46px] text-[16px] rounded-[23px] px-5',
  sm: 'h-11 text-[15px] rounded-[22px] px-4',
}

export default function Button({
  children,
  variant = 'primary',
  size = 'lg',
  full = false,
  className = '',
  type = 'button',
  ...rest
}) {
  return (
    <button
      type={type}
      className={`inline-grid place-items-center active:opacity-85 disabled:opacity-40 disabled:pointer-events-none ${VARIANTS[variant]} ${SIZES[size]} ${full ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
