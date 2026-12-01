/**
 * The palette comparison in a Project modal (`docs/site.md#detail-modals`),
 * shown while a reference palette is active: a bar with the project's match
 * percentage and exact fraction (`matchProject`), and a collapsible list of
 * the palette's species the project lacks, each opening in place
 * (`data-detail`).
 */
import type { PaletteMatch, PaletteMode } from '../../../../lib/palette-match';
import type { IndexRecord } from '../../../../lib/types';
import { PaletteFigure } from './AtlasResults';
import { PlantName } from './PlantName';

const MODE_TEXT: Record<PaletteMode, string> = {
  contains: "of the palette's species are on this project",
  from: "of this project's species are from the palette",
  'from-qty': "of this project's plants are from the palette",
};

export function PaletteComparison({ name, match, mode, missing }: { name: string; match: PaletteMatch; mode: PaletteMode; missing: readonly IndexRecord[] }) {
  return (
    <div class="palette-comparison" role="group" aria-label={`Compared with ${name}`}>
      <p class="palette-comparison-head">
        Compared with <strong>{name}</strong>:
      </p>
      <p class="palette-comparison-figure">
        <PaletteFigure match={match} mode={mode} /> <span class="palette-comparison-mode">{MODE_TEXT[mode]}</span>
      </p>
      {match.skipped > 0 && <p class="muted">{`${match.skipped.toLocaleString('en-US')} ${match.skipped === 1 ? 'name' : 'names'} not in the library ${match.skipped === 1 ? "doesn't" : "don't"} count.`}</p>}
      {missing.length > 0 ? (
        <details class="palette-missing">
          <summary>Missing from project ({missing.length.toLocaleString('en-US')})</summary>
          <ul role="list">
            {missing.map((r) => {
              const common = typeof r.card.commonName === 'string' && r.card.commonName ? r.card.commonName : undefined;
              return (
                <li key={r.key}>
                  <a href={r.url} data-detail={r.key}>
                    <PlantName parts={r.nameParts} fallback={r.name} />
                  </a>
                  {common && <span class="muted"> {common}</span>}
                </li>
              );
            })}
          </ul>
        </details>
      ) : (
        <p class="muted">No palette species is missing from this project.</p>
      )}
    </div>
  );
}
