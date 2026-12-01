# The ranked list and layers

## Purpose

One list answers the sentence, ranked by its measure. Any of its rows can
be clicked to draw that row on the map as a colored layer, so the reader
compares species, places, or projects side by side on one map.

## The list

The right column (from 64rem; the List tab on a phone) holds:

1. **The headline:** the answer restated as a sentence with its counts,
   for example *21 shrub species on 9 projects in Northern California*, or
   *14 counties in WA, OR, and CA where we use Oregon white oak*. It is a
   live region, so a screen reader hears each new answer.
2. **One line of help** under it: what the list is ranked by, and that
   clicking rows adds layers.
3. **The layer chips** and *Clear layers*, when there are layers
   ([Layers](#layers)), and *Map top six* ([below](#map-top-six)).
4. **The rows**, ranked, with their own scroll. The first 200 rows draw,
   then *Show all*.

With no matching rows, the list says *Nothing matches this question* and
names the drop-down to loosen (the last one changed), with a button that
resets it.

## Rows

Every row has the same four parts, in the prototype's format:

- **Rank** (a number), or, when the row is a layer, its ink swatch.
- **Name:** a species' common name with its styled botanical name; a
  project's name; a place's name.
- **Bar:** the row's measure as a share of the first row's, full width,
  in ink (in the layer's ink when the row is a layer).
- **Figures:** the measure first and bold, then the other figure. A
  species also shows its form badge; a project its type (with the type's
  accent dot, hollow when proposed), its place, and its matched species.

| Subject | Figures, ranked by projects | Figures, ranked by plants |
|---|---|---|
| Species | **13 projects** · 3,150 plants | **3,150 plants** · 13 projects |
| Places | **45 projects** · 141,282 plants | **141,282 plants** · 45 projects |
| Projects | — | **2,655 plants** of 4 matching species (or ranked by **matching species**) |

Units are singular for one ("1 project"). Rows carry no scores or editorial
words.

**Interaction.** The row is a toggle button (`aria-pressed`): clicking it,
or Enter or Space on it, adds or removes its layer and does nothing else.
Hovering or focusing a row previews it on the map ([Preview](#preview)).
Each row ends in one separate control, its own tab stop, at least
`--hit-size`:

- species and project rows: **Details**, which opens the v1.0.0 detail
  modal ([docs/site.md](../../docs/site.md#detail-modals)); a modified
  click opens the standalone page;
- place rows: **Narrow to this place**, which sets *in* to it.

## Layers

A **layer** is a row the reader selected, drawn on the map in its own
ink.

- **Up to six.** Inks come from `--map-layer-1` … `--map-layer-6`: blue,
  vermillion, green, purple, ochre, magenta (from the primitives, with
  dark-theme variants that keep at least 3:1 against `--map-land`). A new
  layer takes the lowest free ink, so removing one and adding another
  never recolors the rest. A seventh click says *Up to six layers. Remove
  one to add another.* and changes nothing.
- **Mixed kinds.** Species, place, and project rows can be layers at the
  same time.
- **Layers outlive the list.** Changing *Show* keeps the layers (their
  rows may simply not be listed); changing anything else in the sentence
  redraws each layer under the new question.
- **With no layers,** the map draws the whole answer in one ink, as the
  prototype's opening view shows. With one or more, the map draws only the
  layers.

### What a layer draws

Under the current sentence:

- **A species layer:** the scope's projects (place, project type, and
  project conditions applied; the plant filter not applied) that list the
  species, weighted by that species' quantity (plants) or 1 (projects). So
  three trees stay comparable after *of form* changes.
- **A place layer:** the passing projects in that place (its grouping is
  kept with the layer, so a county layer stays a county when the list is
  regrouped by ecoregion), weighted by matched quantity or 1.
- **A project layer:** that project, weighted by its matched quantity (or
  all its plants when it no longer passes) or 1.

A layer with nothing to draw stays in the chips and legend as *0
projects*, so the reader sees why it vanished.

### Chips, legend, and scale

- Each layer has a **chip** above the rows (swatch, name, remove button
  labelled *Remove layer {name}*), in ink-slot order, and *Clear layers*.
- The **legend** lists each layer with its swatch, name, and project count,
  below the dot scale ([density.md](density.md#legend)).
- With two or more layers the legend offers the **scale**: *One scale for
  all* (default: dot size compares amounts across layers) or *Each layer
  its own* (each layer scaled to its own peak, to compare patterns when one
  layer dwarfs another).

### Preview

Hovering or focusing a row that is not a layer draws it as one more layer,
in the ink it would take, at reduced opacity, labelled *(preview)* in the
legend. With no layers, the preview replaces the whole-answer field for as
long as the pointer stays. Leaving the list restores the map.

### Map top six

*Map top six* makes the first six rows (or as many as there are) the
layers, replacing any others, so "compare our top trees" is one click
after *of form: tree*.

### Layer URL state

| Key | Values | Default |
|---|---|---|
| `layer` | repeated, in ink-slot order: `species:<id>`, `place:<group>:<id>`, `project:<id>`; an empty slot is written as `layer=` so the inks survive a reload | none |
| `scale` | `each` | shared |
| `map` | `pins` | the density field |

A layer change pushes a history entry; preview never does.
