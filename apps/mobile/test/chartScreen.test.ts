import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const chart = readFileSync(join(__dirname, '../app/(tabs)/chart.tsx'), 'utf8');
const chrome = readFileSync(join(__dirname, '../src/chart/ui/ChartChrome.tsx'), 'utf8');

describe('Chart screen wiring (UX-0 Stage 1)', () => {
  it('replaces the stacked notice with the pack strip, which opens the pack screen', () => {
    expect(chart).not.toContain('styles.top,');
    expect(chart).not.toContain('accessibilityRole="alert"\n    >\n      {pack === null || datum');
    expect(chart).toContain('<PackStrip kind={strip.kind} text={strip.text} label={strip.label} onPress={() => router.push(\'/chart/packs\')}');
    expect(chart).toContain('packStrip({ manifest, problem, overzoom, base: BASE_LAYERS[baseLayer].strip })');
    expect(chart).toContain('const overzoom = isOverzoom(zoomLevel, manifest);');
    // At least 32dp and two lines at large font scale, never a fixed height that cuts the text (R23).
    expect(chrome).toContain('strip: { minHeight: 32,');
    expect(chrome).not.toMatch(/strip: \{ height:/);
    expect(chrome).toContain('<Text numberOfLines={2} style={[styles.stripText');
    expect(chrome).toContain('hitSlop={{ bottom: SPACE.s16 }}');
  });

  it('draws the tool column from the density mode and keeps nothing else floating', () => {
    expect(chart).toContain('toolColumn(density.chartTools, searchBox).map((id) => columnItems[id])');
    expect(chart).toContain('<LegendTool');
    // The column starts below the pack strip's 16dp hit-slop and stays inside the map; it scrolls
    // only when its tools do not fit (S22 2026-11-26: Chart layers sat under the strip).
    expect(chrome).toContain("column: { position: 'absolute', top: SPACE.s16 + SPACE.s8, bottom: SPACE.s8, right: SPACE.s8 }");
    expect(chrome).toContain('!columnFits(items.length, box)');
    expect(chrome).toContain("legendTool: { position: 'absolute', left: SPACE.s8, bottom: SPACE.s8 }");
    // the only absolutely positioned things are the column, the legend tool and the search box
    // (03 §4 as amended 2026-12-09: PLANNING only, in place of the column's Search tool), which
    // starts below the strip's hit-slop and stops short of the column
    expect(chrome).toContain("searchBox: { position: 'absolute', top: SPACE.s16 + SPACE.s8, left: SPACE.s8, right: SPACE.s64 }");
    expect(chart).toContain('const searchBox = density.chartTools === 5;');
    expect(chart).toContain('{searchBox ? <SearchPill onPress={openSearch} palette={palette} /> : null}');
    expect(chrome.match(/position: 'absolute'/g)).toHaveLength(3);
    expect(chart).not.toContain("position: 'absolute'");
  });

  it('keeps the native scale bar and compass on', () => {
    expect(chart).toMatch(/compass\n\s+scaleBar/);
    // Android draws the scale bar top-left only, where the search box is: it sits below the box, never under it.
    expect(chart).toContain('scaleBarPosition={{ top: searchBox ? SEARCH_BOX_CLEARANCE : SPACE.s8, left: SPACE.s8 }}');
    expect(chrome).toContain('export const SEARCH_BOX_CLEARANCE = SPACE.s16 + SPACE.s8 + SPACE.s48 + SPACE.s8;');
  });

  it('gives the toggling tools a selected state', () => {
    for (const id of ["selected: tool === 'layers'", 'selected: courseMode', 'selected: inTools']) expect(chart).toContain(id);
  });

  it('the clearance tool carries no caution glyph (03 §6)', () => {
    expect(chart).not.toContain('warning-outline');
    expect(chart).not.toContain('alert-circle');
    expect(chart).toContain("icon=\"water-outline\"");
  });

  it('orders the context bar by the one selector and starts the draft from the tools menu', () => {
    expect(chart).toContain('const ctx = selectContext({');
    expect(chart).toContain("ctx.state === 'draft'");
    expect(chart).toContain("ctx.state === 'picked' || ctx.state === 'objects'");
    expect(chart).toContain("ctx.state === 'trip'");
    expect(chart).toContain('lib.routes.create(');
    expect(chart).toContain('label="Done — review route"');
    expect(chart).toContain('label="Add mark at chart centre"');
    expect(chart).toContain('const c = view.current?.center;');
  });

  it('folds list panels on a user pan only, and recenters to a stale fix without animation', () => {
    expect(chart).toMatch(/if \(e\.nativeEvent\.userInteraction\) \{\n\s+setPanCollapsed\(true\);\n\s+setBarMore\(false\);/);
    expect(chart).toContain('collapsesOnPan(ctx.state, tool)');
    expect(chart).toContain('moveCameraTo(recenter.at, recenter.animate);');
    expect(chart).toContain('else camera.current?.jumpTo(target);');
    expect(chart).toContain('motionMs(500, reduced)');
    expect(chart).not.toMatch(/duration: 500\b/);
  });

  it('Mark catch uses the shared capture, announces the result and offers details and undo', () => {
    expect(chart).toContain('captureCatch(lib, activeTrip.id, fix, state.kind === \'on\')');
    expect(chart).toContain('undoCatch(lib, feedback.id)');
    expect(chart.match(/announce\(/g)!.length).toBeGreaterThanOrEqual(2);
    expect(chart).toContain('label="Add catch details"');
    expect(chart).toContain('label="Mark catch"');
    expect(chart).toMatch(/label="Mark catch"[^\n]*tone="primary"/);
  });

  it('Mark spot is disabled with its reason; the position state asks for position when it is off', () => {
    expect(chart).toContain('const reason = spotReason(fix, now);');
    expect(chart).toMatch(/label="Turn on position"[^\n]*tone="primary"/);
    expect(chart).toContain('Nothing to plot yet. Turn on position, or add marks and routes from the Library.');
  });

  it('draws the accuracy outline and the catch and no-go ring symbols from circle and line layers only', () => {
    expect(chart).toContain('id="ownship-accuracy"');
    expect(chart).toContain('accuracyRing(fix, now)');
    expect(chart).toContain('id="nogo-ring"');
    expect(chart).toContain("'circle-radius': 11");
    expect(chart).toContain('id="catch-ring"');
    expect(chart).toContain("'circle-radius': 8");
    expect(chart).toContain("'routept', 5, 'draftpt', 5, 'catch', 3, 7");
    expect(chart).toContain('id="draft-casing"');
    // A dash paint key in either quote style (the explanatory comment is allowed).
    expect(chart).not.toMatch(/['"]line-dasharray['"]\s*:/);
    expect(chart).not.toContain('type="symbol"');
  });

  it('lists user items and chart objects in one uncapped list', () => {
    expect(chart).not.toContain('slice(0, 4)');
    expect(chart).not.toContain('slice(0, 5)');
    expect(chart).not.toContain('more objects here — zoom in');
    expect(chart).toContain('function InspectList(');
    expect(chart).toContain('const under = pack !== null && at !== null ? chartTap(pack, at, zoom.current) : null;');
    expect(chart).toContain('setTap(under);');
  });

  it('the legend is a sheet with a words list and an accessible list, and only one sheet shows', () => {
    expect(chrome).toContain('ON THE MAP, BY KIND');
    expect(chrome).toContain('<Modal');
    expect(chart).toContain('accessibleMapList(mapEntries(), fix, now, settings.units.distance)');
  });

  it('lays out landscape as map leading and strip plus bar in a side column', () => {
    expect(chart).toMatch(/\{mapArea\}\s+<ScrollView style=\{\[styles\.side[\s\S]*?\{packStripView\}\s+\{bar\}/);
    expect(chart).toContain("side: { maxWidth: '45%' }");
  });

  it('opens the position and trip bars short, with Show more for the rest (viewport 0.395 on the S22)', () => {
    expect(chart).toContain('const shortBar = startsCollapsed(ctx.state) && !barMore;');
    expect(chart).toContain('more={startsCollapsed(ctx.state) ? { expanded: barMore, onToggle: () => setBarMore((m) => !m) } : undefined}');
    // orientation, ring and hint lines sit behind shortBar in both states
    expect(chart.match(/\{shortBar \? null : \(/g)).toHaveLength(2);
    const trip = chart.slice(chart.indexOf("ctx.state === 'trip' && activeTrip"), chart.indexOf("{contextTools('YOUR POSITION')}"));
    // the primary and the position line come before the short-bar cut; Turn on position stays visible
    expect(trip.indexOf('label="Mark catch"')).toBeLessThan(trip.indexOf('{shortBar ? null'));
    expect(trip.indexOf('<PositionLine')).toBeLessThan(trip.indexOf('{shortBar ? null'));
    expect(trip.indexOf('label="Turn on position"')).toBeLessThan(trip.indexOf('{shortBar ? null'));
    expect(chrome).toContain("label={more.expanded ? 'Show less' : 'Show more'}");
  });

  it('keeps the sheets\' last control clear of the system navigation bar', () => {
    expect(chrome.match(/paddingBottom: GUTTER \+ insets\.bottom/g)).toHaveLength(2);
    expect(chrome.match(/const insets = useSafeAreaInsets\(\);/g)).toHaveLength(2);
  });
});
