export function FactoryIllustration() {
  return <svg className="factory-art" viewBox="0 0 360 226" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="top" x1="130" y1="40" x2="232" y2="128" gradientUnits="userSpaceOnUse"><stop stopColor="#92d7ff"/><stop offset=".48" stopColor="#408bff"/><stop offset="1" stopColor="#7366ff"/></linearGradient>
      <linearGradient id="left" x1="115" y1="82" x2="189" y2="185" gradientUnits="userSpaceOnUse"><stop stopColor="#337af1"/><stop offset="1" stopColor="#142e76"/></linearGradient>
      <linearGradient id="right" x1="185" y1="128" x2="253" y2="80" gradientUnits="userSpaceOnUse"><stop stopColor="#283d9a"/><stop offset="1" stopColor="#755bfc"/></linearGradient>
      <radialGradient id="halo"><stop stopColor="#406bff" stopOpacity=".42"/><stop offset="1" stopColor="#406bff" stopOpacity="0"/></radialGradient>
      <pattern id="grid" width="21" height="12" patternUnits="userSpaceOnUse"><path d="M0 6 10.5 0 21 6 10.5 12Z" stroke="#6585fa" strokeOpacity=".22" strokeWidth=".7"/></pattern>
    </defs>
    <ellipse cx="184" cy="137" rx="171" ry="89" fill="url(#halo)"/>
    <path d="M22 145 180 58 338 145 180 222Z" fill="url(#grid)"/>
    <g stroke="#6686ff" strokeOpacity=".45" strokeWidth="1"><path d="M36 141 180 62 324 141 180 216Z"/><path d="M61 141 180 76 299 141 180 204Z"/><path d="M87 141 180 89 273 141 180 191Z"/></g>
    <path d="M109 145 180 105 251 145 180 185Z" fill="#203777" stroke="#739bff"/>
    <path d="M109 145 180 185 180 194 109 154Z" fill="#192a62" stroke="#466bd4"/>
    <path d="M180 185 251 145 251 154 180 194Z" fill="#242d78" stroke="#6d65df"/>
    <path d="M124 85 180 54 236 85 180 117Z" fill="url(#top)" stroke="#a6c8ff" strokeWidth="1.4"/>
    <path d="M124 85 180 117 180 160 124 128Z" fill="url(#left)" stroke="#6ca6ff" strokeWidth="1.4"/>
    <path d="M180 117 236 85 236 128 180 160Z" fill="url(#right)" stroke="#9486ff" strokeWidth="1.4"/>
    <path d="M135 86 180 61 225 86 180 111Z M146 86 180 67 214 86 180 105Z" stroke="#c6e8ff" strokeOpacity=".75"/>
    <g stroke="#8abaff" strokeOpacity=".5"><path d="M132 100 172 123 172 145 132 122Z M139 105 165 120 M139 112 159 123 M139 119 151 126"/></g>
    <g stroke="#b4a4ff" strokeOpacity=".55"><path d="M188 124 228 101 228 123 188 146Z M195 128 220 114 M195 135 213 125"/></g>
    <g fill="#90b8ff"><circle cx="60" cy="120" r="2.5"/><circle cx="290" cy="112" r="2"/><circle cx="107" cy="169" r="2"/><circle cx="253" cy="171" r="2"/></g>
    <g stroke="#88a8ff" strokeOpacity=".6"><path d="M60 120 88 104 104 113 M290 112 273 103 254 114 M91 64v12m-6-6h12M267 51v10m-5-5h10"/></g>
  </svg>;
}