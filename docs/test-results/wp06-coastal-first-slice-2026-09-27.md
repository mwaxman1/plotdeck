# WP-06 coastal conditions first slice — 2026-09-27

## Scope

The Boat screen links to an Outer Banks pilot conditions screen. On explicit refresh it reads NWS point-grid forecast and active-alert endpoints, plus NOAA CO-OPS high/low tide predictions for Oregon Inlet Marina station 8652587. A bounded normalized snapshot is cached in local SQLite; cached data is age-labelled and source failures are explicit. Forecasts, alerts and tides have independent failure states. No data influences motor or route authority.

Source contracts: [NWS API](https://www.weather.gov/documentation/services-web-api), [NWS alerts](https://www.weather.gov/documentation/services-web-alerts), [CO-OPS API](https://api.tidesandcurrents.noaa.gov/api/dev). Tide heights are meters relative to MLLW, not current predictions.

## Checks

- Local `npm run typecheck`: PASS.
- Local `npm test`: 181/181 PASS, including five new weather parser/cache/failure tests.
- Live provider shape probe on 2026-09-27: `api.weather.gov/points/35.795,-75.5483` returned HTTP 200 with grid `MHX/94,112`; that grid returned wind and wave values; `alerts/active?point=35.795,-75.5483` returned HTTP 200; CO-OPS station 8652587 returned HTTP 200 with 12 high/low predictions for a three-day query. These are API-shape probes, not on-device verification or a saved forecast record.

## Limits / not done

- S22 and iPhone network, offline restore and outdoor UX: NOT RUN.
- Station picker, currents, alert cancellation history, marine zone text bulletins, departure-window advice and chart overlays: NOT BUILT.
- Radar/lightning: disabled; no provider/latency contract selected.
- The pilot point is fixed at Oregon Inlet Marina. It is not automatically the boat's location. Do not treat an empty active-alert response as all-clear.

