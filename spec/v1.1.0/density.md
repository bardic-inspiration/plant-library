# The density map

## Purpose

The map draws the same answer as the list. Its default display is a
**continuous halftone field**: a dot at every point of a fine screen over
land, sized by the measure smoothed over the neighborhood, so dense areas,
thin areas, and empty land all read at a glance. Each layer is its own
screen in its own ink. The *Projects* display keeps v1.0.0's pins for
reading individual projects.

It replaces v1.0.0's hexagonal binning (D76–D78), whose dots appear only
in cells that hold a project and so read as scattered marks at the
library's scale ([docs/map.md](../../docs/map.md#halftone-mode)).

## The field

`lib/density.ts` (pure, client-safe, no dependencies) computes each field
in screen space from the map's current camera:

- **Points.** Each layer's projects (or, with no layers, the whole
  answer's passing projects), projected to screen pixels, each with its
  weight: its plants under *plants planted*, 1 under *number of projects*.
- **Screen.** A hexagonal lattice over the map pane at pitch
  `--map-density-pitch` (8 px with one field, `--map-density-pitch-layered`
  9 px with more than one), keeping only lattice points over land (the
  three state outlines from `geo/`; a coastline from the basemap is
  deferred).
- **Smoothing.** At each lattice point, the sum of each point's weight
  times a Gaussian of its distance, `w · exp(−d² / 2σ²)`, cut off at 3σ.
  σ is about 1.2 pitches on screen (`--map-density-bandwidth`, ≈ 10 px),
  converted to kilometres at the current zoom and clamped to 0.5–60 km,
  so a lone project never shrinks to a point and the whole region never
  blurs into one blob. The B3 pilot tunes these on the scale fixture and
  records them.
- **Dot size.** Area is proportional to value: radius
  `r₀ + (r_max − r₀) · √(v / v_max)`, with `r₀` 0.6 px and `r_max` 0.52 ×
  pitch for one field (0.46 × pitch layered, so neighbors never touch).
  Points below 3.5% of `√v_max` draw no ink dot.
- **Texture.** Every land lattice point also gets a 0.55 px dot in
  `--map-density-texture` (ink-2 at about 28%), on its own screen at 45°,
  so empty land reads as *none* rather than *not drawn*.
- **Scale.** `v_max` is the largest value of any drawn field (*One scale
  for all*) or of each field (*Each layer its own*). Under *plants
  planted*, when the largest value exceeds twice the 98th percentile of
  non-zero values, `v_max` caps at that percentile and the legend says so
  (D76's rule, carried over).

## Layers as screens

- Each layer's field is its own screen, rotated by its ink slot's angle:
  15°, 75°, 0°, 45°, 30°, 60° for inks 1–6, as print screens are, so two
  layers' dots fall in a fine rosette rather than on top of each other.
  The single-ink field uses 0°.
- Layers overprint: `multiply` on the light theme and `screen` on the dark
  theme, so where two layers overlap the mixed color shows both.
- A previewed layer draws at 75% opacity.
- The field sits over land, water, roads, and boundaries, and under place
  labels, the drawn area, and the selection outline, as `halftone-dots`
  does now.

## Rendering and camera

The field lives in screen space, so it is recomputed when the camera
settles (`moveend`) and when the query, layers, measure, or scale change;
during a pan or zoom the last field moves and scales with the map until it
is recomputed. The B3 pilot chooses how to draw it in MapLibre (a canvas
source, a custom WebGL layer, or a circle layer from generated points),
judged on the time budget in [goal 5](README.md#ux-goals-and-measurable-criteria)
and on staying crisp at every device pixel ratio, and records the choice.

## Legend

The legend sits in the map's bottom corner (open on wide screens, closed
on phones, as now):

- **Dot size:** the measure and the smoothing distance, for example *Dot
  size: plants nearby, smoothed over about 25 km*, with three sample dots
  (none, half, peak) and the peak's value (*peak ≈ 4,300 plants within
  about 25 km*), and the cap note when capped.
- **Layers:** each layer's swatch, name, and project count, and the scale
  switch with two or more ([list-and-layers.md](list-and-layers.md#chips-legend-and-scale)).
- With no layers: *All {n} matching projects. Click list rows to compare
  them as layers.*

## Hover and click

- **Hover** lists the passing projects within 18 px of the pointer: the
  nearest four by name, place, and matched plants, then *and {n} more
  nearby*. It follows the pointer and never takes it.
- **Click** opens a popover with every project within 18 px, each opening
  its Project modal, and, when a layer covers that point, each layer's
  share there (*Oregon white oak: 3 projects, 135 plants*). It replaces
  the hex cell's popover and drill-down (D78).

## The Projects display

*Density | Projects* (the toolbar's only display switch) toggles to pins:

- With no layers, v1.0.0's pins: clustered (D79), colored by project type,
  hollow when proposed, sized by matched quantity under a plant filter.
- With layers, one circle per layer per project, in the layer's ink, sized
  by √weight on the active scale. Where several layers share a project,
  their circles sit around its location a few pixels apart, evenly by ink
  slot. Clusters split by layer, each in its ink.

## Scale fixture

The density map can't be judged on 50 projects, most of them alone in
their place. The reference prototype's generator
([`tests/fixtures/atlas-prototype/generate.ts`](../../tests/fixtures/atlas-prototype/generate.ts))
makes 420 more, seeded, around 40 West Coast cities, with plant lists
drawn from how the fixture projects use each plant. B3 turns its output
into a **scale data root**: the library's plants plus the fixture and
generated projects as project entries (`meta.fixture: true`, no client or
budget), built with `npm run build:scale` through `PLANT_ATLAS_DATA` as
`build:fixtures` does. The flagship E2E walkthroughs and the density
snapshots run on it.
