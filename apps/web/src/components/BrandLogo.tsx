export const BrandLogo = ({ compact = false }: { compact?: boolean }) => (
  <div className={'brand' + (compact ? ' brand--compact' : '')}>
    <svg className="brand__mark" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="jafora-gradient" x1="5" y1="3" x2="43" y2="46">
          <stop offset="0%" stopColor="#1D5FD6" />
          <stop offset="100%" stopColor="#0C9AA3" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="11" fill="#0F1D33" />
      <path d="M24.5 9h4L18 35q.8 6.5-3.2 6.5t-4.2-3q-.7-3.8 3.1-3.8z" fill="url(#jafora-gradient)" />
      <polygon points="24.5,9 28.5,9 38,33 34,33" fill="url(#jafora-gradient)" />
      <rect x="16" y="22" width="19" height="4" rx="1.2" fill="url(#jafora-gradient)" />
    </svg>
    {!compact && (
      <div className="brand__text">
        <strong className="brand__name">JAFORA</strong>
        <span className="brand__erp">ERP</span>
      </div>
    )}
  </div>
);
