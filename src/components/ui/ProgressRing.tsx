export function ProgressRing({
  percentage,
  size = 112,
  strokeWidth = 10,
  trackColor = 'currentColor',
  accentColor = '#735BC4',
  label,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  accentColor?: string;
  label?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(percentage)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
          className="text-[#EDE9DF] dark:text-[#2A2D3E]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={accentColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-[22px] font-semibold leading-none tracking-tight text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
          {clamped}%
        </span>
        {label && (
          <span className="mt-1 text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
