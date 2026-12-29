export function BrandKnotMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12.5 12.5c3.5-3.5 8.5 1 7.5 7.5-1 6.5 4 11 7.5 7.5s1-8.5-7.5-7.5c-8.5 1-11-4-7.5-7.5Z" />
      <path d="M27.5 12.5c3.5 3.5-1 8.5-7.5 7.5-6.5-1-11 4-7.5 7.5s8.5 1 7.5-7.5c-1-8.5 4-11 7.5-7.5Z" />
    </svg>
  );
}

export function FleetLineIllustration() {
  return (
    <svg
      viewBox="0 0 280 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full max-w-[260px] mx-auto"
      aria-hidden="true"
    >
      {/* Subtle perspective ground grid lines */}
      <path d="M20 156L262 156" stroke="#111111" strokeWidth="1" strokeOpacity="0.25" />
      <path d="M40 166L242 166" stroke="#111111" strokeWidth="1" strokeOpacity="0.14" />
      {/* Executive SUV / Limousine isometric-feel architectural line sketch */}
      <path
        d="M36 132 L46 106 L88 100 L118 76 C126 70 138 68 152 68 L204 68 C218 68 228 74 234 86 L244 106 L252 120 L252 138 L36 138 Z"
        fill="#F5F5F3"
        stroke="#111111"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Roofline highlight */}
      <path
        d="M96 101 L122 80 C129 75 139 73 152 73 L202 73 C213 73 221 78 226 88 L232 101 Z"
        fill="#E8E8E5"
        stroke="#111111"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Window pillars */}
      <path d="M148 73 L148 101" stroke="#111111" strokeWidth="1.4" />
      <path d="M192 73 L194 101" stroke="#111111" strokeWidth="1.4" />
      {/* Character shoulder crease & door seams */}
      <path d="M46 112 L244 110" stroke="#111111" strokeWidth="1" strokeOpacity="0.45" />
      <path d="M148 101 L148 136" stroke="#111111" strokeWidth="1" strokeOpacity="0.4" />
      <path d="M194 101 L190 136" stroke="#111111" strokeWidth="1" strokeOpacity="0.4" />
      <path d="M134 113 H142" stroke="#111111" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M178 113 H186" stroke="#111111" strokeWidth="1.4" strokeLinecap="round" />
      {/* Wheels */}
      <circle cx="84" cy="140" r="21" fill="#F5F5F3" stroke="#111111" strokeWidth="1.6" />
      <circle cx="84" cy="140" r="12" stroke="#111111" strokeWidth="1.2" />
      <circle cx="84" cy="140" r="4" fill="#111111" />
      <circle cx="206" cy="140" r="21" fill="#F5F5F3" stroke="#111111" strokeWidth="1.6" />
      <circle cx="206" cy="140" r="12" stroke="#111111" strokeWidth="1.2" />
      <circle cx="206" cy="140" r="4" fill="#111111" />
      {/* Headlight & taillight strokes */}
      <path d="M38 118 L52 117" stroke="#111111" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M240 107 L247 110" stroke="#111111" strokeWidth="1.6" strokeLinecap="round" />
      {/* Background coastal horizon line + plane silhouette */}
      <path d="M28 54 Q70 42 118 52" stroke="#111111" strokeWidth="1" strokeDasharray="3 4" strokeOpacity="0.45" />
      <circle cx="212" cy="40" r="14" stroke="#111111" strokeWidth="1.1" strokeOpacity="0.35" />
      <path d="M206 40 H218 M212 34 V46" stroke="#111111" strokeWidth="1.1" strokeOpacity="0.35" />
    </svg>
  );
}

export function RouteLineIllustration() {
  return (
    <svg
      viewBox="0 0 280 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full max-w-[260px] mx-auto"
      aria-hidden="true"
    >
      {/* Isometric smartphone slab matching reference Card 02 */}
      <path
        d="M52 128 L158 58 C166 53 176 53 184 58 L228 84 C235 89 235 97 228 102 L122 172 C114 177 104 177 96 172 L52 146 C45 141 45 133 52 128 Z"
        fill="#F5F5F3"
        stroke="#111111"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Phone side depth */}
      <path
        d="M47 137 V147 C47 151 50 154 55 157 L96 182 C104 187 114 187 122 182 L228 112 C231 110 233 106 233 103 V93"
        stroke="#111111"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Screen inner frame */}
      <path
        d="M72 130 L164 70 L212 98 L120 158 Z"
        fill="#E8E8E5"
        stroke="#111111"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Route dashed line on screen */}
      <path
        d="M104 132 C122 118 148 122 162 106 C172 95 178 96 184 92"
        stroke="#111111"
        strokeWidth="1.6"
        strokeDasharray="4 4"
        strokeLinecap="round"
      />
      {/* Origin pin ring */}
      <circle cx="102" cy="133" r="6" fill="#F5F5F3" stroke="#111111" strokeWidth="1.5" />
      <circle cx="102" cy="133" r="2" fill="#111111" />
      {/* Destination floating map pin */}
      <path
        d="M184 62 C175 62 169 68 169 76 C169 86 184 98 184 98 C184 98 199 86 199 76 C199 68 193 62 184 62 Z"
        fill="#F5F5F3"
        stroke="#111111"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="184" cy="76" r="5" stroke="#111111" strokeWidth="1.4" />
      {/* Small car box mid-route */}
      <path
        d="M132 106 L146 98 L160 105 L160 116 L146 124 L132 117 Z"
        fill="#F5F5F3"
        stroke="#111111"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M132 106 L146 113 L160 105 M146 113 V124" stroke="#111111" strokeWidth="1.2" />
    </svg>
  );
}

export function ConciergeLineIllustration() {
  return (
    <svg
      viewBox="0 0 280 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full max-w-[260px] mx-auto"
      aria-hidden="true"
    >
      {/* Desk horizon */}
      <path d="M30 164 H250" stroke="#111111" strokeWidth="1.4" />
      {/* Stacked reservation binders / documents matching reference Card 03 */}
      <rect x="48" y="138" width="124" height="26" rx="2" fill="#F5F5F3" stroke="#111111" strokeWidth="1.5" />
      <rect x="64" y="114" width="108" height="24" rx="2" fill="#F5F5F3" stroke="#111111" strokeWidth="1.5" />
      <line x1="76" y1="126" x2="128" y2="126" stroke="#111111" strokeWidth="1.1" strokeOpacity="0.55" />
      <line x1="62" y1="151" x2="136" y2="151" stroke="#111111" strokeWidth="1.1" strokeOpacity="0.55" />
      {/* Upright confirmed itinerary card */}
      <rect x="78" y="50" width="84" height="64" rx="4" fill="#F5F5F3" stroke="#111111" strokeWidth="1.6" />
      <rect x="78" y="50" width="84" height="16" rx="4" fill="#E8E8E5" stroke="#111111" strokeWidth="1.4" />
      <line x1="94" y1="80" x2="144" y2="80" stroke="#111111" strokeWidth="1.2" strokeOpacity="0.65" />
      <line x1="94" y1="92" x2="132" y2="92" stroke="#111111" strokeWidth="1.2" strokeOpacity="0.5" />
      <circle cx="144" cy="96" r="10" fill="#FFFFFF" stroke="#111111" strokeWidth="1.5" />
      <path d="M139.5 96 L142.8 99.3 L148.5 93" stroke="#111111" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* Minimalist desk lamp matching reference Card 03 silhouette */}
      <path d="M196 164 H230" stroke="#111111" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M214 164 L224 114 L204 88" stroke="#111111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M192 94 L209 76 L218 85 L201 103 Z"
        fill="#E8E8E5"
        stroke="#111111"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M188 106 L176 122 M198 112 L192 126" stroke="#111111" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.45" />
    </svg>
  );
}
