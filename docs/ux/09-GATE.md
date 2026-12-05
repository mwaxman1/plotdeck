# 09 — Gate

The self-gate of `03-DELIVERABLE-SPEC.md` §4, run in this worktree on 2026-11-10 at commit `aabbe4b`, branch
`docs-ux-v1`. Every block below is a command and the output it actually produced; the file was assembled by a
script that ran each command and pasted its output. Nothing in a block was typed by hand. The script is kept in a scratch directory outside the repository (`/tmp/plotdeck-gate/gate.py`), because the contract allows changes only under `docs/ux/`; every shell command it ran is printed in full, and its two Python passes (headings, citations) are described where they appear.

## Checks run

### Check 1 — word floors

```
$ wc -w docs/ux/*.md
  3098 docs/ux/00-CANON.md
  2603 docs/ux/01-SCREEN-INVENTORY.md
  6385 docs/ux/02-FEATURE-SET.md
  4780 docs/ux/03-DESIGN-SYSTEM.md
  2773 docs/ux/04-EXPERIENCE-MODEL.md
 10647 docs/ux/05-SCREEN-SPECS.md
  4897 docs/ux/06-FLOWS.md
  3343 docs/ux/07-STATES-AND-COPY.md
  2175 docs/ux/08-DECISIONS.md
  5135 docs/ux/09-GATE.md
   466 docs/ux/README.md
 46302 total
```

| File | Words | Floor | Result |
|---|---|---|---|
| `00-CANON.md` | 3098 | 800 | PASS |
| `01-SCREEN-INVENTORY.md` | 2603 | 1200 | PASS |
| `02-FEATURE-SET.md` | 6385 | 4000 | PASS |
| `03-DESIGN-SYSTEM.md` | 4780 | 3000 | PASS |
| `04-EXPERIENCE-MODEL.md` | 2773 | 2000 | PASS |
| `05-SCREEN-SPECS.md` | 10647 | 6000 | PASS |
| `06-FLOWS.md` | 4897 | 3000 | PASS |
| `07-STATES-AND-COPY.md` | 3343 | 2000 | PASS |
| `08-DECISIONS.md` | 2175 | 600 | PASS |
| `09-GATE.md` | 5135 | 300 | PASS |
| `README.md` | 466 | 200 | PASS |

This file's own count is taken by the same command after the file was written; the script writes the file, counts, and rewrites the block until the number stops changing.

Required headings, present and in the order `03-DELIVERABLE-SPEC.md` §2 gives (checked by position in each file):

```
$ python3 gate.py  (heading pass: exact-line match of each required heading, positions ascending)
00-CANON.md: 8 required headings, all present: yes, in order: yes
01-SCREEN-INVENTORY.md: 5 required headings, all present: yes, in order: yes
02-FEATURE-SET.md: 6 required headings, all present: yes, in order: yes
03-DESIGN-SYSTEM.md: 9 required headings, all present: yes, in order: yes
04-EXPERIENCE-MODEL.md: 5 required headings, all present: yes, in order: yes
07-STATES-AND-COPY.md: 5 required headings, all present: yes, in order: yes
08-DECISIONS.md: 2 required headings, all present: yes, in order: yes
06-FLOWS.md: 9 required headings, all present: yes, in order: yes
```

```
$ grep -c '^## Flow: ' docs/ux/06-FLOWS.md; grep -c '^### Abort and undo' docs/ux/06-FLOWS.md
9
9
```

### Check 2 — screen-count reconciliation

```
$ grep -c '^### ' docs/ux/05-SCREEN-SPECS.md
29
```

```
$ grep -c -E '^\| [0-9]+ \| .* \| (EXISTS|NEW) \|' docs/ux/01-SCREEN-INVENTORY.md
29
```

```
$ grep -c -E '^\| [0-9]+ \| .* \| EXISTS \|' docs/ux/01-SCREEN-INVENTORY.md; grep -c -E '^\| [0-9]+ \| .* \| NEW \|' docs/ux/01-SCREEN-INVENTORY.md
27
2
```

```
$ find apps/mobile/app -name '*.tsx' ! -name '_layout.tsx' | wc -l
27
```

The three numbers: **29** screen sections in `05-SCREEN-SPECS.md`, **29** screens in `01-SCREEN-INVENTORY.md` §2, **27** route files in the app. Reconciliation: 29 = 27 rows marked `EXISTS` (one per route file) + 2 rows marked `NEW`. Result: PASS.

Every existing route file is named in exactly one inventory row and one spec heading:

```
$ for f in $(find apps/mobile/app -name '*.tsx' ! -name '_layout.tsx' | sed 's|apps/mobile/||'); do a=$(grep -c -F "\`$f\` |" docs/ux/01-SCREEN-INVENTORY.md); b=$(grep -c -F " — \`$f\`" docs/ux/05-SCREEN-SPECS.md); [ "$a" = 1 ] && [ "$b" = 1 ] || echo "MISMATCH $f inventory=$a specs=$b"; done; echo checked
checked
```

Each screen section carries its four parts and its twelve state rows:

```
$ for h in 'Layout at 360dp' 'Landscape' 'States' 'Copy'; do printf '%s: ' "$h"; grep -c "^## $h\$" docs/ux/05-SCREEN-SPECS.md; done; printf 'state rows: '; grep -c '^| S[01][0-9] |' docs/ux/05-SCREEN-SPECS.md; printf 'closing heading: '; grep -c '^## Screen count reconciliation$' docs/ux/05-SCREEN-SPECS.md
Layout at 360dp: 29
Landscape: 29
States: 29
Copy: 29
state rows: 348
closing heading: 1
```

### Check 3 — one dialect

Scope: the ten documents other than this one. This file has to name the terms in order to search for them, so it is excluded by name. The ban section is `00-CANON.md` from line 189 (`## 8. Bans and why they are wrong here`) to the end of that file; hits there are excluded by the `awk` filter. Matching is whole-word (`grep -w`), case-insensitive except for the two all-capital terms.

```
$ for t in "dashboard" "insights" "hamburger" "drawer" "streak" "badge" "leaderboard" "chat" "AI assistant" "ready" "connected" "splash" "onboarding" "paywall" "subscribe"; do printf '%s: ' "$t"; grep -n -i -w -- "$t" docs/ux/0[0-8]-*.md docs/ux/README.md | awk -F: '!($1=="docs/ux/00-CANON.md" && $2>=189)' | wc -l; done; for t in OK XP; do printf '%s: ' "$t"; grep -n -w -- "$t" docs/ux/0[0-8]-*.md docs/ux/README.md | awk -F: '!($1=="docs/ux/00-CANON.md" && $2>=189)' | wc -l; done
dashboard: 0
insights: 0
hamburger: 0
drawer: 0
streak: 0
badge: 0
leaderboard: 0
chat: 0
AI assistant: 0
ready: 0
connected: 14
splash: 0
onboarding: 0
paywall: 0
subscribe: 0
OK: 0
XP: 0
```

Terms with hits outside the ban section: `connected`.

```
$ grep -n -i -w -- 'connected' docs/ux/0[0-8]-*.md docs/ux/README.md | awk -F: '!($1=="docs/ux/00-CANON.md" && $2>=189)' | while IFS= read -r l; do printf '%s  …%s…\n' "$(echo "$l" | cut -d: -f1,2)" "$(echo "$l" | grep -o -i -- '.\{0,26\}\bconnected\b.\{0,26\}' | head -1 | sed 's/|/¦/g')"; done
docs/ux/00-CANON.md:125  … S03 ¦ no fix ¦ S09 ¦ not connected ¦…
docs/ux/00-CANON.md:134  …ate** — `available`, `not connected`, `unsupported`, `unteste…
docs/ux/05-SCREEN-SPECS.md:170  …nfigured: state line `NOT CONNECTED TO A CREW SERVICE`, link-…
docs/ux/05-SCREEN-SPECS.md:205  …and Instrument rows: `not connected`. Banks: `unavailable` ¦…
docs/ux/05-SCREEN-SPECS.md:407  … ¦ Ledger link state `not connected` on every row ¦…
docs/ux/05-SCREEN-SPECS.md:477  …ng state: link state `not connected` on every ledger row ¦…
docs/ux/05-SCREEN-SPECS.md:510  … state: every source `not connected` ¦…
docs/ux/05-SCREEN-SPECS.md:578  …8:¦ S09 ¦ Link state `not connected` ¦…
docs/ux/05-SCREEN-SPECS.md:1017  …state before `Load`: `not connected` ¦…
docs/ux/06-FLOWS.md:185  …unreachable service: `NOT CONNECTED TO A CREW SERVICE` and th…
docs/ux/07-STATES-AND-COPY.md:24  …ND-COPY.md:24:¦ S09 ¦ not connected ¦ per capability: no sess…
docs/ux/07-STATES-AND-COPY.md:173  …ervice unreachable ¦ `NOT CONNECTED TO A CREW SERVICE` ¦ NEW …
docs/ux/08-DECISIONS.md:63  …asks for `available / not connected / unsupported / untested`…
docs/ux/08-DECISIONS.md:65  …s words, among them `"NOT CONNECTED"` and `"UNTESTED"`, in th…
```

```
$ grep -n -i -w -- 'connected' docs/ux/0[0-8]-*.md docs/ux/README.md | awk -F: '!($1=="docs/ux/00-CANON.md" && $2>=189)' | grep -v -i 'not connected' | wc -l
0
```

Justification, one line: every `connected` hit is the phrase `not connected` — the link-state word of `docs/build/07` §5 and state S09, which `02-CONSTRAINTS.md` §5 item 7 requires on every screen; it is the negation of the banned cue, and the count of hits that are *not* that phrase is the number printed above.

The same scan without whole-word matching, for transparency (substring hits that are other words):

```
$ for t in ready connected chat badge; do printf '%s: ' "$t"; grep -n -i -- "$t" docs/ux/0[0-8]-*.md docs/ux/README.md | awk -F: '!($1=="docs/ux/00-CANON.md" && $2>=189)' | cut -d: -f3- | grep -o -i -- "[a-z_-]*$t[a-z_-]*" | tr 'A-Z' 'a-z' | sort | uniq -c | tr -s ' ' | tr '\n' ';'; echo; done
ready:  22 already; 1 ready_disarmed;
connected:  16 connected; 1 connected_unverified; 1 disconnected;
chat: 
badge: 
```

Occurrences are counted here, lines above. `already` is not the banned cue word; `disconnected`, `connected_unverified` and `ready_disarmed` are the `docs/build/03` §5 state names `DISCONNECTED`, `CONNECTED_UNVERIFIED` and `READY_DISARMED`, quoted once in `00-CANON.md` §5 to map them to interface labels.

Result: PASS.

### Check 4 — canon consistency

Counts per file of each canon value. The first column of numbers is `00-CANON.md`.

```
$ printf 'tab order string in canon: '; grep -c 'Chart, Trips, Library, Crew, Boat' docs/ux/00-CANON.md; for t in Chart Trips Library Crew Boat; do printf '%-8s' "$t"; for f in docs/ux/0[0-8]-*.md docs/ux/README.md; do printf '%5s' "$(grep -o -w "$t" $f | wc -l)"; done; echo; done
tab order string in canon: 1
Chart       9   21   15   12   12   18   10    1    1    0
Trips       4    6    2    0    8    4    4    0    3    0
Library     4    7    1    1    3    7    8    1    2    0
Crew        7    8    4    3    6    8    4    0    5    0
Boat        5   13    7    3    3    5    4    3    5    0
```

```
$ for h in '#F1F3F2' '#FBFCFB' '#14181B' '#454C52' '#0A5CA8' '#FFFFFF' '#8A5600' '#B3261E' '#0F1315' '#171D20' '#E9ECEF' '#A9B2B9' '#6CB6FF' '#E8A83E' '#FF7A6B'; do printf '%-9s' "$h"; for f in docs/ux/0[0-8]-*.md docs/ux/README.md; do printf '%4s' "$(grep -o -- "$h" $f | wc -l)"; done; echo; done
#F1F3F2     1   0   0   1   0   0   0   0   0   0
#FBFCFB     1   0   0   1   0   0   0   0   0   0
#14181B     1   0   0   1   0   0   0   0   0   0
#454C52     1   0   0   1   0   0   0   0   0   0
#0A5CA8     1   0   0   1   0   0   0   0   0   0
#FFFFFF     1   0   0   1   0   0   0   0   0   0
#8A5600     1   0   0   1   0   0   0   0   0   0
#B3261E     1   0   0   1   0   0   0   0   0   0
#0F1315     2   0   0   2   0   0   0   0   0   0
#171D20     1   0   0   1   0   0   0   0   0   0
#E9ECEF     1   0   0   1   0   0   0   0   0   0
#A9B2B9     1   0   0   1   0   0   0   0   0   0
#6CB6FF     1   0   0   1   0   0   0   0   0   0
#E8A83E     1   0   0   1   0   0   0   0   0   0
#FF7A6B     1   0   0   1   0   0   0   0   0   0
```

Eight palette fields in two palettes are sixteen values; `#0F1315` serves as both night `canvas` and night `accentText`, so fifteen distinct hexes are listed. Each agrees with `apps/mobile/src/theme/palette.ts`:

```
$ for h in '#F1F3F2' '#FBFCFB' '#14181B' '#454C52' '#0A5CA8' '#FFFFFF' '#8A5600' '#B3261E' '#0F1315' '#171D20' '#E9ECEF' '#A9B2B9' '#6CB6FF' '#E8A83E' '#FF7A6B'; do printf '%s in palette.ts: %s\n' "$h" "$(grep -c -- "$h" apps/mobile/src/theme/palette.ts)"; done
#F1F3F2 in palette.ts: 1
#FBFCFB in palette.ts: 1
#14181B in palette.ts: 1
#454C52 in palette.ts: 1
#0A5CA8 in palette.ts: 1
#FFFFFF in palette.ts: 2
#8A5600 in palette.ts: 2
#B3261E in palette.ts: 1
#0F1315 in palette.ts: 3
#171D20 in palette.ts: 1
#E9ECEF in palette.ts: 1
#A9B2B9 in palette.ts: 1
#6CB6FF in palette.ts: 1
#E8A83E in palette.ts: 2
#FF7A6B in palette.ts: 1
```

No other colour value appears anywhere in the set:

```
$ grep -o -h -E '#[0-9A-Fa-f]{6}\b' docs/ux/0[0-8]-*.md docs/ux/README.md | sort -u | grep -v -x -F -e '#F1F3F2' -e '#FBFCFB' -e '#14181B' -e '#454C52' -e '#0A5CA8' -e '#FFFFFF' -e '#8A5600' -e '#B3261E' -e '#0F1315' -e '#171D20' -e '#E9ECEF' -e '#A9B2B9' -e '#6CB6FF' -e '#E8A83E' -e '#FF7A6B' | wc -l
0
```

```
$ for v in '360dp' '48dp' 'SIMULATED — NO MOTOR CONTROL' 'PROP STATE: UNKNOWN'; do printf '%-30s' "$v"; for f in docs/ux/0[0-8]-*.md docs/ux/README.md; do printf '%4s' "$(grep -o -- "$v" $f | wc -l)"; done; echo; done
360dp                            1   0   0   2   0  32   0   0   0   1
48dp                             4   0   0  14   1   1   0   0   1   0
SIMULATED — NO MOTOR CONTROL   1   0   0   0   0   1   1   2   1   0
PROP STATE: UNKNOWN              1   0   0   0   1   0   2   3   0   0
```

The probes below read the ten documents other than this one, because this file contains the probe patterns themselves.

Contradiction probes — a second design width, a banner or prop string in another spelling, a tab list in another order, a touch target under the floor:

```
$ printf 'other design widths (375|390|393|412|414dp): '; grep -o -h -E '\b(375|390|393|412|414) ?dp\b' docs/ux/0[0-8]-*.md docs/ux/README.md | wc -l; printf 'banner variants: '; grep -o -h -E 'SIMULATED ?[-:–] ?NO MOTOR' docs/ux/0[0-8]-*.md docs/ux/README.md | wc -l; printf 'PROP STATE: followed by anything but UNKNOWN: '; grep -o -h -E 'PROP STATE: [A-Za-z]+' docs/ux/0[0-8]-*.md docs/ux/README.md | grep -v 'PROP STATE: UNKNOWN' | wc -l; printf 'five tab names listed in another order: '; grep -o -h -E '(Chart|Trips|Library|Crew|Boat), (Chart|Trips|Library|Crew|Boat), (Chart|Trips|Library|Crew|Boat), (Chart|Trips|Library|Crew|Boat),? (and )?(Chart|Trips|Library|Crew|Boat)' docs/ux/0[0-8]-*.md docs/ux/README.md | grep -v 'Chart, Trips, Library, Crew, Boat' | wc -l; printf 'distinct dp values used: '; grep -o -h -E '\b[0-9]+dp\b' docs/ux/0[0-8]-*.md docs/ux/README.md | sort -u -n | tr '\n' ' '; echo
other design widths (375|390|393|412|414dp): 0
banner variants: 0
PROP STATE: followed by anything but UNKNOWN: 0
five tab names listed in another order: 0
distinct dp values used: 1dp 2dp 4dp 8dp 16dp 24dp 32dp 48dp 56dp 64dp 72dp 96dp 200dp 272dp 280dp 320dp 328dp 360dp 780dp 
```

The only values under 48dp are structural, not targets: the 32dp pack strip, whose tap height is stated as 48dp where it is defined (`03-DESIGN-SYSTEM.md` §4), and spacing or stroke sizes.

Result: PASS.

### Check 5 — clean tree

```
$ git status --short
?? docs/ux/
```

```
$ git status --short --untracked-files=all | grep -v '^?? docs/ux/' | wc -l
0
```

Run before the commit, so the set shows as untracked. Only `docs/ux/` paths appear. Result: PASS.

### Additional checks, beyond the five required

**Citations resolve.** Every backticked `path:line` whose path can be resolved is checked for an existing file and a line number inside it. Short forms used inside a screen section (`chart.tsx:257`) are resolved when the file name is unique under `apps/mobile`; ambiguous short forms (`[id].tsx`) and bare continuations (`:504`) are counted, not checked.

```
$ python3 gate.py  (citation pass)
full-path citations checked: 440
short-form citations resolved and checked: 178
ambiguous short forms not checked: 20
failures: 0
```

This proves the cited files and line ranges exist. It does not prove that the text at each line says what the sentence around the citation claims; that was read by eye while writing and is listed under known gaps.

**Readiness tally** quoted in `02-FEATURE-SET.md` §2:

```
$ awk -F'|' '/^\| F-[A-Z]+-[0-9]+ \| (IMPLEMENTED-UNVERIFIED|PARTIAL|FIXTURE-ONLY|READ-ONLY|NOT BUILT|BLOCKED ON HARDWARE) /{gsub(/^ +| +$/,"",$3); c[$3]++; n++} END{for(k in c) print c[k], k; print n, "total"}' docs/ux/02-FEATURE-SET.md | sort -k2
6 BLOCKED ON HARDWARE
9 FIXTURE-ONLY
31 IMPLEMENTED-UNVERIFIED
7 NOT BUILT
12 PARTIAL
3 READ-ONLY
68 total
```

```
$ printf 'feature rows in the register: '; sed -n '/^## 1\. Feature register/,/^## 2\. /p' docs/ux/02-FEATURE-SET.md | grep -c '^| F-'; printf 'owner decisions: '; grep -c '^\*\*D[0-9]* — ' docs/ux/08-DECISIONS.md; printf 'numbered rules: '; grep -c '^- \*\*R[0-9]*\*\*' docs/ux/00-CANON.md; printf 'bans argued: '; grep -c '^- \*\*B[0-9]* — ' docs/ux/00-CANON.md
feature rows in the register: 68
owner decisions: 18
numbered rules: 24
bans argued: 13
```

```
$ printf 'rows in the stage-by-feature table: '; sed -n '/^\*\*Stage by feature/,/^## 6\. /p' docs/ux/02-FEATURE-SET.md | grep -c '^| F-'; printf 'register IDs missing from it: '; comm -23 <(sed -n '/^## 1\. Feature register/,/^## 2\. /p' docs/ux/02-FEATURE-SET.md | grep -o '^| F-[A-Z]*-[0-9]*' | sort) <(sed -n '/^\*\*Stage by feature/,/^## 6\. /p' docs/ux/02-FEATURE-SET.md | grep -o '^| F-[A-Z]*-[0-9]*' | sort) | wc -l
rows in the stage-by-feature table: 68
register IDs missing from it: 0
```

**State cells that say the screen does not change** (a designed answer, counted so the reader can weigh it):

```
$ printf 'all state cells: '; grep -c '^| S[01][0-9] |' docs/ux/05-SCREEN-SPECS.md; printf 'cells opening with chrome only / no effect / not applicable / none / not reachable / identical / never shown: '; grep -c -i -E '^\| S[01][0-9] \| (Chrome only|No effect|Not applicable|None|Not reachable|Identical|Never shown)' docs/ux/05-SCREEN-SPECS.md
all state cells: 348
cells opening with chrome only / no effect / not applicable / none / not reachable / identical / never shown: 184
```

**Baseline re-measured** against `01-APP-STATE.md`:

```
$ git rev-parse --short HEAD; git branch --show-current; find apps/mobile/app -name '*.tsx' | wc -l; find apps/mobile/app -mindepth 2 -name '*.tsx' | wc -l; find apps/mobile/src -name '*.ts*' | wc -l; find apps/mobile/app apps/mobile/src -name '*.ts*' -exec cat {} + | wc -l; find apps/mobile/test -name '*.test.ts*' | wc -l; wc -l docs/build/*.md | tail -1
aabbe4b
docs-ux-v1
29
23
73
13854
47
  1511 total
```

**Trial run of the two copy greps defined under hard question H**, against the app as it is today:

```
$ grep -rn -o -E "[0-9]+(\.[0-9]+)? ?(ft|fathoms|kn|mph|nm|km|mi|m|%|V|Ah|°C|°F|dB|bars?)\b[^a-zA-Z_(]" apps/mobile/app apps/mobile/src/ui --include=*.tsx | grep -v -E "(fontSize|lineHeight|width|height|radius|padding|gap|opacity|size|duration|zoom|top|left|right|bottom|flex|Width|Height)" | cut -c1-120
apps/mobile/app/(tabs)/crew.tsx:132:1 km 
```

One hit: the sentence explaining that the approximate setting rounds to about that distance. It is an explanation of a rounding rule, not a measurement.

```
$ grep -rn -i -w -E 'ready|connected|stopped|armed|online|synced|safe|verified' apps/mobile/app --include=*.tsx | wc -l; grep -rn -i -w -E 'ready|connected|stopped|armed|online|synced|safe|verified' apps/mobile/app --include=*.tsx | cut -d: -f1 | sort | uniq -c | tr -s ' ' | tr '\n' ';'
30
 1 apps/mobile/app/boat/garmin.tsx; 1 apps/mobile/app/boat/instruments.tsx; 6 apps/mobile/app/boat/motor.tsx; 1 apps/mobile/app/boat/settings.tsx; 1 apps/mobile/app/chart/clearance.tsx; 5 apps/mobile/app/chart/packs.tsx; 4 apps/mobile/app/command.tsx; 1 apps/mobile/app/_layout.tsx; 3 apps/mobile/app/mark/new.tsx; 2 apps/mobile/app/review.tsx; 2 apps/mobile/app/route/[id].tsx; 1 apps/mobile/app/(tabs)/chart.tsx; 2 apps/mobile/app/weather.tsx;
```

These lines mix identifiers, negated statements and state names and need a person to read each one; the grep finds candidates, it does not judge them. Reviewing them is a Stage 0 task and was NOT RUN as part of this gate.

## Hard-question map

| Question | Answered in |
|---|---|
| **A. Inventory and IA** | `01-SCREEN-INVENTORY.md` §2 (the 29-screen table, tabs and stack routes, delta **+2**), §3 (reachability, at most two taps from a tab), §4–§5 (gaps, missing, dead); `05-SCREEN-SPECS.md`, closing `## Screen count reconciliation`; navigation rules in `00-CANON.md` §2 |
| **B. The four contexts** | `04-EXPERIENCE-MODEL.md` §2 (the contexts) and §4 (what changes in density, target size, type scale, control placement and copy; the ten things that never change); `03-DESIGN-SYSTEM.md` §9 and `00-CANON.md` §4 (density modes) |
| **C. Status and authority** | `03-DESIGN-SYSTEM.md` §5, "The status rail and status sheet" (fields, priority order, escalation rule per field, the one-tap sheet); `07-STATES-AND-COPY.md` §3 (every string, including `UNKNOWN` and the stop-not-confirmed case); `00-CANON.md` §5 |
| **D. The chart-first canvas** | `05-SCREEN-SPECS.md`, section "Chart" (viewport by state, layer control, overlap list, north-up and course-up, missing pack, overzoom, stale fix, no fix); `03-DESIGN-SYSTEM.md` §4 (viewport and overlay budget) and §6 (map symbols, absence drawn as absence); `07-STATES-AND-COPY.md` §3, "Chart" |
| **E. The feature set** | `00-CANON.md` §6 (IDs); `02-FEATURE-SET.md` §1 (register with requirement IDs and work streams), §2 (readiness with evidence), §3 (data and permissions), §4 (safety class), §5 (stage), §6 (not building) |
| **F. The honest-state matrix** | `05-SCREEN-SPECS.md`, the `## States` and `## Copy` parts of all 29 sections (348 state rows); `07-STATES-AND-COPY.md` §1 and §3 |
| **G. The flows** | `06-FLOWS.md`, nine `## Flow:` sections, each with tap counts, a "Refuses when" column and `### Abort and undo` |
| **H. The gates** | this file, immediately below |

Eight questions, eight answers.

### H in full — what makes a screen verifiably done

A screen is done when every line below has evidence filed under `docs/test-results/` with the build hash and the device. Until then its status is "implemented, unverified".

| # | Check | How | Pass condition |
|---|---|---|---|
| H1 | Renders at 360dp portrait | screenshot on the S22 (1080×2340, 480 dpi) of each state in the screen's `## States` table that can be produced | no clipped or truncated text; one filled action; chrome present |
| H2 | Renders in landscape | the same states at 780×360dp | the layout in the screen's `## Landscape` part; primary action visible without scrolling |
| H3 | Font scale 1.4× | OS font size raised; screenshots | no truncation; status rail slots 1–3 on the first row |
| H4 | Font scale 200% | OS maximum; screenshots | every control reachable by scrolling; no overlap; no fixed-height clipping |
| H5 | Day and night | each state in both palettes | every state word legible; no state distinguishable only by colour, checked on a greyscale copy |
| H6 | TalkBack order | walk the screen with TalkBack on | order banner → status rail → back row → title → content → primary action → tabs; every control has a label; results are announced |
| H7 | Target sizes | layout bounds from a UI hierarchy dump | every touchable at least 48dp in both dimensions, 8dp apart; 64dp for one-action capture; 72dp for a qualified motor control |
| H8 | Measured contrast | `test/contrast.test.ts` for token pairs; for overlays on the map, sampled from the screenshots | 4.5:1 for text, 3:1 for essential non-text |
| H9 | No fabricated strings | `grep -rn -o -E "[0-9]+(\.[0-9]+)? ?(ft\|fathoms\|kn\|mph\|nm\|km\|mi\|m\|%\|V\|Ah\|°C\|°F\|dB\|bars?)\b[^a-zA-Z_(]" apps/mobile/app apps/mobile/src/ui --include=*.tsx`, style lines filtered out; plus the existing coordinate guard in `test/ux-states.test.tsx` | every hit is a policy constant or an explanation, never a displayed measurement |
| H10 | No affirmative cue words | `grep -rn -i -w -E 'ready\|connected\|stopped\|armed\|online\|synced\|safe\|verified' apps/mobile/app --include=*.tsx`, each hit read by a person | none presents an unobserved state as fact |
| H11 | States match the spec | each row S01–S12 of the screen's table compared with the screenshot | the string shown is the string specified |
| H12 | Chart only: viewport share | map height divided by the height left after chrome and tab bar | at least 0.5 collapsed |
| H13 | Reduced motion | OS setting on | no sliding sheets, no animated camera |
| H14 | Interruption | background and foreground, rotate, process kill, on each state with unsaved input | input preserved; nothing resumed |
| H15 | Unit and regression suites | `npm run typecheck`, `npm test` | pass; no existing test weakened without its owner decision |

What this spec cannot verify without a device in hand — stated once, plainly:

- Any pixel. No screenshot was taken and no layout was measured. Every dimension marked NEW is unverified.
- The chart viewport share today and after the change (H12), the tab-bar height, safe-area insets, and where this MapLibre build draws its scale bar and compass.
- Behaviour at 1.4× and 200% font scale, and in landscape.
- TalkBack order and announcements; whether hidden stack titles are announced.
- Contrast of overlay controls against a real chart pack, in daylight and at dusk.
- Missed-tap rate with a wet or gloved hand; reach of a control placed under the status rail.
- Everything on iPhone: no build exists and no model is recorded.
- Every Stage 4 string and control: the interface they describe may not be built until hardware gates that have not been run are recorded.
- Whether the measured thresholds this set leaves as `UNKNOWN` (stop window, steer timeout, underway speed) have workable values.

## Known gaps

**Discrepancies between the brief and what the commands returned** (the command wins in each case):

1. `01-APP-STATE.md` §2 gives "nested stack screens: 18". `find apps/mobile/app -mindepth 2 -name '*.tsx' | wc -l` returns 23, which includes `app/(tabs)/_layout.tsx`. Stack routes in sub-directories are 17; with the 5 at the top level of `app/` there are 22 stack routes. The total of 27 screen routes is unaffected.
2. `02-CONSTRAINTS.md` §1 places the ban section at `00-CANON.md` §7; `03-DELIVERABLE-SPEC.md` §2 lists it as the eighth required heading. The binding contract was followed: rules are §7, bans are §8.
3. `01-APP-STATE.md` §1 names the path `the repository root` on `main`. This run was made in the worktree it was dispatched to, on branch `docs-ux-v1`, at the same commit `aabbe4b`.
4. The brief speaks of "the eight palette hexes". The palette has eight colour fields in each of two palettes; all sixteen values are in the canon and checked above.
5. `01-APP-STATE.md` §3 says `docs/build/07` §5 defines the ledger states. The code renders the six maturity words of `docs/build/09` §1 instead. The canon keeps both as separate columns (decision D9).
6. `CLAUDE.md` and the screen's own copy say the motor diagnostic has no byte sender; `app/boat/motor.tsx:268-273` offers a control that transmits. Recorded as decision D1, not resolved here.

**What was not opened, and what leans on it:**

- Of `docs/build/`: files 01, 02, 07, 09 and 13 were read in full; 12 was skimmed for its slice table; 03, 04, 05, 06, 08, 10 and 11 were not opened. Statements about the `docs/build/03` §5 state machine come from the quotations of it in `docs/build/13`.
- Of `docs/test-results/`: eight reports were opened, each for its first lines and its NOT RUN lines — `wp05c-live-motor-run-2026-10-05`, `wp06a-encoder-2026-10-05`, `wp06b-prop-state-2026-10-05`, `wp06c-off-frame-hunt-2026-10-05`, `wp-ux-states-2026-09-28`, `wp-a11y-2026-09-28`, `wpux-first-pass`, `wp13-s22-real-device-2026-09-29`. Readiness rows that cite `README.md` rest on its status table, not on the report behind it.
- Of `apps/mobile/src/`: every file under `app/` was read in full, together with `src/ui/*`, `src/theme/palette.ts`, `src/status/*`, `src/state/*`, `src/buildmode.ts`, `src/bootflow.ts`, `src/motor/motorState.ts` and `src/settings.ts` (first 60 lines). Other modules were read only at the lines cited (for example `src/chartControls.ts:78-102`, `src/geo.ts:225-251`, `src/routeGuidance.ts:17-25`, `src/weather/types.ts:35-40,69-74`, `src/sonar/live.ts:3-10`, `src/power.ts:80-84`). Behaviour inside `src/db`, `src/chart`, `src/garmin`, `src/sonar`, `src/voice`, `src/sync`, `src/media.ts` and `src/backup.ts` is described only as far as the screens that call them show it.
- The three remediation specs under `specs/` were read for their headings and opening paragraphs.

**What was not run:**

- `npm ci`, `npm run typecheck`, `npm test` and the Python unit tests: NOT RUN. No application file changed, so they were not needed to protect anything; they are also no evidence for this set.
- No build, no emulator, no device, no screenshot, no network request.
- Hard-question checks H1–H14: NOT RUN. They are the definition of done for the implementation, not for this document.
- When this gate ran the set was uncommitted, as check 5 shows; the commit follows the gate. Nothing was pushed: the deliverable contract says no network.

**Independent review.** Before the commit the set was given to a separate reviewer on a different model (it reported itself as Claude Sonnet 5.5), read-only, with nothing but the eleven files and the four brief files as acceptance criteria.

- Round 1, on the revision whose combined SHA-256 (of `sha256sum docs/ux/*.md`) began `fc92f4af`: **FAIL**, 17 findings. The two that broke binding rules were real: three owner decisions did not name tests their options would change, and no stage was given per feature. A third was a false sentence in this file saying the branch was already committed.
- What was changed in response: D1, D3, D4, D5 and D9 now name the tests (`test/motor-handshake.test.ts`, `test/arbiter.test.ts`, `test/sonar-live.test.ts`, `test/capability.test.ts`); D18 was added after the reviewer's finding led to `test/media.test.ts:149-152`, which forbids sharing code in the Catch screen; `02-FEATURE-SET.md` §5 gained a stage row for every feature; the `PROP STATE` label is no longer attributed to screens that render `Prop state`; the `UNDERWAY` rail keeps the three fixed slots in order; the `FISHING` data size is defined in the canon; the status sheet rows agree between `03` and `07`; the Crew section restores four shipped controls and stops presenting cross-screen publishing as decided; the Boat tab's rows are stated as facts per area, not a verdict; `back row`, `escalation slot` and `crew service` are defined in the canon; flow 4 names the source of each behaviour and marks three items as proposals; four wording defects were corrected; this gate gained the heading-order pass and the two counts printed above.
- Round 2, on the corrected revision whose combined SHA-256 began `0c534608`: **PASS**. Sixteen of the seventeen findings were judged fixed and one partially fixed (the state cells, below). The reviewer re-derived the structural counts, the readiness tally, the decision, rule, ban and gap counts and the citation totals, opened every test line the decisions cite, and reported five lesser findings: the stage table and the staged prose in `02-FEATURE-SET.md` §5 disagreed in three places, one stage row promised a status-sheet row that no other file defines, and D9 overstated what `test/capability.test.ts:110` rejects.
- **Edited after the PASS, and not re-reviewed:** `02-FEATURE-SET.md` §5 (those staging inconsistencies), `08-DECISIONS.md` D9 (the wording about the test), and this file (this record). The PASS therefore covers the other eight files byte for byte and these three as they stood before those corrections. This gate was re-run after them.
- Not changed: 184 of 348 state cells still say the screen does not change in that state. The reviewer counted this against hard question F; the set treats it as the designed answer and now says so where "chrome only" is defined.
- The reviewer's own sampling: about 65 citations opened by hand and 186 quoted-string-to-line pairs checked by script, with one real mismatch cluster (the `PROP STATE` label), now corrected.

**Weak points of the documents themselves:**

- The citation check proves files and line ranges exist, not that each quoted string is at that line. Quotations were copied from tool output while reading; a line number may be off by one or two where a multi-line expression was cited by its first or last line.
- Short-form citations inside a screen section depend on the route file named in that section's heading.
- Strings marked NEW have not been tested for length at 200% font scale or in `UNDERWAY`.
- The extended tokens (overlay opacity, selected tint) have no measured contrast.
- The symbol set is limited to circles and lines by a constraint taken from `CLAUDE.md`; whether marker views are available in this MapLibre build was not investigated.
- Stage 4 content specifies an interface for hardware behaviour that has not been measured. It has slots where measurements belong and may need rewriting when they arrive.
- Readiness classes are a judgement applied row by row; two readers could class a few rows differently (for example F-MTR-03 and F-DEV-01).

## Run summary

| Check | Result |
|---|---|
| 1. Word floors (eleven files) | PASS |
| 2. Screen-count reconciliation (29 / 29 / 27) | PASS |
| 3. One dialect | PASS |
| 4. Canon consistency | PASS |
| 5. Clean tree | PASS |
| Extra: 618 citations resolve to real files and lines | PASS |

All five required checks pass, and the additional citation check passes.

Failure conditions of `03-DELIVERABLE-SPEC.md` §5, each stated plainly:

- A file missing or under its floor: **no** — eleven files, all above their floors (check 1).
- A reply describing the documents instead of creating them: **no** — the files are on disk under `docs/ux/`.
- A screen without a designed state matrix: **no** — 29 screens, 348 state rows, twelve per screen (check 2).
- Invented data, invented quotes, or an operative-looking motor control: **none found by these checks.** Format patterns use placeholders, quoted strings carry a `path:line`, and every motor control is specified as absent or disabled until its hardware gate. The checks cannot prove the absence of an error of reading; see known gaps.
- Fewer than eight answered hard questions: **no** — eight mapped above.
- Any application code, config, test or asset change: **no** — `git status --short` shows only `docs/ux/` (check 5).

What passing this gate does not mean: nothing here was rendered, measured on a device, or tested with a person. The gate verifies that the documents exist, agree with each other and point at real lines of the repository.
