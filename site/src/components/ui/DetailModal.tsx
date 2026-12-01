/**
 * The Atlas's detail modal (docs/site.md, Detail modals): a native
 * `<dialog>` over the live Atlas showing one plant or project. The header
 * draws at once from the index record; the body waits for the full entry,
 * fetched on demand and cached (site/src/lib/detail.ts), with a skeleton
 * while it loads and a retry and the standalone page when it fails.
 *
 * Focus moves to the entry's heading on open and on each cross-entry step,
 * Tab stays inside, and on close focus goes back to what opened it. Escape,
 * a click on the backdrop, and *Close* all call `onClose`, which the Atlas
 * turns into a step back in history, so the modal never closes itself.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { entryUrl } from '../../../../lib/site';
import type { Entry, IndexRecord } from '../../../../lib/types';
import type { EntryLoader } from '../../lib/detail';
import { label } from '../../lib/vocab';
import { FormBadge } from './Badge';
import { PlantName } from './PlantName';
import './detail-modal.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

type Load<T> = { status: 'loading' } | { status: 'ready'; entry: T } | { status: 'error'; message: string };

/** The full entry for a key: at once when cached, else loading, then ready or failed; `retry` loads again. */
export function useEntry<T>(loader: EntryLoader<T>, key: string): [Load<T>, () => void] {
  const initial = (): Load<T> => {
    const entry = loader.peek(key);
    return entry ? { status: 'ready', entry } : { status: 'loading' };
  };
  const [load, setLoad] = useState<Load<T>>(initial);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const entry = loader.peek(key);
    if (entry) {
      setLoad({ status: 'ready', entry });
      return;
    }
    setLoad({ status: 'loading' });
    loader.load(key).then(
      (e) => live && setLoad({ status: 'ready', entry: e }),
      (err: Error) => live && setLoad({ status: 'error', message: err.message }),
    );
    return () => {
      live = false;
    };
  }, [loader, key, attempt]);
  return [load, () => setAttempt((n) => n + 1)];
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

/** The sticky header's title: a plant's common name over its styled botanical name, or a project's name over its place. */
function Title({ detailKey, record }: { detailKey: string; record?: IndexRecord }) {
  const type = detailKey.split('/')[0];
  if (!record) return <span class="detail-title-main">{detailKey.split('/')[1]}</span>;
  if (type === 'plant') {
    const common = str(record.card.commonName);
    return (
      <>
        {common && <span class="detail-title-main">{common}</span>}
        <span class={common ? 'detail-title-sub' : 'detail-title-main'}>
          <PlantName parts={record.nameParts} fallback={record.name} />
        </span>
      </>
    );
  }
  const place = str(record.card.place);
  return (
    <>
      <span class="detail-title-main">{record.name}</span>
      {place && <span class="detail-title-sub">{place}</span>}
    </>
  );
}

/** The type or form accent beside the title. */
function Accent({ detailKey, record }: { detailKey: string; record?: IndexRecord }) {
  const form = str(record?.card.form);
  if (detailKey.startsWith('plant/')) return form ? <FormBadge form={form} /> : null;
  const type = str(record?.card.projectType);
  if (!type) return null;
  const proposed = record?.card.status === 'proposed';
  return (
    <span class="detail-accent" data-project-type={type}>
      <span class={proposed ? 'atlas-type-dot atlas-type-dot-proposed' : 'atlas-type-dot'} aria-hidden="true" />
      {label('projectType', type)}
      {proposed && ' (proposed)'}
    </span>
  );
}

function Skeleton() {
  return (
    <div class="detail-skeleton" aria-busy="true">
      <p class="visually-hidden">Loading details…</p>
      <span class="detail-skeleton-line" />
      <span class="detail-skeleton-line" />
      <span class="detail-skeleton-line detail-skeleton-short" />
    </div>
  );
}

export interface DetailModalProps<T = Entry> {
  /** The entry shown, `plant/<id>` or `project/<id>`. */
  detailKey: string;
  /** Its index record, for the header before the entry loads. */
  record?: IndexRecord;
  loader: EntryLoader<T>;
  onClose: () => void;
  /** After a step inside the modal, the entry it came from: a Back link at the body's top returns to it. */
  back?: { name: string; onBack: () => void };
  /** Where focus goes when the modal closes: the row, link, or control that opened it. */
  returnFocus?: () => HTMLElement | null | undefined;
  /** The body, once the full entry has loaded. */
  children: (entry: T) => ComponentChildren;
}

export function DetailModal<T = Entry>({ detailKey, record, loader, onClose, back, returnFocus, children }: DetailModalProps<T>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const restore = useRef(returnFocus);
  restore.current = returnFocus;
  const [load, retry] = useEntry(loader, detailKey);
  const href = record?.url ?? entryUrl(detailKey);
  const titleId = 'detail-modal-title';

  useEffect(() => {
    const d = dialog.current!;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    // Escape closes through the Atlas, so the dialog never closes on its own. The dialog's own
    // `cancel` (Escape while focus is outside its content, as after a clicked control unmounts) closes it too.
    const cancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    d.addEventListener('cancel', cancel);
    return () => {
      d.removeEventListener('cancel', cancel);
      if (typeof d.close === 'function' && d.open) d.close();
      const target = restore.current?.();
      if (target?.isConnected) target.focus();
    };
  }, []);

  // A new entry, opened or stepped to inside the modal, starts at its top with focus on its heading.
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    heading.current?.focus();
  }, [detailKey]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close.current();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...dialog.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden]'));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const inside = active instanceof Node && dialog.current!.contains(active);
    if (e.shiftKey && (active === first || active === heading.current || !inside)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !inside)) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <dialog
      ref={dialog}
      class="detail-modal"
      aria-labelledby={titleId}
      aria-modal="true"
      data-type={detailKey.split('/')[0]}
      onKeyDown={onKeyDown}
      // A click on the backdrop lands on the dialog itself; the sheet inside covers the rest.
      onClick={(e) => {
        if (e.target === dialog.current) close.current();
      }}
    >
      <div class="detail-sheet">
        <header class="detail-head">
          <h2 id={titleId} class="detail-title" ref={heading} tabIndex={-1}>
            <Title detailKey={detailKey} record={record} />
          </h2>
          <Accent detailKey={detailKey} record={record} />
          <div class="detail-head-actions">
            <a class="detail-open" href={href} target="_blank" rel="noopener">
              Open in new tab
            </a>
            <button type="button" class="detail-close" aria-label="Close" onClick={() => close.current()}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </header>
        <div class="detail-body" ref={body}>
          {back && (
            <nav class="detail-breadcrumb" aria-label="Breadcrumb">
              <button type="button" class="detail-back link-button" onClick={back.onBack}>
                <span aria-hidden="true">← </span>Back to {back.name}
              </button>
            </nav>
          )}
          {load.status === 'loading' && <Skeleton />}
          {load.status === 'error' && (
            <div class="detail-error" role="alert">
              <p>{load.message} Check the connection and try again, or open the full page.</p>
              <div class="detail-error-actions">
                <button type="button" class="detail-retry" onClick={retry}>
                  Retry
                </button>
                <a href={href}>Open the full page</a>
              </div>
            </div>
          )}
          {load.status === 'ready' && children(load.entry)}
        </div>
      </div>
    </dialog>
  );
}
