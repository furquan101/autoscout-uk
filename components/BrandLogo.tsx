import React from 'react';

type BrandLogoSize = 'sm' | 'lg';
type BrandLogoTone = 'default' | 'inverse';

interface BrandLogoProps {
  size?: BrandLogoSize;
  tone?: BrandLogoTone;
  className?: string;
  onClick?: () => void;
}

const sizeStyles = {
  sm: {
    autoBox: 'p-1',
    autoText: 'text-base',
    scoutText: 'text-base',
    badge: 'text-[10px] px-1.5 py-[1px]',
  },
  lg: {
    autoBox: 'p-1',
    autoText: 'text-xl',
    scoutText: 'text-xl',
    badge: 'text-[10px] px-1.5 py-[1px]',
  },
};

const toneStyles = {
  default: {
    scoutText: 'text-[#1c3c95]',
    badge: 'border-blue-100 bg-blue-50/70 text-[#4f648d]',
  },
  inverse: {
    scoutText: 'text-white',
    badge: 'border-white/25 bg-white/15 text-white/90',
  },
};

const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'sm',
  tone = 'default',
  className = '',
  onClick,
}) => {
  const sizeClass = sizeStyles[size];
  const toneClass = toneStyles[tone];
  const logoContent = (
    <>
      <span className={`bg-[#1c3c95] text-white ${sizeClass.autoBox} rounded-sm`}>
        <span className={`font-bold italic ${sizeClass.autoText} tracking-tighter`}>Auto</span>
      </span>
      <span className={`font-bold ${sizeClass.scoutText} ${toneClass.scoutText} italic tracking-tighter`}>
        Scout
      </span>
    </>
  );

  return (
    <div className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="inline-flex items-center gap-1 border-0 bg-transparent p-0 appearance-none cursor-pointer"
          aria-label="Go to AutoScout home"
        >
          {logoContent}
        </button>
      ) : (
        <div className="inline-flex items-center gap-1">{logoContent}</div>
      )}
      <span
        className={`ml-1 inline-flex items-center rounded-full border ${sizeClass.badge} ${toneClass.badge} font-medium leading-none`}
      >
        Preview
      </span>
    </div>
  );
};

export default BrandLogo;
