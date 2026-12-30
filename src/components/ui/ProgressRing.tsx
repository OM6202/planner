export function ProgressRing({
  percentage,
  size = 112,
  strokeWidth = 10,
  trackColor = 'var(--border-subtle)',
  accentColor = 'var(--accent-brand)',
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
          style={{ transition: 'stroke-dashoffset 450ms var(--ease-out-quint)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums">
          {clamped}%
        </span>
        {label && (
          <span className="mt-1 text-[11px] font-medium text-[var(--text-muted)]">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
