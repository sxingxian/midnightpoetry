// Superior Niko's mark: the orb and its ring. The same drawing as public/icon.svg and public/tab.svg.
// While Niko thinks, a light runs along the ring and passes behind the orb. The mark itself never turns.
import { useId } from 'react';

const RING = 'M25 38.2A46 14 0 0 0 4 50A46 14 0 0 0 96 50A46 14 0 0 0 75 38.2';

export function Mark() {
  const id = 'mk' + useId().replace(/\W/g, '');
  return (
    <svg className="sn-mark" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'g'} x1="8" y1="14" x2="92" y2="86" gradientUnits="userSpaceOnUse"><stop stopColor="#7fe3ff" /><stop offset=".38" stopColor="#8b7bff" /><stop offset=".7" stopColor="#ff82cc" /><stop offset="1" stopColor="#ffc391" /></linearGradient>
        <radialGradient id={id + 'o'} cx="38" cy="36" r="34" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" /><stop offset=".35" stopColor="#bfe9ff" /><stop offset=".75" stopColor="#8b7bff" /><stop offset="1" stopColor="#ff82cc" /></radialGradient>
        <mask id={id + 'm'} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><path fill="#fff" d="M0 0h100v100H0z" /><path className="sn-ring" d="M4 50A46 14 0 0 0 96 50" fill="none" stroke="#000" strokeWidth="15" /></mask>
      </defs>
      <path className="sn-ring" d={RING} fill="none" strokeWidth="6.5" strokeLinecap="round" stroke={`url(#${id}g)`} />
      <g className="sn-glint" fill="none" stroke="#fff"><path className="sn-ring" d={RING} pathLength={100} /><path className="sn-ring" d={RING} pathLength={100} /><path className="sn-ring" d={RING} pathLength={100} /></g>
      <circle cx="50" cy="50" r="27" fill={`url(#${id}o)`} mask={`url(#${id}m)`} />
    </svg>
  );
}
