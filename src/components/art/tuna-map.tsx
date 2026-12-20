import { useId } from "react";

/** Where each tuna cut comes from. The fish faces left. */
export function TunaMap({ className }: { className?: string }) {
  const clip = useId();
  const body = "M28 148C70 96 168 62 284 64C390 66 474 98 548 138C474 186 384 224 276 226C160 228 70 196 28 148Z";
  return (
    <svg viewBox="0 0 660 330" className={className} role="img" aria-label="A bluefin tuna with three cuts marked: akami along the back, chutoro below it, and otoro at the front of the belly.">
      <defs>
        <clipPath id={clip}>
          <path d={body} />
        </clipPath>
      </defs>
      <path d="M540 138C566 120 598 74 626 46C616 92 606 116 604 138C606 162 618 194 630 236C600 204 566 158 540 138Z" fill="#33262b" />
      <path d="M262 66C276 40 306 22 336 18C326 36 324 52 330 68Z" fill="#33262b" />
      <path d="M372 74C380 50 400 34 424 28C414 48 412 66 418 88Z" fill="#33262b" />
      <path d="M366 214C376 238 398 256 424 262C414 242 412 224 418 202Z" fill="#33262b" />
      <path d="M440 98l12 -14 4 20ZM466 107l12 -13 4 19ZM492 117l11 -12 4 18ZM440 187l12 14 4 -20ZM466 176l12 13 4 -19ZM492 164l11 12 4 -18Z" fill="#33262b" />
      <path d={body} fill="#4a3239" />
      <g clipPath={`url(#${clip})`}>
        <path d="M150 40H470L500 138C380 150 260 152 150 146Z" fill="#b21f38" />
        <path d="M150 146C260 152 380 150 500 138L440 240H300C260 200 200 176 150 172Z" fill="#dd6468" />
        <path d="M150 172C210 176 270 200 306 240H150Z" fill="#f2a5a1" />
        <path d="M168 176L190 240M190 180L214 240M212 186L238 240M234 194L260 240M254 204L280 240" stroke="#fff1ec" strokeWidth="5" />
        <path d="M150 146C260 152 380 150 500 138M150 172C210 176 270 200 306 240M150 40V240" stroke="#fffaf7" strokeWidth="4" fill="none" />
      </g>
      <path d="M140 120C128 136 128 160 142 178" stroke="#2b0a12" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="78" cy="136" r="8" fill="#fffaf7" />
      <circle cx="78" cy="136" r="4" fill="#2b0a12" />
      <path d="M178 160C206 168 226 182 236 200C210 200 186 186 172 170Z" fill="#33262b" />
      <g stroke="#2b0a12" strokeWidth="1.5" fill="none">
        <path d="M230 104V14" />
        <path d="M400 168L470 280" />
        <path d="M186 206V290" />
      </g>
      <g fill="#2b0a12" fontFamily="var(--font-display)" fontWeight="900" fontSize="30" style={{ fontStretch: "75%" }}>
        <text x="220" y="26" textAnchor="end">AKAMI, LEAN</text>
        <text x="480" y="300">CHUTORO, MEDIUM</text>
        <text x="186" y="318" textAnchor="middle">OTORO, FATTIEST</text>
      </g>
    </svg>
  );
}
