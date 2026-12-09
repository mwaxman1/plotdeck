import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { searchFeatures } from '../../src/chart/featureIndex';
import { MIN_PLACE_QUERY, PLACE_ATTRIBUTION, SEARCH_KIND_LABELS, searchLocal, searchPlaces, type SearchResult } from '../../src/map/mapSearch';
import { useActivePack } from '../../src/chart/useActivePack';
import type { LatLon } from '../../src/geo';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { Field, Heading, ListRow, Notice, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

/** How long typing must pause before a place search goes online. */
const PLACE_DEBOUNCE_MS = 600;

function parseNear(raw: unknown): LatLon | null {
  const [lon, lat] = (typeof raw === 'string' ? raw : '').split(',').map(Number);
  return lon !== undefined && lat !== undefined && Number.isFinite(lon) && Number.isFinite(lat) ? { lat, lon } : null;
}

export default function ChartSearchScreen() {
  const { settings, lib, dataVersion } = useApp();
  const palette = PALETTES[settings.palette];
  const params = useLocalSearchParams<{ near?: string }>();
  const near = parseNear(params.near);
  const { pack, problem } = useActivePack();
  const [query, setQuery] = useState('');
  const local = useMemo(
    () =>
      searchLocal(query, {
        marks: lib.marks.list(),
        routes: lib.routes.allLatest(),
        catches: lib.catches.list(),
        chart: pack === null || query.trim() === '' ? [] : searchFeatures(pack.index, query, 15),
      }),
    // dataVersion is a refresh signal for the library lists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, lib, pack, dataVersion],
  );
  const [places, setPlaces] = useState<{ readonly query: string; readonly results: readonly SearchResult[]; readonly error: string | null } | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_PLACE_QUERY) return setPlaces(null);
    let live = true;
    const t = setTimeout(() => {
      void searchPlaces(q, near, (url, init) => fetch(url, init)).then((r) => {
        if (live) setPlaces({ query: q, results: r.ok ? r.results : [], error: r.ok ? null : r.error });
      });
    }, PLACE_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // `near` is fixed for this screen visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const show = (r: SearchResult) =>
    router.dismissTo({ pathname: '/(tabs)/chart', params: { at: `${r.at.lon},${r.at.lat}`, pin: r.title, pinKind: r.kind, pinRef: r.ref ?? '' } });

  const q = query.trim();
  const waiting = q.length >= MIN_PLACE_QUERY && places?.query !== q;
  return (
    <>
      <Stack.Screen options={{ title: 'Search' }} />
      <Screen>
        <BackRow to="Chart" palette={palette} />
        <Heading palette={palette}>Search</Heading>
        <Field
          label="Place, mark, route, catch, chart object or position"
          value={query}
          onChangeText={setQuery}
          placeholder="Oregon Inlet"
          autoFocus
          palette={palette}
        />
        {pack === null ? <SecondaryText palette={palette}>{problem ?? 'No chart pack active — chart objects are not searched.'}</SecondaryText> : null}
        {q !== '' && local.length === 0 ? <SecondaryText palette={palette}>Nothing on this phone matches.</SecondaryText> : null}
        {local.map((r) => (
          <ListRow key={r.key} title={r.title} subtitle={`${SEARCH_KIND_LABELS[r.kind]} · ${r.subtitle}`} onPress={() => show(r)} palette={palette} />
        ))}
        {q.length >= MIN_PLACE_QUERY ? (
          <>
            <Heading palette={palette}>Places</Heading>
            {waiting ? <SecondaryText palette={palette}>Searching places online…</SecondaryText> : null}
            {!waiting && places?.error != null ? <Notice text={places.error} palette={palette} /> : null}
            {!waiting && places?.error == null && places?.results.length === 0 ? <SecondaryText palette={palette}>No places found.</SecondaryText> : null}
            {(waiting ? [] : (places?.results ?? [])).map((r) => (
              <ListRow key={r.key} title={r.title} subtitle={r.subtitle === '' ? SEARCH_KIND_LABELS.place : r.subtitle} onPress={() => show(r)} palette={palette} />
            ))}
            <SecondaryText palette={palette}>{PLACE_ATTRIBUTION}. Your query and an area rounded to about 11 km are sent.</SecondaryText>
          </>
        ) : null}
      </Screen>
    </>
  );
}
