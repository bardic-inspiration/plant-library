/**
 * The Reference palette section of the Atlas Filters rail
 * (`docs/site.md#reference-palette-control`): a sentence-style block that
 * picks the reference (a saved standard, a project's list, the selected
 * species, or an imported CSV schedule), the match mode, the threshold (a
 * number from 1 to 100 with 25/50/75/100% presets), and *Include cultivars &
 * varieties*. Every change is a new query (`withPaletteSettings`), so the
 * URL holds it all.
 */
import { useMemo, useState } from 'preact/hooks';
import type { AtlasQuery } from '../../../../lib/atlas-query';
import { recordNameIndex } from '../../../../lib/export';
import {
  DEFAULT_PALETTE_MIN,
  DEFAULT_PALETTE_MODE,
  PALETTE_MIN_PRESETS,
  PALETTE_MODE_LABELS,
  PALETTE_MODES,
  paletteFromCsv,
  paletteSettings,
  parsePaletteMin,
  resolveReferencePalette,
  withPaletteSettings,
  type PaletteMode,
  type PaletteSettings,
  type ReferencePalette,
} from '../../../../lib/palette-match';
import type { IndexRecord, LibraryIndex } from '../../../../lib/types';

export interface AtlasPalettePickerProps {
  index: LibraryIndex;
  query: AtlasQuery;
  /** The active palette as the query resolved it (`result.palette.reference`). */
  reference?: ReferencePalette;
  onQueryChange: (next: AtlasQuery) => void;
  idPrefix?: string;
}

const NONE = '';

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

export function AtlasPalettePicker({ index, query, reference, onQueryChange, idPrefix = 'atlas' }: AtlasPalettePickerProps) {
  const id = (s: string) => `${idPrefix}-palette-${s}`;
  const settings = paletteSettings(query.extra);
  const [draftMin, setDraftMin] = useState<string | undefined>(undefined);
  const [csvNote, setCsvNote] = useState('');

  // The saved standards, each with its count of library species, and the projects for an ad hoc palette.
  const { standards, projects, names } = useMemo(() => {
    const byKey = new Map(index.records.map((r) => [r.key, r]));
    const plants = new Map(index.records.filter((r) => r.type === 'plant').map((r) => [r.key, r]));
    const count = (r: IndexRecord) =>
      resolveReferencePalette({ ref: r.key, min: DEFAULT_PALETTE_MIN, mode: DEFAULT_PALETTE_MODE, cultivars: false }, byKey, plants, []).species.length;
    const byName = (a: IndexRecord, b: IndexRecord) => a.name.localeCompare(b.name);
    return {
      standards: index.records.filter((r) => r.type === 'palette').sort(byName).map((r) => ({ key: r.key, name: r.name, species: count(r) })),
      projects: index.records.filter((r) => r.type === 'project').sort(byName),
      names: recordNameIndex(index.records),
    };
  }, [index]);

  const set = (next: PaletteSettings | null, species?: string[]) =>
    onQueryChange({ ...query, ...(species ? { species } : {}), extra: withPaletteSettings(query.extra, next) });
  const change = (part: Partial<PaletteSettings>) => {
    if (settings) set({ ...settings, ...part });
  };
  const pick = (ref: string) => {
    setCsvNote('');
    setDraftMin(undefined);
    if (ref === NONE) return set(null);
    set({ ref, min: settings?.min ?? DEFAULT_PALETTE_MIN, mode: settings?.mode ?? DEFAULT_PALETTE_MODE, cultivars: settings?.cultivars ?? false });
  };
  // Reads the input itself, so Enter right after typing commits what was typed.
  const commitMin = (value: string) => {
    const min = parsePaletteMin(value);
    setDraftMin(undefined);
    if (min !== null && settings && min !== settings.min) change({ min });
  };
  const importCsv = async (file: File | undefined) => {
    if (!file) return;
    const read = paletteFromCsv(await file.text(), names);
    if (read.error) return setCsvNote(read.error);
    if (!read.species.length) return setCsvNote(`No name in ${file.name} is in the library, so it can't serve as a palette.`);
    const left = read.unsourced ? `; ${plural(read.unsourced, 'name', 'names')} not in the library left out` : '';
    setCsvNote(`Imported ${plural(read.species.length, 'species', 'species')} from ${file.name}${left}. They are the selected species and serve as the palette.`);
    set({ ref: 'custom', min: settings?.min ?? DEFAULT_PALETTE_MIN, mode: settings?.mode ?? DEFAULT_PALETTE_MODE, cultivars: settings?.cultivars ?? false }, read.species);
  };

  const ref = settings?.ref ?? NONE;
  const nSelected = new Set(query.species).size;
  return (
    <div class="atlas-palette">
      <div class="atlas-palette-row">
        <label for={id('ref')}>Reference palette</label>
        <select id={id('ref')} value={ref} onChange={(e) => pick((e.currentTarget as HTMLSelectElement).value)}>
          <option value={NONE}>None</option>
          <optgroup label="Saved standards">
            {standards.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name} ({s.species})
              </option>
            ))}
          </optgroup>
          <optgroup label="Ad hoc">
            <option value="custom" disabled={nSelected === 0 && ref !== 'custom'}>
              Selected species ({nSelected})
            </option>
          </optgroup>
          <optgroup label="A project's plant list">
            {projects.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      {settings && (
        <>
          <div class="atlas-palette-row">
            <label for={id('mode')}>Match</label>
            <div class="atlas-palette-match">
              <select id={id('mode')} value={settings.mode} onChange={(e) => change({ mode: (e.currentTarget as HTMLSelectElement).value as PaletteMode })}>
                {PALETTE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {PALETTE_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
              <span class="atlas-palette-min">
                <input
                  id={id('min')}
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  inputMode="numeric"
                  aria-label="Threshold, percent"
                  value={draftMin ?? String(settings.min)}
                  onInput={(e) => setDraftMin((e.currentTarget as HTMLInputElement).value)}
                  onBlur={(e) => commitMin((e.currentTarget as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitMin((e.currentTarget as HTMLInputElement).value);
                    }
                  }}
                />
                <span aria-hidden="true">%</span>
              </span>
            </div>
          </div>
          <div class="atlas-palette-presets" role="group" aria-label="Threshold presets">
            {PALETTE_MIN_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                class="atlas-palette-preset"
                aria-pressed={settings.min === n}
                onClick={() => {
                  setDraftMin(undefined);
                  change({ min: n });
                }}
              >
                {n}%
              </button>
            ))}
          </div>
          <label class="atlas-palette-cultivars">
            <input type="checkbox" checked={settings.cultivars} onChange={(e) => change({ cultivars: (e.currentTarget as HTMLInputElement).checked })} />
            Include cultivars &amp; varieties
          </label>
          {reference && <PaletteNote reference={reference} />}
        </>
      )}
      <div class="atlas-palette-csv">
        <label for={id('csv')}>Or import a CSV schedule as the palette</label>
        <input id={id('csv')} type="file" accept=".csv,text/csv" onChange={(e) => void importCsv((e.currentTarget as HTMLInputElement).files?.[0])} />
        <p class="muted">A file with a "Botanical name" column, as a project's Schedule as CSV writes it. Its species replace the selected species.</p>
        {csvNote && (
          <p class="atlas-palette-note" role="status">
            {csvNote}
          </p>
        )}
      </div>
    </div>
  );
}

/** What the active palette resolved to: its species, the names left out, or why nothing can match. */
function PaletteNote({ reference }: { reference: ReferencePalette }) {
  let text: string;
  if (!reference.found) text = "This palette isn't in the library, so no project matches.";
  else if (reference.empty) text = 'This palette has no species in the library, so no project matches.';
  else {
    const n = plural(reference.species.length, 'species', 'species');
    text = reference.skipped ? `${n} in the library; ${plural(reference.skipped, 'name', 'names')} not in the library left out.` : `${n} in the library.`;
  }
  return <p class="atlas-palette-note">{text}</p>;
}
