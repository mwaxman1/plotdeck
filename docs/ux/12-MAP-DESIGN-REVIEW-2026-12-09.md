# Map design and UX review (2026-12-09)

Owner request, 2026-12-09: "review the design and ux thus far and plan/execute next steps".
Scope: the map experience built in slices 1 and 2 (`docs/test-results/wp-map-ux-slice1-2026-11-27.md`,
`wp-map-ux-slice2-2026-12-09.md`) read against this set's own rules (`00-CANON.md`, `03-DESIGN-SYSTEM.md`
§4-§6) and against the owner's brief: a map that feels like Google Maps and also plots and drives the
trolling motor.

**How this was done.** A read of the code and the canon in a cloud container. Nothing was rendered:
the container cannot reach the tile or search servers and no phone was connected. Every finding
below is a reading of the source, not an observation of a screen. What only a device can settle is
listed at the end.

## Findings, ranked

| # | Finding | Why it matters | Rule | Outcome |
|---|---|---|---|---|
| F1 | The floating search box covered the native scale bar on Android (MapLibre draws it top-left only), and Search was offered twice: the box and the fifth column tool | The scale bar is the only true measure of distance on the screen; two ways into one screen is clutter | 03 §4 "the native scale bar and compass are never covered", "nothing else floats" | FIXED. The box shows in PLANNING only and replaces the column's Search tool; the scale bar sits below it. §4 amended |
| F2 | Motor actions on the place card were two greyed-out buttons | A greyed button still reads as a control that might work; the canon allows one form only | R9; 03 §5 `DisabledRow` is "the only permitted form of a motor control before its gate" | FIXED. One `DisabledRow` naming the next closed gate and how many follow. Nothing pressable carries a motor label |
| F3 | Routes, tracks, range rings, the measure line, the accuracy circle and the no-go and catch rings were drawn for the pale plotting sheet and had no outline | On satellite imagery an accent or grey 1.5-3 px line over water or marsh is hard to see. The owner's own data is the point of the map | 03 §6 (shapes must stay distinct); contrast | FIXED. Every own-data line and ring sits on a `panel` halo; the draft keeps the widest casing. §6 amended |
| F4 | Recenter moved the map once and stopped. The map did not stay on the boat | Every phone map follows after "my location" until you pan. Under way this is the main use | Brief; R22 still applies | FIXED. Recenter on a current fix turns on follow; a pan stops it, a pinch zoom does not; a stale fix is never followed |
| F5 | The place card was taller than the bar, with Close as the last row, and "Add mark here" asked a second time in an alert | The way out was below the fold; the card already is the confirmation | 03 §4 bar budget | FIXED. Close is a tool at the top; four or five actions in rows of two; the mark is saved on the tap and opens for rename or delete |
| F6 | A search result that was already a saved mark offered "Add mark here" (a duplicate) and had no way to open the mark. A mark tapped on the map got a different, poorer row | Same object, two presentations; a duplicate mark is a data-quality bug | Consistency; 03 §6 "selecting any symbol shows its source" | FIXED. One card for a pin, a search result and a single tapped mark or catch, with Open first. Overlaps still open the chooser list |
| F7 | The map-type picker listed four types each with a description line (eight rows) before any layer toggle | The panel most used on a satellite map was the longest | 03 §4 bar budget | FIXED. Two-by-two grid; only the chosen type is described. Offline areas is reachable from every map type |
| F8 | The legend did not list the pin | "Legend: every symbol currently on the map" | 03 §6 | FIXED |
| F9 | A first run shows a blank sheet with no pointer to the real map types | The default has to stay blank (it fetches nothing), but a new user sees an empty page | `11-MVP-REMAINING.md` F-FND-01 | PARTLY. "Choose a map type" appears only while nothing is plotted, no pack is installed and the sheet is selected. The designed first-run notice is still open |

## Not done, in the order I would do them

1. **Recent searches and suggestions before typing** on the search screen. Needs a small table; cheap.
2. **Select a draft point by tapping its handle**, then delete or rename it from the bar. Today a point
   is deleted from the route review screen only. Wants a device check of handle taps first.
3. **Outlines of saved offline areas on the map**, so it is visible what will work with no signal.
4. **Zoom buttons** for one-handed use. The canon's five-tool budget has no room; this is an owner
   decision (trade a tool, or allow a sixth in PLANNING).
5. **Motor**: nothing changes until the gates in `src/motor/mapActions.ts` are recorded as passed.
   When they do, the card shows no motor row at all until the real control is built and reviewed;
   passing a gate in data cannot make a button appear.

## What only a device can settle (all NOT RUN)

- Whether `scaleBarPosition` moves the scale bar at runtime on Android, and where the compass draws
  relative to the tool column.
- Whether the halos read well on real imagery in day and night palettes, and whether they look heavy
  on the plotting sheet.
- Follow: whether `userInteraction` is reported for a pinch as it is for a pan, and whether the
  48 dp slop feels right.
- Whether a hollow pin ring over a saved mark reads as "selected".
- Everything still open from slices 1 and 2 (live tiles, place search, drag start, offline packs,
  2.0x font share, legend first frame).
