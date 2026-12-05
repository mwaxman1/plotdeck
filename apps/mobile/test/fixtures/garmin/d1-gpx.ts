// Synthetic open-ocean coordinates near 0°N 30°W; no real or private locations.

/** What a plotter re-export can look like: extra fields PlotDeck does not keep. */
export const PLOTTER_EXPORT = `<?xml version="1.0" encoding="UTF-8"?>
<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3" creator="Plotter" version="1.1">
  <metadata><time>2026-09-28T12:00:00Z</time></metadata>
  <wpt lat="0.5" lon="-30.5"><ele>-3.2</ele><time>2026-09-28T11:00:00Z</time><name>PD-TEST-WAYP</name><cmt>kept on plotter</cmt><sym>Fishing Area</sym>
    <extensions><gpxx:WaypointExtension><gpxx:Depth>12.1</gpxx:Depth></gpxx:WaypointExtension></extensions></wpt>
  <rte><name>PD-TEST-ROUTE</name><desc>plotter note</desc>
    <rtept lat="0.5" lon="-30.5"><name>A</name><sym>Waypoint</sym></rtept>
    <rtept lat="0.6" lon="-30.6"><name>B</name></rtept>
    <rtept lat="0.7" lon="-30.7"><name>C</name></rtept>
  </rte>
  <trk><name>PD-TEST-TRACK</name><trkseg>
    <trkpt lat="0.5" lon="-30.5"><ele>0</ele><time>2026-09-28T10:00:00Z</time></trkpt>
    <trkpt lat="0.51" lon="-30.51"><time>2026-09-28T10:01:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

export const MALFORMED = '<gpx><wpt lat="0.5" lon="-30.5"><name>open</gpx>';
