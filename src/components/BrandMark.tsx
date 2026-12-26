interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandMarkProps['size']>, string> = {
  sm: 'w-6 h-6 rounded-[6px]',
  md: 'w-7 h-7 rounded-[7px]',
  lg: 'w-8 h-8 rounded-[8px]',
  xl: 'w-14 h-14 rounded-[14px]',
};

export function BrandMark({ size = 'md', className = '' }: BrandMarkProps) {
  return (
    <img
      src="/logo-mark.png"
      alt="PLAYROOM"
      width={64}
      height={64}
      className={`${SIZE_CLASSES[size]} shrink-0 object-cover bg-dark-surface select-none ${className}`}
      draggable={false}
    />
  );
}
