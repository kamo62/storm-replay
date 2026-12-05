# Verification

Run the engine checks and start the browser workbench with the same compiled version.

```sh
cargo fmt --check
cargo test --locked --offline
cargo clippy --locked --offline --all-targets -- -D warnings
cargo build --locked --offline
python3 scripts/serve.py
```

## Check the calculation on small grids

The Rust tests cover fixed inputs with outcomes that can be calculated by hand.

- One 30 m cell receives a 12 mm storm, or 10,800 L altogether. A 10 L/s drain moves 600 L each minute while water is available. After one minute the baseline holds 900 L and the drain scenario holds 300 L. After minute 12 the drain scenario holds 3,600 L. At minute 18 its surface storage reaches zero and all 10,800 L have been discharged.
- Two level cells receive 900 L each in the first minute. Routing a 10 L/s drain from the first cell to the second leaves 300 L in the first and 1,500 L in the second. Off-map discharge remains zero, so the total stored is still 1,800 L.
- Adjacent cells transfer water downhill, leave no negative storage and produce identical results when the same scenario runs again.

To run the first two comparisons through the command-line entry point and verify whole-run mass conservation, run the following from the repository root after building.

```sh
python3 - <<'PY'
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

def run(grid, terrain, outlet):
    terrain.write_text(grid, encoding="utf-8")
    cmd = ["target/debug/storm-replay", str(terrain), "12", "0", str(outlet), "10"]
    output = subprocess.check_output(cmd)
    assert output == subprocess.check_output(cmd)
    data = json.loads(output)
    for name in ("baseline", "withDrain"):
        assert len(data[name]) == 25
        for frame in data[name]:
            assert frame["rainMl"] == frame["storedMl"] + frame["dischargedMl"]
    return data["withDrain"]

with TemporaryDirectory() as directory:
    terrain = Path(directory) / "test.csv"
    off_map = run("0\n", terrain, -1)
    assert off_map[1]["storedMl"] == 300_000
    assert off_map[12]["storedMl"] == 3_600_000
    assert off_map[18]["storedMl"] == 0
    assert off_map[18]["dischargedMl"] == 10_800_000
    on_map = run("0,0\n", terrain, 1)
    assert on_map[1]["storedMl"] == 1_800_000
    assert on_map[1]["throughDrainMl"] == 600_000
    assert on_map[1]["dischargedMl"] == 0
print("Water accounting and repeatability passed.")
PY
```

## Check the bundled Salt River scenario

Use the default 60 mm storm and 100 L/s drain. At minute 12 the inlet cell reads 540 mm in the baseline and 481 mm with the off-map drain, which has discharged 72 m³. At minute 24 the values are 807 mm and 759 mm, with 144 m³ discharged. Routing the same drain to row 18, column 28 moves 144 m³ within the crop by minute 24, with zero off-map discharge. These are reference outputs of the simplified model.

## Check the browser workflow

1. Open the app and compare both maps at minute 12. The storm time and depth scale are shared.
2. Scrub to minute zero. Both maps are dry. Scrub to minute 24 and compare surface storage and off-map discharge.
3. Disable the drain and run. Both maps and all metrics should match.
4. Enable the drain and route to another map cell. The through-drain volume can be positive while off-map discharge stays zero.

Engineering validation for a real storm would need a better surface model, adequately sampled rain, surveyed pipes and measured flood depths. The bundled tests verify the stated model and its bookkeeping.
