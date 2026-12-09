/* Original illustrated person with a headset. Static: only the eyes blink (CSS). */
const VIEW_BOX = {
  portrait: "14 26 172 172",
  face: "44 34 112 112",
};

export default function AssistantCharacter({ variant }) {
  return (
    <svg className="afm-mascot" viewBox={VIEW_BOX[variant]} xmlns="http://www.w3.org/2000/svg">
      {/* shoulders, blazer, shirt */}
      <path d="M22 204 C22 164 56 148 100 148 C144 148 178 164 178 204 Z" fill="#1B6A96" />
      <path d="M82 146 L100 178 L118 146 Z" fill="#fff" />
      <path d="M82 146 L100 178 L88 190 L66 154 Z" fill="#134E70" />
      <path d="M118 146 L100 178 L112 190 L134 154 Z" fill="#134E70" />
      {/* hair behind, neck */}
      <path d="M47 92 C44 36 156 36 153 92 L156 138 C152 152 134 152 132 138 L132 96 L68 96 L68 138 C66 152 48 152 44 138 Z" fill="#2F2420" />
      <path d="M86 118 h28 v26 c0 12 -28 12 -28 0 Z" fill="#E0A27C" />
      {/* ears, face */}
      <ellipse cx="61" cy="94" rx="6" ry="9" fill="#EBB08A" />
      <ellipse cx="139" cy="94" rx="6" ry="9" fill="#EBB08A" />
      <path d="M60 86 C60 56 78 44 100 44 C122 44 140 56 140 86 C140 116 122 136 100 136 C78 136 60 116 60 86 Z" fill="#F1BC98" />
      {/* fringe */}
      <path d="M58 88 C52 52 78 36 102 38 C130 38 148 56 142 90 C136 72 124 60 104 58 C90 72 72 76 58 88 Z" fill="#2F2420" />
      {/* brows, eyes */}
      <path d="M71 80 Q80 75 89 79" fill="none" stroke="#2F2420" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M111 79 Q120 75 129 80" fill="none" stroke="#2F2420" strokeWidth="2.8" strokeLinecap="round" />
      <g className="afm-eyes">
        <ellipse cx="80" cy="92" rx="7.5" ry="6.5" fill="#fff" />
        <ellipse cx="120" cy="92" rx="7.5" ry="6.5" fill="#fff" />
        <circle cx="80.5" cy="92.5" r="4.4" fill="#3A2A22" />
        <circle cx="120.5" cy="92.5" r="4.4" fill="#3A2A22" />
        <circle cx="82" cy="90.8" r="1.5" fill="#fff" />
        <circle cx="122" cy="90.8" r="1.5" fill="#fff" />
      </g>
      <circle cx="71" cy="106" r="7" fill="#F08F8F" opacity=".32" />
      <circle cx="129" cy="106" r="7" fill="#F08F8F" opacity=".32" />
      <path d="M100 95 Q96.5 106 101 108" fill="none" stroke="#D9956E" strokeWidth="2.2" strokeLinecap="round" />
      {/* mouth */}
      <path d="M88 117 Q100 127 112 117" fill="none" stroke="#B4505C" strokeWidth="3.2" strokeLinecap="round" />
      {/* headset */}
      <path d="M55 92 C50 28 150 28 145 92" fill="none" stroke="#22313A" strokeWidth="5.5" strokeLinecap="round" />
      <rect x="47" y="82" width="14" height="27" rx="7" fill="#22313A" />
      <rect x="139" y="82" width="14" height="27" rx="7" fill="#22313A" />
      <path d="M54 108 Q55 130 80 131" fill="none" stroke="#22313A" strokeWidth="3.4" strokeLinecap="round" />
      <rect x="78" y="126.5" width="13" height="9" rx="4.5" fill="#22313A" />
    </svg>
  );
}
