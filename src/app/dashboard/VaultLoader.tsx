export function VaultLoader({ label }: { label: string }) {
  return (
    <div className="vault-loading" role="status" aria-live="polite">
      <div className="vault-loader-stage" aria-hidden="true">
        <svg
          className="vault-loader-svg"
          viewBox="0 0 180 108"
          width="180"
          height="108"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Subtle grounded baseline shadow */}
          <ellipse className="vl-shadow" cx="90" cy="98" rx="46" ry="3.5" />

          {/* Back vault wall */}
          <rect className="vl-tray-back" x="40" y="54" width="100" height="40" rx="11" />

          {/* Back document sheet (ruled report) */}
          <g className="vl-sheet vl-sheet-left">
            <rect className="vl-paper" x="50" y="20" width="46" height="58" rx="7" />
            <line className="vl-ink-muted" x1="58" y1="31" x2="76" y2="31" strokeWidth="2.5" strokeLinecap="round" />
            <line className="vl-ink-soft" x1="58" y1="39" x2="88" y2="39" strokeWidth="2" strokeLinecap="round" />
            <line className="vl-ink-soft" x1="58" y1="45" x2="83" y2="45" strokeWidth="2" strokeLinecap="round" />
            <line className="vl-ink-soft" x1="58" y1="51" x2="86" y2="51" strokeWidth="2" strokeLinecap="round" />
          </g>

          {/* Mid document sheet (tabular grid) */}
          <g className="vl-sheet vl-sheet-right">
            <rect className="vl-paper" x="84" y="22" width="46" height="56" rx="7" />
            <rect className="vl-cell" x="92" y="31" width="12" height="6" rx="1.5" />
            <rect className="vl-cell-soft" x="107" y="31" width="15" height="6" rx="1.5" />
            <rect className="vl-cell-soft" x="92" y="41" width="12" height="5" rx="1.5" />
            <rect className="vl-cell-soft" x="107" y="41" width="15" height="5" rx="1.5" />
            <rect className="vl-cell-soft" x="92" y="50" width="12" height="5" rx="1.5" />
            <rect className="vl-cell-soft" x="107" y="50" width="15" height="5" rx="1.5" />
          </g>

          {/* Front hero sheet: Orumi evidence card */}
          <g className="vl-hero-card">
            <rect className="vl-card-face" x="62" y="13" width="56" height="64" rx="9" />
            {/* Tiny header line */}
            <line className="vl-card-title" x1="72" y1="24" x2="94" y2="24" strokeWidth="2.8" strokeLinecap="round" />
            <line className="vl-ink-soft" x1="72" y1="30" x2="86" y2="30" strokeWidth="2" strokeLinecap="round" />

            {/* Signature Orumi 3-bar mini chart */}
            <g className="vl-bars">
              <rect className="vl-bar vl-bar-1" x="74" y="43" width="7" height="17" rx="2" />
              <rect className="vl-bar vl-bar-2" x="86.5" y="38" width="7" height="22" rx="2" />
              <rect className="vl-bar vl-bar-3" x="99" y="32" width="7" height="28" rx="2" />
            </g>
            <line className="vl-chart-axis" x1="71" y1="60.5" x2="109" y2="60.5" strokeWidth="1" strokeLinecap="round" />

            {/* Indexing sweep hairline */}
            <g className="vl-scan-wrap">
              <rect className="vl-scan-line" x="66" y="16" width="48" height="2" rx="1" />
            </g>

            {/* Signature 4-point Orumi violet sparkle */}
            <g transform="translate(115 15)">
              <g className="vl-sparkle">
                <path
                  d="M0 -8.5C0.7 -3.2 3.2 -0.7 8.5 0C3.2 0.7 0.7 3.2 0 8.5C-0.7 3.2 -3.2 0.7 -8.5 0C-3.2 -0.7 -0.7 -3.2 0 -8.5Z"
                  fill="currentColor"
                />
              </g>
            </g>
            <g transform="translate(123 23)">
              <g className="vl-sparkle vl-sparkle-mini">
                <path
                  d="M0 -4C0.35 -1.5 1.5 -0.35 4 0C1.5 0.35 0.35 1.5 0 4C-0.35 1.5 -1.5 0.35 -4 0C-1.5 -0.35 -0.35 -1.5 0 -4Z"
                  fill="currentColor"
                />
              </g>
            </g>
          </g>

          {/* Front vault pocket lip with signature Archive thumb-notch */}
          <path
            className="vl-tray-front"
            d="M36 60C36 57.79 37.79 56 40 56H71.5C73.55 56 75.34 57.37 75.87 59.35C76.72 62.53 79.6 64.75 82.89 64.75H97.11C100.4 64.75 103.28 62.53 104.13 59.35C104.66 57.37 106.45 56 108.5 56H140C142.21 56 144 57.79 144 60V83C144 89.63 138.63 95 132 95H48C41.37 95 36 89.63 36 83V60Z"
          />

          {/* Subtle center index indicator inside the vault pocket */}
          <rect className="vl-index-track" x="76" y="79" width="28" height="3.5" rx="1.75" />
          <rect className="vl-index-thumb" x="76" y="79" width="12" height="3.5" rx="1.75" />
        </svg>
      </div>
      <span>{label}</span>
    </div>
  );
}
