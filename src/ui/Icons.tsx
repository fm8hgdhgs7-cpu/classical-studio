/** Minimal line icons (24 × 24, 1.7 stroke), in the spirit of SF Symbols. */
const P: Record<string, string> = {
  home: 'M3.5 10.5 12 4l8.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-6h-5.6v6H5a1.5 1.5 0 0 1-1.5-1.5z',
  library: 'M4 4.5h4v15H4zM9.5 4.5h4v15h-4zM15.2 5.6l3.8-1 3.6 13.9-3.8 1z',
  practice: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.6 2.2M9.5 2.8h5',
  search: 'M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6zM15.8 15.8 21 21',
  recent: 'M12 21a9 9 0 1 0-8.4-5.8M3 20.5v-5h5M12 7.5V12l3 2',
  star: 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
  settings: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.7a7.5 7.5 0 0 1-2.2 1.3l-.3 2h-3.6l-.3-2a7.5 7.5 0 0 1-2.2-1.3l-1.9.7-1.8-3.1 1.6-1.2a7.6 7.6 0 0 1 0-3l-1.6-1.2 1.8-3.1 1.9.7a7.5 7.5 0 0 1 2.2-1.3l.3-2h3.6l.3 2a7.5 7.5 0 0 1 2.2 1.3l1.9-.7 1.8 3.1-1.6 1.2a7.6 7.6 0 0 1 0 3z',
  folder: 'M3 7.2A2.2 2.2 0 0 1 5.2 5h4.1l2 2.2h7.5A2.2 2.2 0 0 1 21 9.4v8.4a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8z',
  folderPlus: 'M3 7.2A2.2 2.2 0 0 1 5.2 5h4.1l2 2.2h7.5A2.2 2.2 0 0 1 21 9.4v8.4a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8zM12 10.5v6M9 13.5h6',
  doc: 'M6.5 3h7.2L18 7.3V19.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3zM13.5 3v4.5H18',
  import: 'M12 3.5v11M7.5 10 12 14.5 16.5 10M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'm9 5 7 7-7 7',
  chevronDown: 'm5 9 7 7 7-7',
  ellipsis: 'M6 12h.01M12 12h.01M18 12h.01',
  pencil: 'M4 20l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19zM14 6.8l3.2 3.2',
  highlighter: 'm9 15-3.5 3.5H3l2.5-2.5M9 15l-2-2 8.6-8.6a1.9 1.9 0 0 1 2.7 0l.3.3a1.9 1.9 0 0 1 0 2.7L10 16zM12.5 19.5h8',
  eraser: 'm8.5 19.5-4-4a1.8 1.8 0 0 1 0-2.6l8.6-8.6a1.8 1.8 0 0 1 2.6 0l4 4a1.8 1.8 0 0 1 0 2.6L12.5 19.5zM8.5 19.5H20M9 9.5l5.5 5.5',
  undo: 'M9 14 4.5 9.5 9 5M5 9.5h9.5a5 5 0 0 1 0 10H11',
  redo: 'M15 14l4.5-4.5L15 5M19 9.5H9.5a5 5 0 0 0 0 10H13',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  list: 'M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01',
  sort: 'M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5',
  select: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.2l2.7 2.7L16 9.6',
  trash: 'M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l.8 12.6a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12.6M10 10.5v6M14 10.5v6',
  move: 'M3 7.2A2.2 2.2 0 0 1 5.2 5h4.1l2 2.2h7.5A2.2 2.2 0 0 1 21 9.4v8.4a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8zM9 13.5h6M12.5 11l2.5 2.5-2.5 2.5',
  duplicate: 'M8.5 8.5h10a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 7 19.5V10a1.5 1.5 0 0 1 1.5-1.5zM16.5 8.5v-3A1.5 1.5 0 0 0 15 4H5.5A1.5 1.5 0 0 0 4 5.5V15a1.5 1.5 0 0 0 1.5 1.5H7',
  share: 'M12 15V3.5M8 7.5l4-4 4 4M7 11H5.5A1.5 1.5 0 0 0 4 12.5v7A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H17',
  rename: 'M4 20l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5h.01',
  play: 'M7.5 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z',
  pause: 'M7 5h3.2v14H7zM13.8 5H17v14h-3.2z',
  stop: 'M6 6h12v12H6z',
  skip: 'M5.5 5.5v13l9-6.5zM18 5.5v13',
  drag: 'M5 9h14M5 15h14',
  sidebar: 'M4.5 4.5h15a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V6a1.5 1.5 0 0 1 1.5-1.5zM9.5 4.5v15',
  single: 'M7 3.5h10a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z',
  double: 'M3 5h8v14H3zM13 5h8v14h-8z',
  split: 'M7 3.5h10a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM3.5 12h17',
  metronome: 'M9.3 3.5h5.4L19 20.5H5zM12 15.5l5-8.5M7.5 16.5h9',
  tuner: 'M4 17a8 8 0 0 1 16 0M12 17l4-5.5M12 17h.01M6.4 11.5l1 .8M12 9v1.2M17.6 11.5l-1 .8',
  cloud: 'M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9a4.8 4.8 0 0 1-.5 9.5z',
  cloudOff: 'M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 1.6-3M11 5.1A6 6 0 0 1 18 9a4.8 4.8 0 0 1 2.4 8M4 4l16 16',
  sync: 'M19.5 9A8 8 0 0 0 5 7.5M4.5 15A8 8 0 0 0 19 16.5M19.5 4v5h-5M4.5 20v-5h5',
  warning: 'M12 4 21 19.5H3zM12 10v4.5M12 17.5h.01',
  page: 'M7 3.5h10a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM9 8h6M9 11.5h6M9 15h4',
  back: 'M15 5l-7 7 7 7',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4M9.5 2.8h5M19 6.5l1.5-1.5',
  coffee: 'M4.5 9h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16.5 10.5h1.2a2.3 2.3 0 0 1 0 4.6h-1.5M8 3.5v2.5M11.5 3.5v2.5',
  history: 'M12 21a9 9 0 1 0-8.4-5.8M3 20.5v-5h5M12 7.5V12l3 2',
  palette: 'M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-4 3.5h-1.6a1.7 1.7 0 0 0-1.2 2.9A1.6 1.6 0 0 1 12 21zM7.5 12h.01M9.5 8h.01M14.5 8h.01',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 12h17M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18z',
  keyboard: 'M3.5 6.5h17a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7.5 14h9',
  disk: 'M4 6.5C4 5 7.6 4 12 4s8 1 8 2.5v11C20 19 16.4 20 12 20s-8-1-8-2.5zM4 6.5C4 8 7.6 9 12 9s8-1 8-2.5M4 12c0 1.5 3.6 2.5 8 2.5s8-1 8-2.5',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  restore: 'M12 3.5v11M7.5 8 12 3.5 16.5 8M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3',
  dock: 'M3.5 5.5h17v13h-17zM3.5 14.5h17',
  hand: 'M8 13V5.8a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v7.5a7 7 0 0 1-7 7h-.5a6 6 0 0 1-5-2.7l-2-3.2a1.5 1.5 0 0 1 2.5-1.6L8 15',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 22, className, strokeWidth = 1.7, fill }: { name: IconName; size?: number; className?: string; strokeWidth?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'ellipsis' ? 3 : strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={P[name]} />
    </svg>
  );
}

/**
 * Classico logo: a white French horn (coiled tube, flared bell, mouthpipe) on solid turquoise.
 * Pure geometry, no gradients: legible from the Home Screen icon down to 20 px.
 */
export function HornMark({ size = 24, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" aria-hidden>
      <g transform="translate(2 1)" stroke={color} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="38" cy="46" r="21" strokeWidth="6.5" />
        <path d="M38 35 a11 11 0 1 1 -11 11" strokeWidth="4.5" />
        <path d="M23 31 L14 22" strokeWidth="5" />
        <path d="M9.5 25.5 L17.5 17.5" strokeWidth="4.5" />
        <path fill={color} stroke="none" d="M38 63.8 C 58 64, 74 60, 88 46 Q 94 67 88 88 C 74 75, 58 70.6, 38 70.6 Z" />
      </g>
    </svg>
  );
}

export function Logo({ size = 36, radius }: { size?: number; radius?: number }) {
  return (
    <div className="flex shrink-0 items-center justify-center" style={{ width: size, height: size, borderRadius: radius ?? size * 0.24, background: '#0e9fb3' }}>
      <HornMark size={size * 0.92} />
    </div>
  );
}
