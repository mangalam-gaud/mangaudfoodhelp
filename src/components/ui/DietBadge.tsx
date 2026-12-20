import type { DietType } from '../../types/secondserve';

interface DietMarkProps {
  diet: DietType;
  size?: number;
}

const DIET_STYLE: Record<
  DietType,
  {
    stroke: string;
    fill: string;
    lightBg: string;
    lightText: string;
    lightBorder: string;
    darkBg: string;
    title: string;
  }
> = {
  veg: {
    stroke: '#1F7A3E',
    fill: '#1F7A3E',
    lightBg: 'bg-[#EEF6F0]',
    lightText: 'text-[#185E30]',
    lightBorder: 'border-[#B9DBC4]',
    darkBg: 'bg-black/75 text-white border-white/20',
    title: 'Vegetarian',
  },
  vegan: {
    stroke: '#15803D',
    fill: '#15803D',
    lightBg: 'bg-[#ECF7F0]',
    lightText: 'text-[#14532D]',
    lightBorder: 'border-[#A7DFBA]',
    darkBg: 'bg-black/75 text-white border-white/20',
    title: 'Vegan',
  },
  egg: {
    stroke: '#B46914',
    fill: '#B46914',
    lightBg: 'bg-[#FDF4E6]',
    lightText: 'text-[#8C4D0B]',
    lightBorder: 'border-[#E9CB9D]',
    darkBg: 'bg-black/75 text-white border-white/20',
    title: 'Contains Egg',
  },
  non_veg: {
    stroke: '#9E2A2B',
    fill: '#9E2A2B',
    lightBg: 'bg-[#FBEAEA]',
    lightText: 'text-[#801E1F]',
    lightBorder: 'border-[#E5B8B8]',
    darkBg: 'bg-black/75 text-white border-white/20',
    title: 'Non-Veg / Meat',
  },
};

export function DietMark({ diet, size = 14 }: DietMarkProps) {
  const cfg = DIET_STYLE[diet];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 rounded-[2px] bg-white"
    >
      <rect
        x="1"
        y="1"
        width="14"
        height="14"
        rx="2"
        stroke={cfg.stroke}
        strokeWidth="1.6"
      />
      {diet === 'non_veg' ? (
        <path d="M8 4.2L12.1 11.4H3.9L8 4.2Z" fill={cfg.fill} />
      ) : diet === 'vegan' ? (
        <>
          <circle cx="8" cy="8" r="3.4" stroke={cfg.stroke} strokeWidth="1.5" />
          <circle cx="8" cy="8" r="1.4" fill={cfg.fill} />
        </>
      ) : (
        <circle cx="8" cy="8" r="3.6" fill={cfg.fill} />
      )}
    </svg>
  );
}

interface DietBadgeProps {
  diet: DietType;
  label?: string;
  showLabel?: boolean;
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md';
}

export function DietBadge({
  diet,
  label,
  showLabel = true,
  variant = 'light',
  size = 'sm',
}: DietBadgeProps) {
  const cfg = DIET_STYLE[diet];
  const displayLabel = label || cfg.title;

  return (
    <span
      data-testid={`diet-badge-${diet}`}
      title={displayLabel}
      className={`inline-flex items-center gap-1.5 rounded-md border font-semibold whitespace-nowrap ${
        size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]'
      } ${
        variant === 'dark'
          ? `${cfg.darkBg} backdrop-blur-sm`
          : `${cfg.lightBg} ${cfg.lightText} ${cfg.lightBorder}`
      }`}
    >
      <DietMark diet={diet} size={size === 'md' ? 14 : 13} />
      {showLabel && <span>{displayLabel}</span>}
    </span>
  );
}
