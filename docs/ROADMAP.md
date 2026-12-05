# Roadmap

## First release

- One pinned Copernicus terrain crop around Salt River, Cape Town.
- An offline vector extract for the same area, with [source and layer documentation](ZA-MAP-DATA.md).
- Deterministic Rust simulator with exact water accounting and one editable synthetic drain.
- Offline browser with matching map scales, a shared timeline and inlet and outlet editing.
- Fixture provenance, source terms and repeatable acceptance checks.

## Next release

1. Add multiple inlets, connected pipes and storage. Test a backing-up outlet, then compare the same small network with EPA SWMM.
2. Bring in higher-resolution bare-earth terrain for a small catchment. Confirm redistribution terms for each source and record the grid error and survey dates.
3. Add rainfall that varies over space and time, an explicit open map boundary and local infiltration assumptions. Compare modelled peaks with observed storm or gauge records.
4. Save and replay scenario files. Show how each proposed change affects upstream pooling and discharge at downstream outlets.

The municipal drain network and usable numeric export from the City’s 2 m terrain service are candidate inputs. Data access and redistribution still need confirmation before they become repository fixtures. [EPA SWMM](https://www.epa.gov/water-research/storm-water-management-model-swmm)
