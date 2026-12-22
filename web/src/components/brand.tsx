export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M20 2.8 35 11.4v17.2L20 37.2 5 28.6V11.4L20 2.8Z"
        stroke="#ccf75e"
        strokeOpacity="0.55"
        strokeWidth="1.4"
      />
      <path
        d="M20 9.6 29.2 14.9v10.6L20 30.8l-9.2-5.3V14.9L20 9.6Z"
        stroke="#ccf75e"
        strokeOpacity="0.25"
        strokeWidth="1.2"
      />
      <circle cx="20" cy="20" r="4.4" fill="#ccf75e" fillOpacity="0.16" />
      <circle cx="20" cy="20" r="2.1" fill="#ccf75e" />
      <path d="M20 20 29.2 14.9" stroke="#ccf75e" strokeWidth="1.1" strokeOpacity="0.7" />
      <circle cx="28.6" cy="12.9" r="1.7" fill="#74e6d5" />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={compact ? 24 : 30} />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight text-paper">
          Vendor<span className="text-signal">Scout</span>
        </span>
        {!compact && (
          <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.22em] text-mist-dim">
            GA · FL market intelligence
          </span>
        )}
      </span>
    </span>
  );
}
