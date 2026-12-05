# Salt River offline basemap

The repository includes a 1,076,896-byte GeoJSON file containing real map features around Salt River, Cape Town. It covers the same 1.44 km by 1.44 km footprint as the Copernicus elevation grid. The file can be opened locally in a GIS or read as JSON without an internet connection. The workbench currently uses the elevation grid for display and simulation. [Basemap file](../map-data/salt-river-osm/features.geojson) · [Terrain grid](DATA-SOURCES.md)

| `properties.layer` | Features | Contents |
| --- | ---: | --- |
| `buildings` | 2,432 | Mapped building footprints |
| `roads` | 695 | Streets, service roads, footways and cycleways, including Victoria Road, Albert Road and Salt River Road |
| `rail` | 230 | Mapped railway track segments |
| `water` | 15 | 14 mapped waterway lines, including the Liesbeeck River, and one water polygon |
| `labels` | 3 | Salt River and Observatory suburb points and the Salt River railway station point |

Each feature includes an OpenStreetMap object identifier, a `layer` and a `class`. Published names are limited to mapped streets, water features, localities and railway stations. The GeoJSON excludes addresses, building names, personal and contact fields, contributor metadata and the original tag lists. The source tracks volunteer-mapped features. Coverage varies. The dataset contains map context and has no calibrated drain capacity, pipe dimensions, rainfall or flood observations. [Data notice](../map-data/salt-river-osm/NOTICE.md)

## Coordinates

Coordinates in the GeoJSON are WGS 84 longitude and latitude in decimal degrees, in that order. The feature extent is `[18.4589825, -33.9375905, 18.4749168, -33.9243187]` in west, south, east, north order. The preparation script projects the source to EPSG:32734 and clips to the terrain cell edges. It converts the clipped coordinates back to longitude and latitude with a precision grid of 0.0000001°. This is file precision. Positional accuracy depends on the source mapping. [GeoJSON RFC 7946](https://www.rfc-editor.org/rfc/rfc7946.html)

For an overlay, project the GeoJSON positions into EPSG:32734 before mapping them to grid coordinates. The continuous column is `(easting − 265140) / 30` and the continuous row is `(6243330 − northing) / 30`. Integer offsets are cell edges, and half-integer offsets are cell centres. The terrain bounds are `[265140, 6241890, 266580, 6243330]` in west, south, east, north order, in metres. [Grid definition](DATA-SOURCES.md#grid-and-scenario-coordinates)

## Source and rebuild

On 5 December 2026 at 08:45:19 UTC, the OpenStreetMap API v0.6 returned a 14,672,786-byte XML extract for `bbox=18.453,-33.942,18.481,-33.920` (west, south, east, north). The slightly wider query gives the clip room for features crossing the terrain boundaries. The live response can change as OpenStreetMap is edited. The unchanged response is retained outside the repository at `~/Library/Caches/storm-replay/salt-river-osm-20261205/source.osm` on the preparation Mac. Its SHA-256 is `2325f52f109ea3a4751d451bf3dbae0cb27675bea52dd45f33d1d8b3d1635379`. [Recorded source request](https://api.openstreetmap.org/api/0.6/map?bbox=18.453,-33.942,18.481,-33.920) · [OpenStreetMap copyright and licence](https://www.openstreetmap.org/copyright)

Rebuilding the exact file requires that saved response. The preparation script verifies its hash first, assembles closed ways and multipolygon relations, repairs invalid input geometry when needed, clips to the grid and writes the selected fields. The distributed GeoJSON contains the complete derived database under ODbL 1.0. For future snapshots, regional OpenStreetMap data downloads are available from Geofabrik. [Preparation script](../map-data/build-salt-river-osm.py) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [Geofabrik South Africa extracts](https://download.geofabrik.de/africa/south-africa.html)

Run from the repository root with Python 3.12 and the saved source. The preparation used Python 3.12.16, osmium 4.3.2, Shapely 2.1.2 with GEOS 3.13.1, and pyproj 3.7.2 with PROJ 9.5.1. The libraries are needed only to prepare the file. The command to install them requires access to the package mirror or locally saved wheels.

```sh
storm_osm_source=~/Library/Caches/storm-replay/salt-river-osm-20261205/source.osm
storm_osm_work=$(mktemp -d)
python3.12 -m venv "$storm_osm_work/venv"
"$storm_osm_work/venv/bin/python" -m pip install 'osmium==4.3.2' 'shapely==2.1.2' 'pyproj==3.7.2'
"$storm_osm_work/venv/bin/python" map-data/build-salt-river-osm.py \
  "$storm_osm_source" "$storm_osm_work/features.geojson"
cmp map-data/salt-river-osm/features.geojson "$storm_osm_work/features.geojson"
shasum -a 256 -c map-data/salt-river-osm/SHA256SUMS
```

Validation checked all 3,375 unique feature IDs, non-empty valid geometries, the documented layer counts and the property allowlist. After projection back to the terrain CRS, all geometries fell inside the crop within 0.02 m to account for coordinate rounding. On Linux, `sha256sum -c map-data/salt-river-osm/SHA256SUMS` also verifies the file.

## South African reference sources

These sources are available for consultation. Their data is outside this basemap package. Confirm the terms for the exact item before redistributing any extract.

- The City of Cape Town describes a stormwater system comprising pipes, culverts, rivers and wetlands. The Stormwater Waterbodies layer catalogues features such as wetlands, ponds and reservoirs. A hydraulically connected stormwater network would additionally need pipe routes, invert levels, dimensions and outlet information. Confirm access and data coverage with City Maps. [City stormwater system](https://www.capetown.gov.za/work-and-business/commercial-utility-services/commercial-water-and-sanitation-services/our-stormwater-system/) · [Stormwater Waterbodies layer](https://citymaps.capetown.gov.za/agsext/rest/services/Theme_Based/ODP_SPLIT_3/FeatureServer/16) · [City Open Data terms](https://www.capetown.gov.za/general/city-of-cape-town-open-data-terms-of-use/)
- The City's Ground Level Map has a LiDAR-derived 5 m bare-earth elevation raster and contours at 2 m height intervals. The City metadata directs users to City Maps for a copy or subset. The City's SA Land Levelling Datum differs from the EGM2008 vertical reference in the distributed Copernicus grid and would need to be reconciled for shared elevation comparisons. [City ground-level DEM service](https://cityimg.capetown.gov.za/erdas-iws/esri/GeoSpatial%20Datasets/rest/services/Elevation_CCT_GLM2019_5m_DEM/MapServer) · [City contour-item metadata](https://www.arcgis.com/sharing/rest/content/items/bbd5614ce9154e649265dae5e9d26018/info/metadata/metadata.xml?format=default&output=html)
- The Department of Water and Sanitation provides a catalogue of verified historical station data, with river stations searchable by drainage region or river. No gauge record was verified for this terrain crop. A flow comparison would need station coverage, an appropriate observation interval and the quality flags for the event. [DWS verified hydrological data](https://www.dws.gov.za/Hydrology/Verified/) · [DWS River Flows dashboard guide](https://www.dws.gov.za/niwis2/UserFiles/html/Info_Operational_RF.pdf)
