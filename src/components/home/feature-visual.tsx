import { HomeFeatureIcon } from "@/components/icons/home-feature-icons";

/** Decorative product vignettes, not screenshots or a visitor's account data. */
export function FeatureVisual({ index }: { index: number }) {
  return (
    <div className="nre-feature-visual" aria-hidden="true">
      <svg viewBox="0 0 320 200" fill="none" focusable="false">
        <rect x="49" y="31" width="226" height="146" rx="12" fill="#fff" stroke="#b9d1ee" />
        <path d="M61 31h202a12 12 0 0 1 12 12v14H49V43a12 12 0 0 1 12-12Z" fill="#1769d2" />
        <circle cx="61" cy="44" r="2" fill="#b9d9ff" /><circle cx="69" cy="44" r="2" fill="#b9d9ff" /><circle cx="77" cy="44" r="2" fill="#b9d9ff" />
        <rect x="91" y="42" width="58" height="4" rx="2" fill="#ffffffd9" />
        {index === 0 && <>
          <rect x="63" y="69" width="157" height="119" rx="9" fill="#0d1b2e" stroke="#3a5271" />
          <rect x="75" y="80" width="63" height="4" rx="2" fill="#afc4df" />
          {Array.from({ length: 6 }, (_, n) => <g key={n}><rect x={75 + n % 3 * 46} y={95 + Math.floor(n / 3) * 32} width="39" height="26" rx="4" fill="#1c304a" stroke="#3a5271" /><rect x={81 + n % 3 * 46} y={102 + Math.floor(n / 3) * 32} width="18" height="3" rx="1.5" fill="#8ca6c8" /><rect x={81 + n % 3 * 46} y={111 + Math.floor(n / 3) * 32} width="24" height="4" rx="2" fill="#fff" /></g>)}
          <rect x="231" y="83" width="58" height="77" rx="8" fill="#fff" stroke="#bfd5ed" /><path d="M242 100h34m-34 10h25m-25 10h30m-30 10h18" stroke="#82afe5" strokeWidth="4" strokeLinecap="round" />
        </>}
        {index === 1 && <>
          <path d="M69 149h176M69 120h176M69 91h176" stroke="#e0ebf8" />
          {[31, 48, 39, 63, 53, 77].map((h, n) => <rect key={n} x={78 + n * 26} y={150 - h} width="16" height={h} rx="4" fill={n === 5 ? "#1769d2" : "#94c2fb"} />)}
          <rect x="220" y="66" width="68" height="37" rx="8" fill="#fff" stroke="#bfd5ed" /><circle cx="235" cy="84" r="8" fill="#e3f5ee" /><path d="m231 84 3 3 5-6" stroke="#098166" strokeWidth="2" strokeLinecap="round" /><path d="M249 80h25m-25 8h18" stroke="#8ba9ce" strokeWidth="3" strokeLinecap="round" />
        </>}
        {index === 2 && <>
          <circle cx="147" cy="116" r="37" stroke="#e2edfa" strokeWidth="13" /><circle cx="147" cy="116" r="37" stroke="#1769d2" strokeWidth="13" strokeDasharray="161 233" strokeLinecap="round" transform="rotate(-90 147 116)" />
          <path d="M133 115h29m-24 9h19" stroke="#8ba9ce" strokeWidth="4" strokeLinecap="round" />
          <rect x="207" y="102" width="80" height="63" rx="9" fill="#fff" stroke="#bfd5ed" /><path d="M222 117h48m-48 11h36" stroke="#bed4ef" strokeWidth="4" strokeLinecap="round" /><rect x="221" y="140" width="53" height="7" rx="3.5" fill="#e1edfc" /><rect x="221" y="140" width="35" height="7" rx="3.5" fill="#1769d2" />
        </>}
        {index === 3 && <>
          <path d="M69 139h174M69 112h174M69 85h174" stroke="#e1ebf8" /><path d="M70 139 99 111l28 11 28-37 30 17 29-25 29 12v66H70Z" fill="#e4f0ff" /><path d="m70 139 29-28 28 11 28-37 30 17 29-25 29 12" stroke="#1769d2" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="208" y="125" width="80" height="48" rx="8" fill="#fff" stroke="#bfd5ed" />{[0, 1, 2].map(n => <rect key={n} x={219 + n * 20} y="136" width="13" height="23" rx="3" fill={n === 1 ? "#1769d2" : "#c6ddfa"} />)}
        </>}
        {index === 4 && <>
          <path d="M73 75h174" stroke="#d6e4f5" strokeWidth="4" strokeLinecap="round" />
          {Array.from({ length: 21 }, (_, n) => <rect key={n} x={76 + n % 7 * 25} y={89 + Math.floor(n / 7) * 23} width="17" height="16" rx="4" fill={[3, 10, 17].includes(n) ? "#1769d2" : "#e7f0fc"} />)}
          <circle cx="256" cy="147" r="25" fill="#fff" stroke="#bfd5ed" /><rect x="241" y="132" width="30" height="30" rx="9" fill="#e4f5ee" /><path d="m248 147 6 6 10-12" stroke="#087c62" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>}
        {index === 5 && <>
          <rect x="73" y="72" width="94" height="112" rx="8" fill="#fdfaf3" stroke="#bcd2ed" /><rect x="85" y="86" width="43" height="5" rx="2.5" fill="#1769d2" /><path d="M85 103h68m-68 10h55" stroke="#bacfe9" strokeWidth="4" strokeLinecap="round" />
          {[0, 1, 2, 3].map(n => <rect key={n} x={85 + n % 2 * 35} y={129 + Math.floor(n / 2) * 20} width="28" height="14" rx="3" fill="#dce9f9" />)}
          <rect x="166" y="87" width="94" height="112" rx="8" fill="#0d1b2e" stroke="#3a5271" /><rect x="178" y="101" width="43" height="5" rx="2.5" fill="#f5b45a" /><path d="M178 118h68m-68 10h55" stroke="#6985a9" strokeWidth="4" strokeLinecap="round" />
          {[0, 1, 2, 3].map(n => <rect key={n} x={178 + n % 2 * 35} y={144 + Math.floor(n / 2) * 20} width="28" height="14" rx="3" fill="#233c5b" />)}
        </>}
      </svg>
      <span className="nre-feature-visual-badge"><HomeFeatureIcon index={index} className="h-5 w-5" /></span>
    </div>
  );
}
