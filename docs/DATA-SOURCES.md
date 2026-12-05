# Salt River terrain

Storm Replay ships a 1.44 km by 1.44 km elevation grid covering part of Salt River and the nearby slopes in Cape Town. The app reads the checked-in CSV directly and needs no GIS tools or internet access to run. [Terrain grid](../map-data/salt-river.csv)

## Source and rights

The fixture uses band 1 of the public Copernicus GLO-30 tile `Copernicus_DSM_COG_10_S34_00_E018_00_DEM.tif`, retrieved from the AWS public collection on 5 December 2026. Its SHA-256 is `1a41c3310b250d0e03c590c4f3d431f4c8b7f613dbad00cbe58b9f4588c045aa`. [Source GeoTIFF](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S34_00_E018_00_DEM/Copernicus_DSM_COG_10_S34_00_E018_00_DEM.tif) · [AWS collection](https://registry.opendata.aws/copernicus-dem/) · [Copernicus product description](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)

The dataset licence permits adaptation and redistribution and sets conditions for passing it on. Keep the linked notice and dataset terms with redistributed copies of this excerpt. [Attribution and data terms](../map-data/NOTICE.md)

## Grid and scenario coordinates

| Field | Value |
| --- | --- |
| Format | ASCII CSV, no header, 48 rows of 48 signed integer heights in centimetres |
| Horizontal CRS | WGS 84 / UTM zone 34S, EPSG:32734 |
| Vertical reference | EGM2008 geoid, EPSG:3855. Vertical reference is unchanged from the source. |
| Cell size | 30 m by 30 m in the projected grid |
| Outer bounds | West 265140 m, east 266580 m, south 6241890 m, north 6243330 m |
| Approximate geographic extent | 18.45897°E to 18.47492°E, 33.93760°S to 33.92430°S |
| Measured cell range | 128 cm to 4548 cm, with 2,304 finite cells |

Rows run north to south and columns run west to east. The centre of a zero-based cell `(row, column)` is at `easting = 265140 + 30 × (column + 0.5)` and `northing = 6243330 − 30 × (row + 0.5)`. The simulation API uses the flat index `48 × row + column`. The browser displays row and column starting at 1.

The starter inlet is cell 1275 at browser row 27, column 28, elevation 6.97 m. Try routing it to cell 843 at browser row 18, column 28, elevation 1.98 m, to see water moved to lower ground within the crop. These points were chosen from the elevation grid for the demo. Both are synthetic drainage locations.

## Rebuild the CSV

The source GeoTIFF encodes the horizontal grid as WGS 84 geographic coordinates with approximately one arc-second sampling. The script reprojects its heights onto the fixed UTM grid with bilinear resampling, converts metres to integer centimetres with nearest rounding and ties to even, and rejects missing heights. The centimetre encoding supports the simulation's integer arithmetic. Site-level height accuracy depends on the source data.

Allow about 34 MB for the raw tile during preparation. These commands run from the repository root with Python 3.12 and an internet connection for the source and rebuild libraries. The fixture was built with Python 3.12.16, Rasterio 1.4.4, NumPy 2.3.5, GDAL 3.10.3 and PROJ 9.7.1.

```sh
storm_map_work=$(mktemp -d)
curl --fail --location \
  https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S34_00_E018_00_DEM/Copernicus_DSM_COG_10_S34_00_E018_00_DEM.tif \
  --output "$storm_map_work/source.tif"
python3.12 -m venv "$storm_map_work/venv"
"$storm_map_work/venv/bin/python" -m pip install 'rasterio==1.4.4' 'numpy==2.3.5'
"$storm_map_work/venv/bin/python" map-data/build-salt-river.py \
  "$storm_map_work/source.tif" "$storm_map_work/salt-river.csv"
cmp map-data/salt-river.csv "$storm_map_work/salt-river.csv"
shasum -a 256 -c map-data/SHA256SUMS
```

On Linux, `sha256sum -c map-data/SHA256SUMS` also verifies the checked-in file. The original GeoTIFF stays outside the repository and is checked by hash before each rebuild. [Rebuild script](../map-data/build-salt-river.py) · [Output checksum](../map-data/SHA256SUMS)

## Coverage and limits

GLO-30 is a digital surface model. Buildings and vegetation can affect reported elevations, and 30 m cells miss smaller features such as kerbs, channels and individual inlets. The CSV contains terrain heights only. Rainfall, drainage points and drain capacity are synthetic. The crop has no street layer, surveyed drainage network or observed flood depths.

Use the starter to compare how the same modelled storm responds to a changed inlet or outlet. Street-level analysis would need a finer bare-earth model, a licensed network survey with invert elevations and pipe diameters, observed rainfall and flood depths, and a domain that represents upstream inflow and downstream outlets. [Simulation assumptions](MODEL.md)
