const ICONS = {
  bot: `<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><path d="M2 14h2M20 14h2"/><circle cx="9" cy="14" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="14" r="1.2" fill="currentColor" stroke="none"/><path d="M9 17h6"/>`,
  globe: `<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>`,
  user: `<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>`,
  undo: `<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>`,
  hint: `<path d="M9 18h6"/><path d="M10 22h4"/><path d="M8.5 15.5A6 6 0 1 1 15.5 15.5c-.8.7-1.2 1.4-1.4 2.5h-4.2c-.2-1.1-.6-1.8-1.4-2.5z"/>`,
  flip: `<path d="M7 4 3 8l4 4"/><path d="M3 8h12a5 5 0 0 1 5 5"/><path d="m17 20 4-4-4-4"/><path d="M21 16H9a5 5 0 0 1-5-5"/>`,
  draw: `<path d="M4 9h14"/><path d="m15 6 3 3-3 3"/><path d="M20 15H6"/><path d="m9 12-3 3 3 3"/>`,
  flag: `<path d="M5 21V4"/><path d="M5 4c4-2 8 2 14 0v10c-6 2-10-2-14 0"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  rematch: `<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>`,
  users: `<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.4 2.9-6 6.5-6s6.5 2.6 6.5 6"/><path d="M16 5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5c2 .8 3.5 2.7 3.5 5.5"/>`,
  copy: `<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`,
  share: `<path d="M12 16V3"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>`,
  download: `<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>`,
  soundOn: `<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>`,
  soundOff: `<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 6 6M22 9l-6 6"/>`,
  help: `<circle cx="12" cy="12" r="9"/><path d="M9.2 9a3 3 0 1 1 5.3 1.9c-.9.7-1.8 1.3-1.8 2.6"/><circle cx="12" cy="17.2" r=".8" fill="currentColor" stroke="none"/>`,
  install: `<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 19h4"/><path d="M12 10v4"/><path d="m10 12 2 2 2-2"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18"/>`,
  check: `<path d="m4 12 5 5L20 6"/>`,
  info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.5" r=".9" fill="currentColor" stroke="none"/>`,
  wifi: `<path d="M2 8.5a15 15 0 0 1 20 0"/><path d="M5 12a10.5 10.5 0 0 1 14 0"/><path d="M8.5 15.5a5.5 5.5 0 0 1 7 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>`,
  trophy: `<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4"/><path d="M17 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4"/><path d="M8 21h8"/><path d="M9 17h6v4H9z"/>`,
  login: `<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>`,
  sparkles: `<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  home: `<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>`,
  arrowLeft: `<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>`,
  crown: `<path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 11H5z"/><path d="M6 21h12"/>`,
  swords: `<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="M14.5 6H21v6.5"/><path d="M9.5 1H3v6.5l11.5 10"/><path d="m5 14 4 4"/><path d="m19 21 2-2"/>`,
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 18, className = 'icon'): string {
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
}
