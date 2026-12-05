# Simulation model

Storm Replay compares two runs on the same real elevation grid. Both start dry and receive the same rain. The comparison run can add one synthetic inlet, one designated outlet and a capacity limit. The two panels use the same clock and depth scale.

## Time, terrain and water

| Quantity | Meaning |
| --- | --- |
| Grid cell | 30 m by 30 m. Rows run north to south and columns run west to east. |
| Elevation | Integer centimetres from the [terrain fixture](DATA-SOURCES.md). |
| Rain | Total millimetres applied uniformly during the first 12 one-minute ticks. |
| Storage | Millilitres on the surface of each cell. One millimetre of depth is 900 litres in a cell. |
| Drain capacity | Litres per second through the synthetic inlet. Per tick the drain can move up to 60 times that rate. |
| Time window | 24 minutes including 12 rain-free minutes after the storm. |

## One simulation tick

1. Add that minute’s rainfall to every cell, carrying the integer remainder so cumulative rain hits the input total exactly.
2. Compare the water surface elevation of adjacent cells. Compute downhill transfers from one snapshot and apply them together. Each transfer is at most one eighth of the positive head difference expressed as a volume over a cell. Cap the combined proposals at the donor’s available water. The map perimeter has a closed surface boundary.
3. Move at most the available water and the configured drain capacity out of the inlet cell. Add it to the outlet cell when routed within the map, or record it as discharge when routed off-map.
4. Record the depth and water balance. Round depth down to whole millimetres for display. A cell counts as pooled at 1 mm or deeper.

Every frame must satisfy `rain received = water stored on the map + water discharged off-map`. Through-drain volume is tracked independently because an outlet inside the map moves water between cells. It is already counted in surface storage.

## Interpreting a replay

- The shallow-water routing rule illustrates which slopes and depressions collect water. It does not resolve flow velocity, surface friction, turbulence or real travel time.
- The 30 m elevation grid is a surface model. Roofs, infrastructure and vegetation can influence its heights. Kerbs, local crossfalls and individual inlets are finer than one model cell.
- The model starts dry and uses uniform rain, fixed capacity, no infiltration and a closed map edge. Boundary pooling can reflect the cropped domain.
- The drain is a simple transfer to a chosen outlet. Pipe storage, inlet capture curves, pressure, surcharge and tides require a hydraulic network model.

## Offline interface

The Rust executable is the single source of simulation results. The Python standard-library server serves browser assets and calls the executable on loopback. The browser renders the returned frames and submits the user’s scenario.

`GET /api/replay` accepts integer `rain`, `inlet`, `outlet` and `capacity` query parameters. Inlet and outlet use zero-based flat cell indices. `-1` for the inlet disables the drain. `-1` for the outlet discharges off-map. Responses include the resolved settings, terrain grid and both 25-frame runs, including a dry frame at minute zero. Use `rainMl`, `storedMl` and `dischargedMl` for the exact balance. Use `throughDrainMl` to see what the drain moved.
