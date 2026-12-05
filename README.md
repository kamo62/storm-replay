# Storm Replay

Storm Replay is an offline browser workbench for testing drainage changes on a piece of real Cape Town terrain. Run the same synthetic storm twice, add an inlet to one run and compare water depth, pooled area and where the water ended up.

## Run locally

Use Rust with Cargo and Python 3. Start the workbench from the repository root.

```sh
cargo build --locked --offline
python3 scripts/serve.py
```

Open `http://127.0.0.1:4174`. The map and simulator run locally. The app uses the terrain snapshot in `map-data/` and needs no package downloads, API keys or live map service.

## Try a storm

1. Compare the two maps after 12 minutes, when the rain ends.
2. Move the inlet to another low point, change the capacity and select **Run storm**. Use the row and column inputs or select a cell on the intervention map.
3. Switch to an on-map outlet and try row 18, column 28, with the default inlet at row 27, column 28. Run again, then scrub to minute 24 and compare water depth around the outlet and the water balance.

The 30 m terrain shows broad slopes and depressions. The rain and drains are scenario inputs. Use results to compare the modelled scenarios. Street-level flood estimates require finer terrain, a complete drainage network and observed water levels.

## Offline South African map data

The elevation grid is the input to the runoff engine. The repository also includes a separate OpenStreetMap vector extract for the same Salt River area. It gives future map views roads, buildings, waterways and local labels to draw over the terrain. The vector files are ready for local use and have their own source terms. [Layer inventory, alignment and licences](docs/ZA-MAP-DATA.md)

## Checks and documentation

- [Model, units and scenario assumptions](docs/MODEL.md)
- [Map source, provenance and rebuild procedure](docs/DATA-SOURCES.md)
- [Verification and acceptance cases](docs/VERIFICATION.md)
- [Roadmap](docs/ROADMAP.md)

## Licences and attribution

The original Storm Replay code, including the browser files in `web/`, and the project documentation are covered by the [MIT licence](LICENSE).

The Salt River elevation grid is derived from Copernicus WorldDEM-30. The data licence permits adaptation and redistribution with the required attribution. The full notice ships with the grid and is available offline through the browser footer. [Copernicus data terms and attribution](map-data/NOTICE.md)

The separate OpenStreetMap vector extract is distributed under ODbL 1.0. [OpenStreetMap data terms and attribution](map-data/salt-river-osm/NOTICE.md)
