import { useEffect, useState } from 'react';
import { Button, Sheet, TextInput, cx } from '@/ui/controls';
import { useT, type TKey } from '@/i18n';
import { useLibrary } from '@/store/library';
import type { FolderColor } from '@/lib/types';

export const FOLDER_COLORS: Record<FolderColor, string> = {
  lightblue: '#7fd3df',
  turquoise: '#16a7ba',
  darkblue: '#2d5d9f',
  purple: '#8a64d2',
  green: '#3cb479',
  yellow: '#efc12f',
  orange: '#ef8a3d',
  red: '#e0565b',
  grey: '#9aa3a8',
};
export const COLOR_KEYS = Object.keys(FOLDER_COLORS) as FolderColor[];

const EMOJI: { key: TKey; list: string[] }[] = [
  { key: 'emoji.music', list: ['🎼', '🎵', '🎶', '🎻', '🎺', '🎷', '🪈', '🎹', '🥁', '🎸', '🪕', '🪗', '🎤', '🎧', '📯', '🔔'] },
  { key: 'emoji.study', list: ['📚', '📖', '📝', '✏️', '📌', '📎', '🗂️', '📁', '🎯', '⏱️', '📅', '🎓', '🏆', '🥇', '💡', '🔖'] },
  { key: 'emoji.symbols', list: ['⭐️', '❤️', '🔥', '✨', '✅', '❗️', '💎', '🌟', '🎁', '🎉', '🎭', '🏛️', '⛪️', '🎪', '🌍', '🚀'] },
  { key: 'emoji.nature', list: ['🌿', '🌸', '🌻', '🍀', '🌙', '☀️', '🌊', '❄️', '🍂', '🌈', '🐦', '🦋', '🌹', '🌳', '⛰️', '🌅'] },
  { key: 'emoji.faces', list: ['😀', '😊', '😎', '🤓', '🥳', '😌', '🤩', '🧐', '😴', '💪', '👏', '🙏', '👀', '🎩', '👑', '🫶'] },
  { key: 'emoji.flags', list: ['🇮🇹', '🇬🇧', '🇺🇸', '🇩🇪', '🇫🇷', '🇦🇹', '🇪🇸', '🇨🇭', '🇳🇱', '🇧🇪', '🇵🇱', '🇨🇿', '🇭🇺', '🇷🇺', '🇯🇵', '🇧🇷'] },
];

/** First grapheme of a string (an emoji typed with the iPad emoji keyboard). */
const firstGrapheme = (s: string) => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) for (const g of new Seg(undefined, { granularity: 'grapheme' }).segment(s.trim())) return g.segment;
  return [...s.trim()][0] ?? '';
};

export function FolderIcon({ color, emoji, size = 64 }: { color: FolderColor; emoji?: string | null; size?: number }) {
  const c = FOLDER_COLORS[color];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size * 0.8 }}>
      <svg viewBox="0 0 80 64" width={size} height={size * 0.8} aria-hidden>
        <path d="M4 10a6 6 0 0 1 6-6h18l7 7h35a6 6 0 0 1 6 6v3H4z" fill={c} opacity=".7" />
        <rect x="4" y="16" width="72" height="44" rx="7" fill={c} />
        <rect x="4" y="16" width="72" height="1.2" fill="#fff" opacity=".35" />
      </svg>
      {emoji && <span className="absolute inset-x-0 bottom-[8%] text-center leading-none" style={{ fontSize: size * 0.34 }}>{emoji}</span>}
    </div>
  );
}

export function EmojiPicker({ value, onChange }: { value: string | null; onChange: (e: string | null) => void }) {
  const t = useT();
  const [cat, setCat] = useState(0);
  const [custom, setCustom] = useState('');
  return (
    <div>
      <div className="no-scrollbar scroll-x mb-2 flex gap-1">
        {EMOJI.map((c, i) => (
          <button key={c.key} type="button" onClick={() => setCat(i)} className={cx('press h-8 shrink-0 rounded-full px-3 text-[13px] font-medium', i === cat ? 'bg-accent-soft text-accent' : 'text-fg2')}>{t(c.key)}</button>
        ))}
      </div>
      <div className="grid grid-cols-8 gap-1">
        <button type="button" onClick={() => onChange(null)} aria-label={t('folder.noEmoji')} title={t('folder.noEmoji')}
          className={cx('press flex h-10 items-center justify-center rounded-[10px] text-[12px] text-fg2', value == null ? 'bg-accent-soft ring-2 ring-accent' : 'bg-fill')}>∅</button>
        {EMOJI[cat].list.map((e) => (
          <button key={e} type="button" onClick={() => onChange(e)} className={cx('press flex h-10 items-center justify-center rounded-[10px] text-[22px]', value === e ? 'bg-accent-soft ring-2 ring-accent' : 'hover:bg-fill')}>{e}</button>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <TextInput value={custom} onChange={(v) => { setCustom(v); const g = firstGrapheme(v); if (g && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) onChange(g); }} placeholder={t('folder.anyEmoji')} />
      </div>
    </div>
  );
}

/** Create or edit a folder: name, colour, emoji. */
export function FolderSheet({ open, folderId, parentId, onClose }: { open: boolean; folderId?: string | null; parentId?: string | null; onClose: () => void }) {
  const t = useT();
  const lib = useLibrary();
  const existing = folderId ? lib.folders.find((f) => f.id === folderId) : undefined;
  const [name, setName] = useState('');
  const [color, setColor] = useState<FolderColor>('lightblue');
  const [emoji, setEmoji] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(existing?.name ?? '');
    setColor(existing?.color ?? 'lightblue');
    setEmoji(existing?.emoji ?? null);
  }, [open, existing?.id]); // eslint-disable-line

  const save = async () => {
    if (!name.trim()) return;
    if (existing) await lib.updateFolder(existing.id, { name: name.trim(), color, emoji });
    else await lib.createFolder({ name, parentId: parentId ?? null, color, emoji });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={existing ? t('folder.edit') : t('folder.new')} width={500}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!name.trim()} onClick={() => void save()}>{existing ? t('common.save') : t('common.create')}</Button></>}>
      <div className="mb-4 flex items-center gap-4">
        <FolderIcon color={color} emoji={emoji} size={72} />
        <TextInput value={name} onChange={setName} placeholder={t('folder.namePlaceholder')} autoFocus onEnter={() => void save()} label={t('folder.name')} />
      </div>
      <div className="mb-1.5 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('folder.color')}</div>
      <div className="mb-5 flex flex-wrap gap-2.5">
        {COLOR_KEYS.map((c) => (
          <button key={c} type="button" onClick={() => setColor(c)} aria-label={t(`fcolor.${c}`)} title={t(`fcolor.${c}`)}
            className={cx('press h-9 w-9 rounded-full', color === c && 'ring-[3px] ring-accent ring-offset-2 ring-offset-[var(--glass-strong)]')} style={{ background: FOLDER_COLORS[c] }} />
        ))}
      </div>
      <div className="mb-1.5 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('folder.emoji')}</div>
      <EmojiPicker value={emoji} onChange={setEmoji} />
    </Sheet>
  );
}
