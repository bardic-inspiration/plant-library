import type { ScheduleLine } from '../../../../lib/build-data';
import type { PlantData } from '../../../../lib/types';
import { PlantName } from './PlantName';
import { label, vocabList } from '../../lib/vocab';

const number = new Intl.NumberFormat('en-US');

/** A schedule line: a plant cut to what the schedule shows, so a detail view (lib/detail-view.ts) can carry it. */
export type ScheduleRow = Omit<ScheduleLine, 'plant'> & { plant?: Pick<PlantData, 'form' | 'commonNames'> };

/**
 * A plant list as a schedule: one table per form in vocabulary order, names
 * the library doesn't hold last under "Not in the library", each group in
 * list order. The quantity column shows when any line has a quantity (a
 * project's always do), and the size, spacing, and note columns when any
 * line has one. With `addPlant`, a name the library doesn't hold links to
 * the Add plant form, as does a line carrying its own `add` link. A plant's
 * link carries `data-detail`, so in the Atlas's detail modal it opens that
 * plant in place. With `inPalette`, a plant in the Atlas's reference palette
 * carries an `In palette` badge (text, never color alone).
 */
export function Schedule({ lines, empty, quantity = lines.some((l) => l.item.quantity !== undefined), addPlant, inPalette }: { lines: ScheduleRow[]; empty: string; quantity?: boolean; addPlant?: (name: string) => string; inPalette?: (key: string) => boolean }) {
  if (!lines.length) return <p>{empty}</p>;
  const groups = [
    ...vocabList('form').map((f) => ({ id: f.id, title: label('form', f.id), lines: lines.filter((l) => l.plant?.form === f.id) })),
    { id: 'unsourced', title: 'Not in the library', lines: lines.filter((l) => !l.plant) },
  ].filter((g) => g.lines.length);
  const hasCol = (k: 'size' | 'spacing' | 'note') => lines.some((l) => l.item[k]);
  return (
    <>
      {groups.map((g) => (
        <div class="schedule-group">
          <h3>{g.title}</h3>
          <div class="table-scroll" role="region" aria-label={`${g.title} schedule`} tabindex={0}>
            <table class="schedule">
              <thead>
                <tr>
                  <th scope="col">Botanical name</th>
                  <th scope="col">Common name</th>
                  {quantity && <th scope="col" class="num">Quantity</th>}
                  {hasCol('size') && <th scope="col">Size</th>}
                  {hasCol('spacing') && <th scope="col">Spacing</th>}
                  {hasCol('note') && <th scope="col">Note</th>}
                </tr>
              </thead>
              <tbody>
                {g.lines.map((l) => (
                  <tr>
                    <th scope="row">
                      {l.url ? (
                        <>
                          <a href={l.url} data-detail={l.key}>
                            <PlantName parts={l.parts} fallback={l.text} />
                          </a>
                          {l.key && inPalette?.(l.key) && (
                            <>
                              {' '}
                              <span class="badge badge-plain schedule-in-palette">In palette</span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          {l.text}
                          {(addPlant || l.add) && (
                            <>
                              {' '}
                              <a class="schedule-add" href={addPlant ? addPlant(l.text) : l.add}>
                                Add plant<span class="visually-hidden">: {l.text}</span>
                              </a>
                            </>
                          )}
                        </>
                      )}
                    </th>
                    <td>{l.plant?.commonNames[0]}</td>
                    {quantity && <td class="num">{l.item.quantity === undefined ? '' : number.format(l.item.quantity)}</td>}
                    {hasCol('size') && <td>{l.item.size}</td>}
                    {hasCol('spacing') && <td>{l.item.spacing}</td>}
                    {hasCol('note') && <td>{l.item.note}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
