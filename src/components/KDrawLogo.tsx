import React from 'react';

interface KDrawLogoProps {
  size?: number;
  className?: string;
}

export const KDrawLogo: React.FC<KDrawLogoProps> = ({size = 32, className = ''}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="kdrawObsidianBg" x1="48" y1="32" x2="464" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#212734" />
          <stop offset="55%" stopColor="#12161E" />
          <stop offset="100%" stopColor="#090B0E" />
        </linearGradient>
        <linearGradient id="kdrawFrameBorder" x1="32" y1="32" x2="480" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E4A1" stopOpacity="0.9" />
          <stop offset="45%" stopColor="#D4AF37" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#7A5B12" stopOpacity="0.75" />
        </linearGradient>
        <linearGradient id="kdrawRibbonPrimary" x1="112" y1="96" x2="396" y2="416" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF2BD" />
          <stop offset="28%" stopColor="#E5C158" />
          <stop offset="62%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#9A7214" />
        </linearGradient>
        <linearGradient id="kdrawRibbonSweep" x1="150" y1="360" x2="410" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B08218" />
          <stop offset="40%" stopColor="#F5DC86" />
          <stop offset="70%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#FFF5CC" />
        </linearGradient>
        <radialGradient id="kdrawEmberSpark" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF7D6" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D4AF37" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="20" y="20" width="472" height="472" rx="108" fill="url(#kdrawObsidianBg)" />
      <rect x="23" y="23" width="466" height="466" rx="105" stroke="url(#kdrawFrameBorder)" strokeWidth="8" />
      <circle cx="256" cy="256" r="168" stroke="#D4AF37" strokeOpacity="0.2" strokeWidth="2.5" strokeDasharray="10 12" />

      <path
        d="M144 122 C144 112 152 106 164 106 L186 106 C194 106 198 112 198 122 L198 390 C198 400 192 406 182 406 L158 406 C148 406 144 400 144 390 Z"
        fill="url(#kdrawRibbonPrimary)"
      />
      <path
        d="M174 268 C206 232 254 186 336 118 C348 108 364 108 372 118 L382 132 C389 142 384 156 372 166 C296 226 244 264 202 308 C186 324 164 316 162 296 C160 284 166 276 174 268 Z"
        fill="url(#kdrawRibbonSweep)"
      />
      <path
        d="M214 258 C242 238 268 250 296 286 C322 320 348 356 382 388 C391 396 388 408 376 410 L344 410 C332 410 324 404 316 394 C284 352 254 310 218 282 C207 274 205 264 214 258 Z"
        fill="url(#kdrawRibbonPrimary)"
      />

      <path d="M168 120 L168 386" stroke="#FFF7D6" strokeOpacity="0.55" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M204 274 C248 232 298 188 358 136" stroke="#FFF7D6" strokeOpacity="0.65" strokeWidth="4" strokeLinecap="round" />

      <circle cx="386" cy="126" r="28" fill="url(#kdrawEmberSpark)" />
      <path d="M386 106 L390 122 L406 126 L390 130 L386 146 L382 130 L366 126 L382 122 Z" fill="#FFF7D6" />
      <circle cx="132" cy="146" r="14" fill="url(#kdrawEmberSpark)" />
      <circle cx="132" cy="146" r="4.5" fill="#FFF3C4" />
      <circle cx="372" cy="396" r="16" fill="url(#kdrawEmberSpark)" />
      <circle cx="372" cy="396" r="5" fill="#FDE68A" />
    </svg>
  );
};
