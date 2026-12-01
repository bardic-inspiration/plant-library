/**
 * The detail modal's body as A4's pilot leaves it (docs/site.md, Detail
 * modals): the entry's summary, then the entries it links to, each opening
 * in place in the modal (`data-detail`). A plant lists the projects that use
 * it; a project lists the plants on its list, names the library doesn't
 * hold yet as plain text. The full Plant and Project contents follow (#109).
 */
import type { Entry, IndexRecord, PlantListItem } from '../../../../lib/types';
import { entryUrl } from '../../../../lib/site';
import { PlantName } from './PlantName';

function refKey(item: PlantListItem): string | undefined {
  return typeof item.plant === 'object' && item.plant && 'ref' in item.plant ? String((item.plant as { ref: string }).ref) : undefined;
}

export function DetailSummary({ entry, records }: { entry: Entry; records: Map<string, IndexRecord> }) {
  const key = `${entry.type}/${entry.id}`;
  const record = records.get(key);
  let heading = '';
  let links: { key: string; record?: IndexRecord; text?: string }[] = [];
  if (entry.type === 'plant') {
    heading = 'Used on';
    links = (record?.refBy ?? [])
      .filter((k) => k.startsWith('project/'))
      .map((k) => ({ key: k, record: records.get(k) }))
      .sort((a, b) => (a.record?.name ?? a.key).localeCompare(b.record?.name ?? b.key));
  } else if (entry.type === 'project') {
    heading = 'Plant list';
    const seen = new Set<string>();
    for (const item of ((entry.data as { plantList?: PlantListItem[] }).plantList ?? [])) {
      const k = refKey(item) ?? `text:${String(item.plant)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      links.push(k.startsWith('text:') ? { key: k, text: String(item.plant) } : { key: k, record: records.get(k) });
    }
  }
  return (
    <div class="detail-summary">
      <p>{entry.summary}</p>
      {links.length > 0 && (
        <section aria-labelledby="detail-links-heading">
          <h3 id="detail-links-heading" class="label">
            {heading} ({links.length.toLocaleString('en-US')})
          </h3>
          <ul role="list" class="detail-links">
            {links.map((l) => (
              <li key={l.key}>
                {l.text !== undefined ? (
                  <span class="detail-unsourced">{l.text}</span>
                ) : (
                  <a href={l.record?.url ?? entryUrl(l.key)} data-detail={l.key}>
                    {l.key.startsWith('plant/') ? <PlantName parts={l.record?.nameParts} fallback={l.record?.name ?? l.key} /> : (l.record?.name ?? l.key)}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
