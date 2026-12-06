/**
 * offlineSampleAssets.ts
 * Local self-contained SVG data-URI illustrations for 100% offline usage
 * without external CDN or stock photo requests.
 */

function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const OFFLINE_SAMPLE_IMAGES = {
  office: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f1f5f9"/>
          <stop offset="100%" stop-color="#dbeafe"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#bg)"/>
      <rect x="110" y="340" width="580" height="24" rx="6" fill="#94a3b8"/>
      <rect x="210" y="120" width="380" height="215" rx="12" fill="#1e293b"/>
      <rect x="224" y="134" width="352" height="182" rx="6" fill="#ffffff"/>
      <rect x="246" y="154" width="140" height="14" rx="4" fill="#185abd"/>
      <rect x="246" y="182" width="308" height="10" rx="3" fill="#cbd5e1"/>
      <rect x="246" y="202" width="270" height="10" rx="3" fill="#e2e8f0"/>
      <rect x="246" y="222" width="290" height="10" rx="3" fill="#e2e8f0"/>
      <rect x="246" y="250" width="120" height="44" rx="6" fill="#eff6ff" stroke="#93c5fd"/>
      <rect x="384" y="250" width="170" height="44" rx="6" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="130" y="275" width="52" height="65" rx="8" fill="#0f766e"/>
      <circle cx="156" cy="255" r="24" fill="#10b981"/>
      <rect x="615" y="295" width="46" height="45" rx="6" fill="#f59e0b"/>
    </svg>
  `),
  analytics: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="ag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#eff6ff"/>
          <stop offset="100%" stop-color="#e0e7ff"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#ag)"/>
      <rect x="70" y="60" width="660" height="380" rx="16" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <text x="110" y="110" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#1e293b">Quarterly Performance &amp; Growth Metrics</text>
      <line x1="110" y1="380" x2="690" y2="380" stroke="#94a3b8" stroke-width="2"/>
      <rect x="140" y="280" width="60" height="100" rx="6" fill="#93c5fd"/>
      <rect x="240" y="230" width="60" height="150" rx="6" fill="#60a5fa"/>
      <rect x="340" y="200" width="60" height="180" rx="6" fill="#3b82f6"/>
      <rect x="440" y="160" width="60" height="220" rx="6" fill="#2563eb"/>
      <rect x="540" y="125" width="60" height="255" rx="6" fill="#185abd"/>
      <polyline points="170,260 270,210 370,185 470,145 570,110" fill="none" stroke="#10b981" stroke-width="5" stroke-linecap="round"/>
      <circle cx="170" cy="260" r="7" fill="#10b981"/>
      <circle cx="270" cy="210" r="7" fill="#10b981"/>
      <circle cx="370" cy="185" r="7" fill="#10b981"/>
      <circle cx="470" cy="145" r="7" fill="#10b981"/>
      <circle cx="570" cy="110" r="7" fill="#10b981"/>
    </svg>
  `),
  code: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="#0f172a"/>
      <rect x="60" y="55" width="680" height="390" rx="14" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <circle cx="96" cy="88" r="7" fill="#ef4444"/>
      <circle cx="120" cy="88" r="7" fill="#f59e0b"/>
      <circle cx="144" cy="88" r="7" fill="#10b981"/>
      <rect x="96" y="132" width="180" height="14" rx="4" fill="#38bdf8"/>
      <rect x="290" y="132" width="220" height="14" rx="4" fill="#a78bfa"/>
      <rect x="128" y="166" width="240" height="12" rx="4" fill="#94a3b8"/>
      <rect x="384" y="166" width="160" height="12" rx="4" fill="#34d399"/>
      <rect x="128" y="196" width="320" height="12" rx="4" fill="#64748b"/>
      <rect x="128" y="226" width="210" height="12" rx="4" fill="#f472b6"/>
      <rect x="352" y="226" width="190" height="12" rx="4" fill="#38bdf8"/>
      <rect x="96" y="266" width="120" height="14" rx="4" fill="#fbbf24"/>
      <rect x="128" y="302" width="420" height="12" rx="4" fill="#94a3b8"/>
      <rect x="128" y="332" width="290" height="12" rx="4" fill="#34d399"/>
      <rect x="96" y="368" width="90" height="14" rx="4" fill="#38bdf8"/>
    </svg>
  `),
  team: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="#f8fafc"/>
      <rect x="80" y="75" width="640" height="350" rx="18" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
      <circle cx="240" cy="210" r="46" fill="#2563eb"/>
      <path d="M165 340c0-42 34-70 75-70s75 28 75 70" fill="#93c5fd"/>
      <circle cx="400" cy="190" r="52" fill="#0f766e"/>
      <path d="M315 340c0-48 38-80 85-80s85 32 85 80" fill="#5eead4"/>
      <circle cx="560" cy="210" r="46" fill="#7c3aed"/>
      <path d="M485 340c0-42 34-70 75-70s75 28 75 70" fill="#c4b5fd"/>
      <rect x="190" y="366" width="420" height="16" rx="8" fill="#e2e8f0"/>
    </svg>
  `),
  architecture: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0284c7"/>
          <stop offset="100%" stop-color="#bae6fd"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#sky)"/>
      <polygon points="140,460 320,120 460,460" fill="#ffffff" opacity="0.92"/>
      <polygon points="320,120 460,460 560,460 390,150" fill="#cbd5e1"/>
      <polygon points="410,460 560,180 680,460" fill="#f8fafc" opacity="0.95"/>
      <rect x="0" y="450" width="800" height="50" fill="#0f172a"/>
    </svg>
  `),
  nature: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="sunset" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f97316"/>
          <stop offset="55%" stop-color="#fde047"/>
          <stop offset="100%" stop-color="#fef3c7"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#sunset)"/>
      <circle cx="590" cy="145" r="54" fill="#fff7ed" opacity="0.9"/>
      <polygon points="0,420 220,180 430,420" fill="#334155"/>
      <polygon points="240,420 480,150 740,420" fill="#1e293b"/>
      <polygon points="500,420 690,220 800,360 800,420" fill="#475569"/>
      <rect x="0" y="420" width="800" height="80" fill="#0369a1"/>
    </svg>
  `),
  design: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="#faf5ff"/>
      <rect x="110" y="90" width="120" height="320" rx="12" fill="#185abd"/>
      <rect x="255" y="90" width="120" height="320" rx="12" fill="#0ea5e9"/>
      <rect x="400" y="90" width="120" height="320" rx="12" fill="#10b981"/>
      <rect x="545" y="90" width="120" height="320" rx="12" fill="#f59e0b"/>
      <circle cx="170" cy="340" r="20" fill="#ffffff" opacity="0.85"/>
      <circle cx="315" cy="340" r="20" fill="#ffffff" opacity="0.85"/>
      <circle cx="460" cy="340" r="20" fill="#ffffff" opacity="0.85"/>
      <circle cx="605" cy="340" r="20" fill="#ffffff" opacity="0.85"/>
    </svg>
  `),
  datacenter: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="#0f172a"/>
      <rect x="120" y="70" width="160" height="360" rx="10" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <rect x="320" y="70" width="160" height="360" rx="10" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <rect x="520" y="70" width="160" height="360" rx="10" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <rect x="145" y="105" width="110" height="36" rx="4" fill="#0f172a"/>
      <circle cx="165" cy="123" r="6" fill="#10b981"/>
      <circle cx="188" cy="123" r="6" fill="#38bdf8"/>
      <rect x="145" y="165" width="110" height="36" rx="4" fill="#0f172a"/>
      <circle cx="165" cy="183" r="6" fill="#10b981"/>
      <circle cx="188" cy="183" r="6" fill="#38bdf8"/>
      <rect x="345" y="105" width="110" height="36" rx="4" fill="#0f172a"/>
      <circle cx="365" cy="123" r="6" fill="#10b981"/>
      <circle cx="388" cy="123" r="6" fill="#38bdf8"/>
      <rect x="345" y="165" width="110" height="36" rx="4" fill="#0f172a"/>
      <circle cx="365" cy="183" r="6" fill="#10b981"/>
      <circle cx="388" cy="183" r="6" fill="#38bdf8"/>
      <rect x="545" y="105" width="110" height="36" rx="4" fill="#0f172a"/>
      <circle cx="565" cy="123" r="6" fill="#10b981"/>
      <circle cx="588" cy="123" r="6" fill="#38bdf8"/>
      <rect x="545" y="165" width="110" height="36" rx="4" fill="#0f172a"/>
      <circle cx="565" cy="183" r="6" fill="#10b981"/>
      <circle cx="588" cy="183" r="6" fill="#38bdf8"/>
    </svg>
  `),
  abstract: toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="ab" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#312e81"/>
          <stop offset="50%" stop-color="#7c3aed"/>
          <stop offset="100%" stop-color="#06b6d4"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#ab)"/>
      <circle cx="240" cy="240" r="150" fill="#ffffff" opacity="0.14"/>
      <circle cx="540" cy="270" r="190" fill="#f472b6" opacity="0.22"/>
      <path d="M0 390 Q240 280 460 360 T800 310 L800 500 L0 500 Z" fill="#0f172a" opacity="0.25"/>
    </svg>
  `),
};

export function createOfflineArtDataUri(promptText: string): string {
  const cleanLabel = (promptText || 'Generated Artwork')
    .replace(/[<>&"']/g, '')
    .slice(0, 48);
  return toSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="gen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e3a8a"/>
          <stop offset="55%" stop-color="#4f46e5"/>
          <stop offset="100%" stop-color="#0ea5e9"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#gen)"/>
      <circle cx="620" cy="140" r="110" fill="#ffffff" opacity="0.12"/>
      <circle cx="180" cy="360" r="140" fill="#38bdf8" opacity="0.18"/>
      <rect x="70" y="340" width="660" height="90" rx="14" fill="#0f172a" opacity="0.45"/>
      <text x="105" y="382" font-family="system-ui,sans-serif" font-size="14" font-weight="700" fill="#93c5fd">LOCAL ILLUSTRATION</text>
      <text x="105" y="410" font-family="system-ui,sans-serif" font-size="20" font-weight="600" fill="#ffffff">${cleanLabel}</text>
    </svg>
  `);
}
