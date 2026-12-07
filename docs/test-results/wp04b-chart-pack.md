# WP-04b — OBX / NE North Carolina chart pack

Actual results only. Anything not executed is marked NOT RUN.

Status: **pack built from real NOAA ENC cells and verified by `verify.py`; app integration
typechecks and passes unit tests. Emulator walkthrough, S22 and iPhone NOT RUN. NOT COMMITTED.**
Planning pack, not for navigation. No motor transport exists; no command can reach a motor.

## Pipeline

`tools/chartpack/` (Python 3.11+, pinned in `requirements.txt`, run through `pipeline.py`):

| Stage | Tool | What it does |
| --- | --- | --- |
| region | `region.py` | Region polygon (OBX / NE NC) plus corridor |
| catalog | `catalog.py` | Reads NOAA `ENCProdCat.xml`, selects the cells that intersect the region, downloads and hashes each zip |
| extract | `extract.py` | Reads the S-57 cells (pyogrio/GDAL), keeps DSPM datum/unit metadata per cell |
| tiles | `tiles.py` | Vector tiles per scale band (zoom ranges below) |
| pack | `pack.py` | `style.json`, fonts, sprites, `coverage.geojson`, `feature-index.sqlite`, `hashes.json`, `manifest.json` |
| verify | `verify.py` | Seven checks (below); writes the result into the manifest |

## Pack identity (`chartpacks/obx-ne-nc/manifest.json`)

| Item | Value |
| --- | --- |
| id / version | `obx-ne-nc` / `20260925-ef9f9cdd` |
| Label | planning pack — not for navigation |
| Region bounds | -76.8, 34.8 → -75.3, 36.3 (pack bounds -76.8, 33.6 → -72.0, 38.4) |
| Source catalog | `https://www.charts.noaa.gov/ENCs/ENCProdCat.xml`, sha256 `77097f3e…80237f5`, dtValid 2026-09-25T04:53:41Z |
| Source retrieved / generated | 2026-09-26T01:35:40Z / 2026-09-26T01:38:41Z |
| Source cells | 196 accepted, 0 rejected (band 2: 1, band 3: 4, band 4: 25, band 5: 166) |
| Horizontal datum | WGS 84 (all cells) |
| Sounding datum | MLLW (cell level); local `M_SDAT` override seen: Low water (48 `M_SDAT` areas) |
| Height datum | Mean high water |
| Depth units | metres (all 196 cells) |
| totalBytes | 209,220,675 (budget 5 GiB, 1 GiB headroom) |
| Files listed with sha256 | 4,468 (4,458 tiles, 46,174,838 bytes) |

On disk: pack directory 213 MB (`du -sh`); `manifest.json` 779,932 bytes;
`feature-index.sqlite` 162,181,120 bytes. `tiles/` and `feature-index.sqlite` are
gitignored (regenerate with `tools/chartpack/pipeline.py`); manifest, style, fonts, sprites,
coverage and hashes are small enough to track.

### Scale bands

| Band | Name | Compilation scale | Cells | Zooms | Portrayed features |
| --- | --- | --- | --- | --- | --- |
| 2 | general | 1:700,000 | 1 | 5–8 | 1,776 |
| 3 | coastal | 1:180,000 | 4 | 7–10 | 4,793 |
| 4 | approach | 1:45,000, 1:90,000 | 25 | 9–12 | 28,921 |
| 5 | harbour | 1:12,000, 1:22,000 | 166 | 11–14 | 33,738 |

Style: 63 layers (per band: depth areas, unsurveyed, land, depth contours + labels,
shoreline, regulatory areas, cables, danger areas, soundings by zoom, dangers, lights,
buoys, beacons, names). Fonts: Inter Regular / SemiBold (Latin-1 glyphs).

### What the feature index holds

81,034 S-57 objects from 196 cells (all objects, including meta objects and classes the
style does not draw). Largest and navigation-relevant classes:

| Group | Classes (count) |
| --- | --- |
| Depth | SOUNDG soundings 36,998; DEPARE depth areas 3,289; DEPCNT depth contours 2,975; DRGARE dredged areas 307; UNSARE unsurveyed 85; SBDARE seabed 2,708 |
| Hazards | OBSTRN obstructions 1,549; WRECKS 578; UWTROC rocks 24; PILPNT piles 1,270; WATTUR turbulence 38; WEDKLP weed/kelp 45; CTNARE caution areas 376 |
| Aids | LIGHTS 1,074; DAYMAR 1,402; BCNLAT 1,070; BCNSPP 400; BOYLAT 345; BOYSPP 260; BOYSAW 9; RETRFL 250; FOGSIG 13; RTPBCN 2; TOPMAR 5 |
| Shore / land | COALNE 7,411; LNDRGN 4,126; LNDARE 2,372; SLCONS 2,710; RIVERS 3,218; BRIDGE 286; LNDMRK 157; BUISGL 293 |
| Regulated areas / routes | DMPGRD 148; FAIRWY 124; CBLARE 90; MIPARE 47; RESARE 25; RECTRC 52; TSSLPT 8; TSSBND 6; ACHARE 2; PRCARE 2; DWRTPT 2 |
| Cables / pipes | CBLOHD 72; CBLSUB 24; PIPARE 9; PIPSOL 5 |
| Facilities | MORFAC 67; SMCFAC 53; FSHFAC 11; CGUSTA 10; HRBFAC 8 |
| Meta | M_QUAL 1,180; M_NPUB 308; M_COVR 196; M_NSYS 196; M_SDAT 48; MAGVAR 307 |

Counts from `SELECT objl, count(*) FROM features GROUP BY objl` on the built index.

### Portrayal limitations (recorded in the manifest)

- Custom MapLibre portrayal, not S-52/ECDIS, not certified; does not inherit NOAA's
  certification of the source cells.
- Simplified symbols; light sectors, characters and ranges are not drawn (inspect the object).
- Depth shading uses fixed 0/2/5/10 m breaks; no user safety contour or safety depth.
- Soundings appear from their SCAMIN zoom; other objects are never thinned within a band.
- Features smaller than one tile unit can collapse at a band's lowest zooms.
- Coarser bands are overzoomed where no finer cell exists.
- Latin-1 labels only.
- Dense bathymetry is not proof of obstacle-free water.

## App integration

New: `apps/mobile/src/chart/` (manifest parsing, sha256, installer, pack store, feature
index queries, corridor, active-pack hook), screens `app/chart/packs.tsx`, `search.tsx`,
`clearance.tsx`, `feature/`; changes to `(tabs)/chart.tsx` and `src/db/migrations.ts`.
New test `apps/mobile/test/chartpack.test.ts` with fixtures in `test/fixtures/chartpack/`.

## Commands and results

| Command | Result | Where |
| --- | --- | --- |
| `python3 tools/chartpack/verify.py chartpacks/obx-ne-nc` | **PASS, 7/7**: manifest schema; file hashes; style references (tiles, glyphs, sprites); no thinning of safety objects at band max zoom; region edges covered; feature index search; size budget | Build session, recorded in `manifest.json` `verification` (verifiedAt 2026-09-26T01:38:42Z). Re-run on main after merge: **PASS, 7/7** (chartpack venv at `~/.hermes/cache/chartpack-venv`, `tools/chartpack/requirements.txt` pinned; tiles regenerated deterministically via `pipeline.py --region obx-ne-nc`) |
| `python3 -m unittest discover -s tools/chartpack/tests -p 'test_*.py'` | 17 tests OK | Build session. Re-run on main with the chartpack venv: **17 OK**. Requires the venv (`pyogrio`); system python lacks it |
| `python3 -m unittest discover -s tests -p 'test_*.py'` (protocol tools) | Ran 52, OK | Re-run for this report |
| `npm test` | 17 files, **158/158 passed** | Re-run for this report |
| `npx vitest run apps/mobile/test/chartpack.test.ts` | 25/25 passed | Re-run for this report |
| `npm run typecheck` | exit 0 | Re-run for this report |
| Android JS export (`expo export`) | bundled, 1,566 modules | Build session only |

## NOT RUN

- **APK build.** No `assembleRelease` was run for this package, so there is no APK hash.
- **In-app walkthrough on the Android emulator**: installing the pack, rendering it
  offline in airplane mode, band switching, feature inspect, search, clearance. Needs an
  emulator session.
- **Samsung S22 run.** NOT RUN.
- **iPhone run.** NOT RUN.
- Re-running `verify.py` and the 17 chart-pack Python tests in this worktree (no venv; see above).
