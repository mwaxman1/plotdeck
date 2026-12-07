import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';
import { dayRange } from '../../src/db/library';
import { mediaUri } from '../../src/expoMedia';
import { formatLatLon } from '../../src/geo';
import { gpxShareContent, libraryCompletion, libraryGpxData, libraryGpxFilename, type GpxData } from '../../src/exportPreview';
import { toGpx } from '../../src/gpx';
import { shareLibraryGpx } from '../../src/libraryShare';
import { emptyHeading, isFilterable, LIBRARY_TABS, SEGMENT_ACTION_LABEL, segmentAction, trulyEmpty, type LibraryTab } from '../../src/libraryView';
import { useApp } from '../../src/state/AppState';
import { CONTROL_GAP, FONT, PALETTES, SPACE, TOUCH_TARGET } from '../../src/theme/palette';
import { announce } from '../../src/ui/announce';
import { SharePreview } from '../../src/ui/SharePreview';
import { AppButton, EmptyState, Field, Heading, ListRow, Notice, OptionButton, Panel, Screen, SecondaryText } from '../../src/ui/Blocks';

const TABS = LIBRARY_TABS;
type Tab = LibraryTab;

export default function LibraryScreen() {
  const { settings, lib, dataVersion, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const [tab, setTab] = useState<Tab>('Routes');
  const [query, setQuery] = useState('');
  // undefined: every folder; '': routes filed in no folder.
  const [folder, setFolder] = useState<string | undefined>(undefined);
  const folders = useMemo(() => lib.routes.folders(), [lib, dataVersion]);
  // Date range and tag filters apply to marks and catches.
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [tag, setTag] = useState('');
  const filterable = isFilterable(tab);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const range = dayRange(fromDay, toDay);
  const filtered = filterable && (range === 'invalid' || fromDay.trim() !== '' || toDay.trim() !== '' || tag.trim() !== '');

  const rows = useMemo(() => {
    const filter = range === 'invalid' ? null : { ...range, tag };
    switch (tab) {
      case 'Routes':
        return lib.routes.list(query, folder).map((r) => ({
          key: r.id,
          title: r.name,
          subtitle: `${r.pointCount} point${r.pointCount === 1 ? '' : 's'} · ${r.revision === null ? 'draft only' : `revision ${r.revision}${r.hasDraft ? ' + unsaved draft' : ''}`}${r.folder === '' ? '' : ` · ${r.folder}`}${r.tags === '' ? '' : ` · ${r.tags}`}`,
          icon: 'git-commit-outline' as const,
          open: () => router.push({ pathname: '/route/[id]', params: { id: r.id } }),
        }));
      case 'Marks':
        return (filter === null ? [] : lib.marks.list(query, filter)).map((m) => ({
          key: m.id,
          title: m.name,
          subtitle: `${m.kind} · ${formatLatLon(m)}${m.tags === '' ? '' : ` · ${m.tags}`}`,
          icon: 'pin-outline' as const,
          open: () => router.push({ pathname: '/mark/[id]', params: { id: m.id } }),
        }));
      case 'Catches':
        return (filter === null ? [] : lib.catches.list({ ...filter, query })).map((c) => ({
          key: c.id,
          title: `${c.species === '' ? 'Species not recorded' : c.species}${c.count === 1 ? '' : ` ×${c.count}`}`,
          subtitle: `${new Date(c.capturedAt).toLocaleString()} · ${c.position === null ? 'no position' : formatLatLon(c.position)}`,
          icon: 'fish-outline' as const,
          // ponytail: one media query per listed catch; join in catches.list if lists grow slow.
          thumb: lib.catches.media(c.id).find((m) => m.thumb !== null)?.thumb ?? undefined,
          open: () => router.push({ pathname: '/catch/[id]', params: { id: c.id } }),
        }));
      case 'Trips':
        return lib.trips.list(query).map((t) => ({
          key: t.id,
          title: t.name,
          subtitle: `${new Date(t.startedAt).toLocaleDateString()}${t.endedAt === null ? ' · in progress' : ''}${t.targetSpecies === '' ? '' : ` · ${t.targetSpecies}`}`,
          icon: 'flag-outline' as const,
          open: () => router.push({ pathname: '/trip/[id]', params: { id: t.id } }),
        }));
      case 'Deleted':
        return lib
          .deleted()
          .filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase()))
          .map((d) => ({
            key: `${d.kind}-${d.id}`,
            title: `${d.kind}: ${d.name}`,
            subtitle: `Deleted ${new Date(d.deletedAt).toLocaleString()} · tap to restore`,
            icon: 'arrow-undo-outline' as const,
            open: () =>
              Alert.alert(`Restore ${d.kind}?`, d.name, [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Restore',
                  onPress: () => {
                    lib.restore(d);
                    touch();
                  },
                },
              ]),
          }));
      default: {
        const unhandled: never = tab;
        throw new Error(`unhandled library tab: ${String(unhandled)}`);
      }
    }
    // `range` is rebuilt every render; its inputs are the dependencies.
  }, [lib, dataVersion, tab, query, folder, touch, fromDay, toDay, tag]);

  // Export GPX first opens the share preview; the file is written and the share sheet opened
  // only from its confirm button, from exactly the data the preview was built from.
  const [pendingExport, setPendingExport] = useState<{ readonly name: string; readonly data: GpxData } | null>(null);
  function previewExport() {
    setPendingExport({ name: libraryGpxFilename(new Date()), data: libraryGpxData(lib) });
  }

  const action = segmentAction(tab);
  // A list that is empty because nothing was saved offers the segment's action inside the
  // empty state instead of above it, so the same button is never on screen twice.
  const emptyOffersAction = action !== null && rows.length === 0 && trulyEmpty(query, filtered);
  function runAction() {
    if (action === 'new-route') {
      const id = lib.routes.create(`Route ${lib.routes.list().length + 1}`);
      touch();
      router.push({ pathname: '/route/[id]', params: { id } });
    } else if (action === 'new-mark') {
      router.push('/mark/new');
    }
  }

  return (
    <Screen>
      <Heading palette={palette}>Library</Heading>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search names, folders, tags, species, notes"
        placeholderTextColor={palette.secondary}
        accessibilityLabel="Search the library"
        style={[styles.search, { color: palette.text, borderColor: palette.secondary }]}
      />
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <View key={t} style={styles.tab}>
            <OptionButton label={t} selected={tab === t} onPress={() => setTab(t)} palette={palette} />
          </View>
        ))}
      </View>
      {tab === 'Routes' && folders.length > 0 ? (
        <View style={styles.tabs}>
          {[
            { label: 'All folders', value: undefined },
            ...folders.map((f) => ({ label: f, value: f })),
            { label: 'No folder', value: '' },
          ].map((f, i) => (
            <View key={i} style={styles.tab}>
              <OptionButton label={f.label} selected={folder === f.value} onPress={() => setFolder(f.value)} palette={palette} />
            </View>
          ))}
        </View>
      ) : null}
      {action !== null && !emptyOffersAction ? <AppButton label={SEGMENT_ACTION_LABEL[action]} icon={action === 'new-route' ? 'add' : 'pin'} onPress={runAction} palette={palette} tone="primary" /> : null}
      <View style={styles.tabs}>
        <View style={styles.half}>
          <AppButton label="Import GPX" icon="download-outline" onPress={() => router.push('/import')} palette={palette} />
        </View>
        <View style={styles.half}>
          <AppButton
            label="Export GPX"
            icon="share-outline"
            onPress={previewExport}
            palette={palette}
          />
        </View>
      </View>
      {filterable ? (
        <>
          <AppButton
            label="Filters"
            icon={filtersOpen ? 'chevron-up' : 'chevron-down'}
            onPress={() => setFiltersOpen((o) => !o)}
            palette={palette}
            accessibilityHint={filtersOpen ? 'Hides the date range and tag filters.' : 'Shows the date range and tag filters.'}
          />
          {!filtersOpen && filtered && range !== 'invalid' ? <SecondaryText palette={palette}>Filters are on for this list.</SecondaryText> : null}
          {filtersOpen ? (
            <View style={styles.tabs}>
              <View style={styles.tab}>
                <Field label="From day" value={fromDay} onChangeText={setFromDay} placeholder="YYYY-MM-DD" palette={palette} />
              </View>
              <View style={styles.tab}>
                <Field label="To day" value={toDay} onChangeText={setToDay} placeholder="YYYY-MM-DD" palette={palette} />
              </View>
              <View style={styles.tab}>
                <Field label="Tag" value={tag} onChangeText={setTag} placeholder="one tag" palette={palette} />
              </View>
            </View>
          ) : null}
        </>
      ) : null}
      {filterable && range === 'invalid' ? (
        <Notice text="Days must be real dates written YYYY-MM-DD, with From on or before To. Nothing is listed until they are." palette={palette} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="folder-open-outline"
          heading={emptyHeading(tab, query, filtered)}
          body={tab === 'Deleted' ? 'Deleted items stay here and can be restored.' : 'Everything is stored on this phone and searchable offline.'}
          palette={palette}
          action={action !== null && emptyOffersAction ? { label: SEGMENT_ACTION_LABEL[action], onPress: runAction } : undefined}
        />
      ) : (
        <Panel>
          {rows.map((r) => (
            <ListRow
              key={r.key}
              title={r.title}
              subtitle={r.subtitle}
              icon={r.icon}
              thumbUri={'thumb' in r && r.thumb !== undefined ? mediaUri(r.thumb) : undefined}
              onPress={r.open}
              palette={palette}
            />
          ))}
        </Panel>
      )}
      <SecondaryText palette={palette}>Nothing leaves the phone unless you export or share it.</SecondaryText>
      <SharePreview
        content={pendingExport === null ? null : gpxShareContent(pendingExport.data, pendingExport.name)}
        palette={palette}
        onCancel={() => setPendingExport(null)}
        onConfirm={() => {
          const p = pendingExport;
          setPendingExport(null);
          if (p === null) return;
          shareLibraryGpx(p.name, toGpx(p.data))
            .then((r) => {
              if (!r.shared) {
                Alert.alert('Sharing unavailable', `The GPX file was written to ${r.uri} but this device cannot open a share sheet.`);
                return;
              }
              announce('GPX file created');
              Alert.alert('GPX file created', libraryCompletion(r.name, p.data));
            })
            .catch((e: unknown) => Alert.alert('Export failed', e instanceof Error ? e.message : String(e)));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { minHeight: TOUCH_TARGET, borderWidth: 1, borderRadius: 12, paddingHorizontal: SPACE.s16, fontFamily: FONT.label, fontSize: 16 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: CONTROL_GAP },
  tab: { flexBasis: '30%', flexGrow: 1 },
  half: { flexBasis: '45%', flexGrow: 1 },
});
