import { useEffect, useState } from 'react';
import { Button, Sheet, TextInput } from '@/ui/controls';
import { useT } from '@/i18n';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';
import { bytes, dateTime } from '@/lib/format';
import { folderPath } from './select';

/** Rename a document and edit the details used by search (composer, title, keywords). */
export function DocInfoSheet({ docId, onClose }: { docId: string | null; onClose: () => void }) {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const lib = useLibrary();
  const doc = lib.docs.find((d) => d.id === docId);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [composer, setComposer] = useState('');
  const [keywords, setKeywords] = useState('');
  useEffect(() => {
    if (!doc) return;
    setName(doc.name); setTitle(doc.title); setComposer(doc.composer); setKeywords(doc.keywords.join(', '));
  }, [docId]); // eslint-disable-line

  if (!doc) return null;
  const save = async () => {
    await lib.updateDoc(doc.id, {
      name: name.trim() || doc.name, title: title.trim(), composer: composer.trim(),
      keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
    });
    onClose();
  };
  const where = folderPath(lib.folders, doc.folderId).map((f) => f.name).join(' › ') || t('nav.library');
  const label = (s: string) => <div className="mt-3 mb-1 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{s}</div>;

  return (
    <Sheet open={!!docId} onClose={onClose} title={t('doc.info')} width={500}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={() => void save()}>{t('common.save')}</Button></>}>
      {label(t('doc.name'))}<TextInput value={name} onChange={setName} autoFocus label={t('doc.name')} />
      {label(t('doc.composer'))}<TextInput value={composer} onChange={setComposer} placeholder="Mozart" label={t('doc.composer')} />
      {label(t('doc.title'))}<TextInput value={title} onChange={setTitle} placeholder={t('doc.titlePlaceholder')} label={t('doc.title')} />
      {label(t('doc.keywords'))}<TextInput value={keywords} onChange={setKeywords} placeholder={t('doc.keywordsPlaceholder')} label={t('doc.keywords')} />
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13.5px]">
        <dt className="text-fg2">{t('doc.location')}</dt><dd className="truncate">{where}</dd>
        <dt className="text-fg2">{t('doc.pages')}</dt><dd>{doc.pageCount}</dd>
        <dt className="text-fg2">{t('doc.size')}</dt><dd>{bytes(doc.size)}</dd>
        <dt className="text-fg2">{t('doc.added')}</dt><dd>{dateTime(doc.createdAt, lang)}</dd>
        {doc.lastOpenedAt && <><dt className="text-fg2">{t('doc.opened')}</dt><dd>{dateTime(doc.lastOpenedAt, lang)}</dd></>}
      </dl>
    </Sheet>
  );
}
