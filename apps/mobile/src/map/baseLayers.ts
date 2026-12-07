import type { StyleSpecification } from '@maplibre/maplibre-react-native';

/**
 * Base layers under the user's data and the chart pack: real imagery and real chart portrayal
 * from public sources, fetched online and kept in MapLibre's tile cache. Nothing here is drawn
 * from guesses: a missing tile shows the plotting sheet beneath it, never a filled-in picture.
 * None of these is a navigation chart; the strip above the map says so while one is on.
 */
export const BASE_LAYER_IDS = ['sheet', 'satellite', 'noaa', 'hybrid'] as const;
export type BaseLayerId = (typeof BASE_LAYER_IDS)[number];

export interface RasterSourceDef {
  readonly id: string;
  readonly tiles: readonly string[];
  readonly tileSize: 256 | 512;
  readonly maxzoom: number;
  readonly attribution: string;
}

/** USGS National Map orthoimagery: public domain, United States only. */
export const USGS_IMAGERY: RasterSourceDef = {
  id: 'base-usgs-imagery',
  tiles: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'],
  tileSize: 256,
  maxzoom: 16,
  attribution: 'USGS The National Map: orthoimagery',
};

/**
 * NOAA Chart Display Service (ENC portrayal by NOAA's Maritime Chart Service), drawn by the
 * server as WMS images for each tile's Web Mercator box. Public domain, US waters only.
 */
export const NOAA_CHART: RasterSourceDef = {
  id: 'base-noaa-chart',
  tiles: [
    'https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer' +
      '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=true&STYLES=' +
      '&LAYERS=0,1,2,3,4,5,6,7&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}',
  ],
  tileSize: 256,
  maxzoom: 18,
  attribution: 'NOAA Office of Coast Survey: Chart Display Service',
};

export interface BaseLayer {
  readonly id: BaseLayerId;
  readonly label: string;
  /** one line under the choice in the layer panel */
  readonly detail: string;
  /** what the strip above the map names while this layer is on; '' for the sheet */
  readonly strip: string;
  readonly sources: readonly { readonly def: RasterSourceDef; readonly opacity: number }[];
}

export const BASE_LAYERS: Readonly<Record<BaseLayerId, BaseLayer>> = {
  sheet: {
    id: 'sheet',
    label: 'Plotting sheet',
    detail: 'Blank background. Works with no signal and fetches nothing.',
    strip: '',
    sources: [],
  },
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    detail: 'USGS aerial imagery, US only. Needs a signal the first time an area is viewed.',
    strip: 'SATELLITE · USGS',
    sources: [{ def: USGS_IMAGERY, opacity: 1 }],
  },
  noaa: {
    id: 'noaa',
    label: 'NOAA chart',
    detail: 'NOAA chart display service: depths, aids and hazards, US waters only. Needs a signal.',
    strip: 'NOAA CHART · online',
    sources: [{ def: NOAA_CHART, opacity: 1 }],
  },
  hybrid: {
    id: 'hybrid',
    label: 'Satellite + chart',
    detail: 'NOAA chart drawn over USGS imagery. Needs a signal.',
    strip: 'SATELLITE + NOAA CHART',
    sources: [
      { def: USGS_IMAGERY, opacity: 1 },
      { def: NOAA_CHART, opacity: 0.75 },
    ],
  },
};

export const NOT_FOR_NAVIGATION = 'not for navigation';

/** Settings trust boundary: anything that is not a known id is the offline sheet. */
export function parseBaseLayer(raw: unknown): BaseLayerId {
  return typeof raw === 'string' && (BASE_LAYER_IDS as readonly string[]).includes(raw) ? (raw as BaseLayerId) : 'sheet';
}

type Layer = StyleSpecification['layers'][number];

/**
 * The style with the base layer's raster sources slotted in right above the background, so the
 * chart pack's own layers and the user's data stay on top. The sheet returns `style` unchanged.
 */
export function withBaseLayer(style: StyleSpecification, id: BaseLayerId): StyleSpecification {
  const base = BASE_LAYERS[id];
  if (base.sources.length === 0) return style;
  const sources = { ...style.sources };
  const rasters: Layer[] = base.sources.map(({ def, opacity }) => {
    sources[def.id] = { type: 'raster', tiles: [...def.tiles], tileSize: def.tileSize, maxzoom: def.maxzoom, attribution: def.attribution };
    return { id: `${def.id}-layer`, type: 'raster', source: def.id, paint: { 'raster-opacity': opacity } };
  });
  const layers = [...style.layers];
  let at = 0;
  while (at < layers.length && layers[at]!.type === 'background') at++;
  layers.splice(at, 0, ...rasters);
  return { ...style, sources, layers };
}

/** Attribution for the strip and legend: every source the layer draws from, once each. */
export function baseAttribution(id: BaseLayerId): string {
  return [...new Set(BASE_LAYERS[id].sources.map((s) => s.def.attribution))].join(' · ');
}
