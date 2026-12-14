const VARIANTS = {
  primary: 'bg-white-btn text-bg font-extrabold nb-outline',
  secondary: 'bg-card text-pen font-bold border-[1.6px] border-pen',
  ghost: 'bg-transparent text-pen font-bold',
}

const SIZES = {
  // 54px is the mockup's primary button height; md stays above the 44px
  // minimum tap target.
  lg: 'h-[54px] text-[17px] rounded-[16px] px-6',
  md: 'h-[46px] text-[16px] rounded-[14px] px-5',
  sm: 'h-11 text-[15px] rounded-[12px] px-4',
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
