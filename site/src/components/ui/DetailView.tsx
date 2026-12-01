/**
 * The sections of a plant's or project's detail (docs/site.md, Detail
 * modals), rendered from its view (lib/detail-view.ts). The standalone
 * pages compose them at build with their map islands between; the Atlas's
 * detail modal composes the same sections through `PlantBody` and
 * `ProjectBody`, so the two never drift (P3).
 *
 * Links carry `data-detail` (an entry the modal opens in place) or
 * `data-atlas` (an action the Atlas applies to its live query) beside their
 * `href`, which a standalone page, a modified click, or no-JS follows.
 * Headings start at `level`: 2 on a page under its `h1`, 3 in the modal
 * under its `h2` title.
 */
import type { ComponentChildren } from 'preact';
import type { DetailLink, FieldNoteView, PlantView, ProjectView } from '../../../../lib/detail-view';
import { BloomStrip, Swatch } from './BloomStrip';
import { CompatPanel } from './CompatPanel';
import { Conditions } from './Conditions';
import { PlantName } from './PlantName';
import { Schedule } from './Schedule';
import './detail-view.css';

type Level = 2 | 3;

const number = new Intl.NumberFormat('en-US');
const projectCount = (n: number) => (n === 1 ? '1 project' : `${n} projects`);

function H({ level, id, sub, children }: { level: Level; id?: string; sub?: boolean; children: ComponentChildren }) {
  const n = sub ? level + 1 : level;
  const Tag = (n === 2 ? 'h2' : n === 3 ? 'h3' : 'h4') as 'h2';
  return (
    <Tag id={id} class={sub ? 'detail-subhead' : 'detail-head2'}>
      {children}
    </Tag>
  );
}

/** One link of a view, with its modal behavior on data attributes. */
export function DLink({ link, class: cls, label }: { link: DetailLink; class?: string; label?: string }) {
  return (
    <a class={cls} href={link.href} data-detail={link.detail} data-atlas={link.atlas} download={link.download} aria-label={label}>
      {link.swatch ? <Swatch color={link.swatch} label={link.text} /> : link.parts ? <PlantName parts={link.parts} fallback={link.text} /> : link.text}
    </a>
  );
}

function Links({ links }: { links: DetailLink[] }) {
  return (
    <>
      {links.map((l, i) => (
        <>
          {i ? ', ' : ''}
          <DLink link={l} />
        </>
      ))}
    </>
  );
}

/** The actions bar: the Atlas actions and exports, then the contribution links. */
export function ActionsBar({ actions, contribute }: { actions: DetailLink[]; contribute: DetailLink[] }) {
  return (
    <div class="detail-actions">
      <p class="list-actions">
        {actions.map((l) => (
          <DLink link={l} class="workspace-link" />
        ))}
      </p>
      <p class="list-actions contribute-links">
        {contribute.map((l) => (
          <DLink link={l} class="workspace-link" />
        ))}
      </p>
    </div>
  );
}

export function Prose({ html }: { html?: string }) {
  return html ? <section class="prose" dangerouslySetInnerHTML={{ __html: html }} /> : null;
}

export function PlantGallery({ view }: { view: PlantView }) {
  if (!view.images.length) return null;
  return (
    <section class="detail-gallery" aria-label="Images">
      <ul role="list">
        {view.images.map((img) => (
          <li>
            <figure>
              <img src={img.src} alt={img.alt} loading="lazy" decoding="async" />
              <figcaption>
                {img.caption}, {img.license.href ? <a href={img.license.href}>{img.license.text}</a> : img.license.text}
                {img.sourceUrl && (
                  <>
                    , <a href={img.sourceUrl}>source</a>
                  </>
                )}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlantTraits({ view, level }: { view: PlantView; level: Level }) {
  return (
    <section aria-labelledby="traits-heading">
      <H level={level} id="traits-heading">
        Traits
      </H>
      {view.traits.length === 0 && <p>No traits are sourced yet.</p>}
      {view.traits.map((g) => (
        <div class="trait-group">
          <H level={level} sub>
            {g.title}
          </H>
          {g.bloom && (
            <p class="bloom-calendar">
              <BloomStrip months={g.bloom.months} colors={g.bloom.colors} label={g.bloom.label} />
            </p>
          )}
          <div class="table-scroll">
            <table class="traits">
              <tbody>
                {g.rows.map((r) => (
                  <tr>
                    <th scope="row">{r.label}</th>
                    <td>
                      {r.text}
                      <Links links={r.links} />
                      {r.extra}
                      {r.staffOnly && <span class="own"> (our staff's observation)</span>}
                      {r.notes.map((n) => (
                        <p class="trait-note">
                          <span class="label">Field note</span> <span dangerouslySetInnerHTML={{ __html: n.html }} /> — {n.author}, {n.date}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Used on: the projects table, the map slot, and the totals by state and year. */
export function PlantUsedOn({ view, level, map }: { view: PlantView; level: Level; map?: ComponentChildren }) {
  const u = view.usedOn;
  if (!u) return null;
  return (
    <section aria-labelledby="used-heading">
      <H level={level} id="used-heading">
        Used on
      </H>
      <div class="table-scroll" role="region" aria-label="Projects using this plant" tabindex={0}>
        <table class="used-on">
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Place</th>
              <th scope="col" class="num">
                Quantity
              </th>
              <th scope="col">Year</th>
            </tr>
          </thead>
          <tbody>
            {u.rows.map((r) => (
              <tr>
                <th scope="row">
                  <DLink link={r.project} />
                </th>
                <td>{r.place}</td>
                <td class="num">{number.format(r.quantity)}</td>
                <td>{r.when}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {map && <div class="used-map">{map}</div>}
      <H level={level} sub>
        By state
      </H>
      <ul class="used-totals" role="list">
        {u.byState.map((t) => (
          <li>
            {t.link ? <DLink link={t.link} label={`${t.text}: this species in the Atlas`} /> : t.text}: {projectCount(t.projects)}, {number.format(t.quantity)} plants
          </li>
        ))}
      </ul>
      {u.outsideNote && <p class="used-note">{u.outsideNote}</p>}
      <H level={level} sub>
        By completion year
      </H>
      <ul class="used-totals" role="list">
        {u.byYear.map((t) => (
          <li>
            {t.text}: {projectCount(t.projects)}, {number.format(t.quantity)} plants
          </li>
        ))}
      </ul>
      <p class="sample muted">{u.sample}</p>
      <p>
        <a href={u.compare}>Compare with another plant</a>
      </p>
    </section>
  );
}

export function PlantCompanions({ view, level }: { view: PlantView; level: Level }) {
  if (!view.usedOn) return null;
  return (
    <section aria-labelledby="companions-heading">
      <H level={level} id="companions-heading">
        Often planted with
      </H>
      {view.companions.length ? (
        <ul class="companions" role="list">
          {view.companions.map((c) => (
            <li>
              <DLink link={c.link} />: on {c.projects} of the same projects
            </li>
          ))}
        </ul>
      ) : (
        <p>No plant shares two or more of its projects yet.</p>
      )}
      <p class="sample muted">Plants listed with it on at least two projects, most shared first; from the projects entered in the library.</p>
    </section>
  );
}

export function PlantRelated({ view, level }: { view: PlantView; level: Level }) {
  return (
    <>
      {view.palettes.length > 0 && (
        <section aria-labelledby="palettes-heading">
          <H level={level} id="palettes-heading">
            In palettes
          </H>
          <ul>
            {view.palettes.map((p) => (
              <li>
                <DLink link={p} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.relatives.length > 0 && (
        <section aria-labelledby="related-heading">
          <H level={level} id="related-heading">
            Related plants
          </H>
          <ul>
            {view.relatives.map((r) => (
              <li>
                <DLink link={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function PlantSources({ view, level }: { view: PlantView; level: Level }) {
  return (
    <section aria-labelledby="sources-heading">
      <H level={level} id="sources-heading">
        Sources
      </H>
      <ul class="sources" role="list">
        {view.sources.map((s) => (
          <li>
            <p class="source-name">
              {s.href ? <a href={s.href}>{s.name}</a> : s.name}
              {s.nonCommercial && <span class="badge badge-plain">Non-commercial</span>}
            </p>
            <p class="muted">
              Supports: {s.supports}. Accessed {s.accessed}.
            </p>
            <p class="citation">{s.citation}</p>
          </li>
        ))}
      </ul>
      {view.furtherReading.length > 0 && (
        <>
          <H level={level} sub>
            Further reading
          </H>
          <ul>
            {view.furtherReading.map((f) => (
              <li>
                <a href={f.url}>{f.title}</a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function FieldNotesSection({ notes, level }: { notes: FieldNoteView[]; level: Level }) {
  if (!notes.length) return null;
  return (
    <section aria-labelledby="notes-heading">
      <H level={level} id="notes-heading">
        Field notes
      </H>
      <ul class="notes" role="list">
        {notes.map((n) => (
          <li>
            <p class="label">{n.topic}</p>
            <div class="prose" dangerouslySetInnerHTML={{ __html: n.html }} />
            <p class="muted">
              {n.byline}
              {n.project && (
                <>
                  {' '}
                  · on <DLink link={n.project} />
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProjectFacts({ view, level }: { view: ProjectView; level: Level }) {
  return (
    <section aria-labelledby="facts-heading">
      <H level={level} id="facts-heading">
        Facts
      </H>
      <div class="table-scroll" role="region" aria-label="Facts" tabindex={0}>
        <table class="facts">
          <tbody>
            {view.facts.map((f) => (
              <tr>
                <th scope="row">{f.label}</th>
                <td>
                  {f.text}
                  <Links links={f.links} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ProjectLocation({ view, level, map }: { view: ProjectView; level: Level; map?: ComponentChildren }) {
  if (!view.location || !map) return null;
  return (
    <section aria-labelledby="location-heading">
      <H level={level} id="location-heading">
        Location
      </H>
      {map}
    </section>
  );
}

export function ProjectSchedule({ view, level, actions, comparison, inPalette }: { view: ProjectView; level: Level; actions?: ComponentChildren; comparison?: ComponentChildren; inPalette?: (key: string) => boolean }) {
  return (
    <section aria-labelledby="schedule-heading">
      <H level={level} id="schedule-heading">
        Plant schedule
      </H>
      {actions}
      {comparison}
      <div class={level === 3 ? 'detail-schedule detail-schedule-modal' : 'detail-schedule'}>
        <Schedule lines={view.schedule} empty="This project has no plant list yet." quantity inPalette={inPalette} />
      </div>
    </section>
  );
}

export function ProjectListSummary({ view, level }: { view: ProjectView; level: Level }) {
  const s = view.listSummary;
  return (
    <section aria-labelledby="summary-heading">
      <H level={level} id="summary-heading">
        List summary
      </H>
      <div class="table-scroll">
        <table class="facts">
          <tbody>
            {s.rows.map((r) => (
              <tr>
                <th scope="row">{r.label}</th>
                <td>{r.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="mixes">
        {(
          [
            ['Mix by form', s.byForm],
            ['Mix by life cycle', s.byLife],
          ] as const
        ).map(([title, rows]) => (
          <div>
            <H level={level} sub>
              {title}
            </H>
            <ul class="mix" role="list">
              {rows.map((m) => (
                <li>
                  <span>{m.name}</span> <span class="num">{number.format(m.quantity)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p class="muted">Quantities count every line, including names the library doesn't hold; those count as unknown in the native share.</p>
    </section>
  );
}

export function ProjectCompat({ view, level }: { view: ProjectView; level: Level }) {
  return (
    <section aria-labelledby="compat-heading">
      <H level={level} id="compat-heading">
        Compatibility
      </H>
      <CompatPanel compat={view.compat} plants={new Map(view.compatPlants)} />
    </section>
  );
}

/** A plant's whole detail in the modal: actions, summary, images, description, used on, traits, sources, notes. */
export function PlantBody({ view, map }: { view: PlantView; map?: ComponentChildren }) {
  return (
    <div class="detail-view" data-form={view.form}>
      <ActionsBar actions={view.actions} contribute={view.contribute} />
      <div class="detail-intro">
        {view.commonNames.length > 1 && <p class="common-names">{view.commonNames.join(', ')}</p>}
        {view.synonyms.length > 0 && (
          <p class="synonyms">
            Also sold or published as{' '}
            {view.synonyms.map((s, i) => (
              <>
                {i ? ', ' : ''}
                <i>{s}</i>
              </>
            ))}
          </p>
        )}
        <p class="summary">{view.summary}</p>
        <Conditions sun={view.sun} moisture={view.moisture} />
      </div>
      <PlantGallery view={view} />
      <Prose html={view.descriptionHtml} />
      <PlantUsedOn view={view} level={3} map={map} />
      <PlantCompanions view={view} level={3} />
      <PlantTraits view={view} level={3} />
      <PlantRelated view={view} level={3} />
      <PlantSources view={view} level={3} />
      <FieldNotesSection notes={view.fieldNotes} level={3} />
    </div>
  );
}

/** A project's whole detail in the modal: actions, summary, facts, location, schedule, list summary, compatibility, notes. */
/**
 * A project's detail body. In the Atlas, while a reference palette is
 * active, `comparison` sits directly above the plant schedule and
 * `inPalette` marks the schedule's palette species.
 */
export function ProjectBody({ view, map, comparison, inPalette }: { view: ProjectView; map?: ComponentChildren; comparison?: ComponentChildren; inPalette?: (key: string) => boolean }) {
  return (
    <div class="detail-view" data-type={view.projectType}>
      <ActionsBar actions={view.actions} contribute={view.contribute} />
      <p class="summary">{view.summary}</p>
      <Prose html={view.descriptionHtml} />
      <ProjectFacts view={view} level={3} />
      <ProjectLocation view={view} level={3} map={map} />
      <ProjectSchedule view={view} level={3} comparison={comparison} inPalette={inPalette} />
      <ProjectListSummary view={view} level={3} />
      <ProjectCompat view={view} level={3} />
      <FieldNotesSection notes={view.fieldNotes} level={3} />
    </div>
  );
}
