use std::env;
use std::ffi::OsStr;
use std::fs::File;
use std::io::{self, BufWriter, Read, Write};
use std::path::Path;
use std::process::ExitCode;

const CELL_SIZE_M: i64 = 30;
const ML_PER_MM: i64 = CELL_SIZE_M * CELL_SIZE_M * 1_000;
const STEP_SECONDS: i64 = 60;
const RAIN_STEPS: i64 = 12;
const TOTAL_STEPS: i64 = 24;
const MAX_GRID_SIDE: usize = 128;
const MAX_TERRAIN_BYTES: usize = 256 * 1024;
const MAX_ELEVATION_CM: i32 = 1_000_000;

struct Terrain {
    width: usize,
    height: usize,
    elevation_cm: Vec<i32>,
}

impl Terrain {
    fn read(path: &Path) -> Result<Self, String> {
        let mut csv = String::new();
        File::open(path)
            .and_then(|file| {
                file.take(MAX_TERRAIN_BYTES as u64 + 1)
                    .read_to_string(&mut csv)
            })
            .map_err(|error| format!("could not read terrain: {error}"))?;
        if csv.len() > MAX_TERRAIN_BYTES {
            return Err("terrain exceeds 256 KiB".into());
        }
        Self::parse(&csv)
    }

    fn parse(csv: &str) -> Result<Self, String> {
        let mut elevation_cm = Vec::new();
        let mut width = 0;
        let mut height = 0;
        for (y, row) in csv.lines().enumerate() {
            let columns = row.split(',').count();
            if y >= MAX_GRID_SIDE || columns > MAX_GRID_SIDE {
                return Err("terrain exceeds 128 × 128 cells".into());
            }
            if y == 0 {
                width = columns;
            } else if columns != width {
                return Err(format!("terrain row {} has a different width", y + 1));
            }
            for (x, value) in row.split(',').enumerate() {
                let elevation = value
                    .trim()
                    .parse::<i32>()
                    .ok()
                    .filter(|value| (-MAX_ELEVATION_CM..=MAX_ELEVATION_CM).contains(value))
                    .ok_or_else(|| {
                        format!("invalid elevation at row {}, column {}", y + 1, x + 1)
                    })?;
                elevation_cm.push(elevation);
            }
            height += 1;
        }
        if height == 0 {
            return Err("terrain is empty".into());
        }
        Ok(Self {
            width,
            height,
            elevation_cm,
        })
    }

    fn neighbours(&self, index: usize) -> [Option<usize>; 4] {
        let x = index % self.width;
        let y = index / self.width;
        [
            (x > 0).then(|| index - 1),
            (x + 1 < self.width).then(|| index + 1),
            (y > 0).then(|| index - self.width),
            (y + 1 < self.height).then(|| index + self.width),
        ]
    }

    fn route(&self, water: &[i64]) -> Vec<i64> {
        let mut next = water.to_vec();
        for (index, &available) in water.iter().enumerate().filter(|(_, water)| **water > 0) {
            // Compare heads in mL equivalents to retain sub-millimetre depth.
            let head = i64::from(self.elevation_cm[index]) * 10 * ML_PER_MM + available;
            let neighbours = self.neighbours(index);
            let proposed = neighbours.map(|neighbour| {
                neighbour.map_or(0, |other| {
                    let other_head =
                        i64::from(self.elevation_cm[other]) * 10 * ML_PER_MM + water[other];
                    // shortcut: damped head equalisation, upgrade to a calibrated hydraulic model for predictive use.
                    (head - other_head).max(0) / 8
                })
            });
            let total = proposed.iter().sum::<i64>();
            for (other, volume) in neighbours.into_iter().zip(proposed) {
                if let Some(other) = other {
                    let moved = if total > available {
                        (i128::from(volume) * i128::from(available) / i128::from(total)) as i64
                    } else {
                        volume
                    };
                    next[index] -= moved;
                    next[other] += moved;
                }
            }
        }
        next
    }
}

#[derive(Clone, Copy)]
struct Drain {
    inlet: usize,
    outlet: Option<usize>,
    capacity_lps: i64,
}

struct Frame {
    depth_mm: Vec<i64>,
    rain_ml: i64,
    stored_ml: i64,
    discharged_ml: i64,
    through_drain_ml: i64,
}

fn replay(terrain: &Terrain, rain_mm: i64, drain: Option<Drain>) -> Vec<Frame> {
    let mut water = vec![0; terrain.elevation_cm.len()];
    let storm_ml_per_cell = rain_mm * ML_PER_MM;
    let mut through_drain_ml = 0;
    let mut discharged_ml = 0;
    let mut previous_rain_ml = 0;
    let mut frames = Vec::with_capacity(TOTAL_STEPS as usize + 1);

    for step in 0..=TOTAL_STEPS {
        let rain_ml_per_cell = storm_ml_per_cell * step.min(RAIN_STEPS) / RAIN_STEPS;
        if step > 0 {
            for volume in &mut water {
                *volume += rain_ml_per_cell - previous_rain_ml;
            }
            water = terrain.route(&water);
            if let Some(drain) = drain {
                let moved = water[drain.inlet].min(drain.capacity_lps * 1_000 * STEP_SECONDS);
                water[drain.inlet] -= moved;
                through_drain_ml += moved;
                if let Some(outlet) = drain.outlet {
                    water[outlet] += moved;
                } else {
                    discharged_ml += moved;
                }
            }
        }
        previous_rain_ml = rain_ml_per_cell;
        let rain_ml = rain_ml_per_cell * water.len() as i64;
        let stored_ml = water.iter().sum();
        debug_assert_eq!(rain_ml, stored_ml + discharged_ml);
        frames.push(Frame {
            depth_mm: water.iter().map(|volume| volume / ML_PER_MM).collect(),
            rain_ml,
            stored_ml,
            discharged_ml,
            through_drain_ml,
        });
    }

    frames
}

fn write_frames(mut output: impl Write, frames: &[Frame]) -> io::Result<()> {
    write!(output, "[")?;
    for (index, frame) in frames.iter().enumerate() {
        if index > 0 {
            write!(output, ",")?;
        }
        let max_depth = frame.depth_mm.iter().max().copied().unwrap_or(0);
        let wet_cells = frame.depth_mm.iter().filter(|depth| **depth >= 1).count();
        write!(
            output,
            "{{\"depthMm\":{:?},\"rainMl\":{},\"storedMl\":{},\"dischargedMl\":{},\"throughDrainMl\":{},\"maxDepthMm\":{},\"wetCells\":{}}}",
            frame.depth_mm,
            frame.rain_ml,
            frame.stored_ml,
            frame.discharged_ml,
            frame.through_drain_ml,
            max_depth,
            wet_cells
        )?;
    }
    write!(output, "]")
}

fn write_replay(
    mut output: impl Write,
    terrain: &Terrain,
    baseline: &[Frame],
    with_drain: &[Frame],
) -> io::Result<()> {
    write!(
        output,
        "{{\"width\":{},\"height\":{},\"cellSizeM\":{CELL_SIZE_M},\"stepSeconds\":{STEP_SECONDS},\"elevationCm\":{:?},\"baseline\":",
        terrain.width, terrain.height, terrain.elevation_cm
    )?;
    write_frames(&mut output, baseline)?;
    write!(output, ",\"withDrain\":")?;
    write_frames(&mut output, with_drain)?;
    writeln!(output, "}}")?;
    output.flush()
}

fn bounded_number(value: &OsStr, label: &str, lower: i64, upper: i64) -> Result<i64, String> {
    value
        .to_str()
        .and_then(|value| value.parse::<i64>().ok())
        .filter(|value| (lower..=upper).contains(value))
        .ok_or_else(|| format!("{label} must be a whole number between {lower} and {upper}"))
}

fn run() -> Result<(), String> {
    let args: Vec<_> = env::args_os().skip(1).take(6).collect();
    let [path, rain, inlet, outlet, capacity] = args.as_slice() else {
        return Err(
            "usage: storm-replay TERRAIN_CSV RAIN_MM INLET_INDEX OUTLET_INDEX CAPACITY_LPS".into(),
        );
    };
    let terrain = Terrain::read(Path::new(path))?;
    let last = terrain.elevation_cm.len() as i64 - 1;
    let rain = bounded_number(rain, "rain", 0, 150)?;
    let inlet = bounded_number(inlet, "inlet", -1, last)?;
    let outlet = bounded_number(outlet, "outlet", -1, last)?;
    let capacity_lps = bounded_number(capacity, "capacity", 0, 5_000)?;
    if inlet >= 0 && inlet == outlet {
        return Err("choose different cells for the inlet and outlet".into());
    }
    let drain = (inlet >= 0).then(|| Drain {
        inlet: inlet as usize,
        outlet: usize::try_from(outlet).ok(),
        capacity_lps,
    });

    let baseline = replay(&terrain, rain, None);
    let with_drain = replay(&terrain, rain, drain);
    write_replay(
        BufWriter::new(io::stdout().lock()),
        &terrain,
        &baseline,
        &with_drain,
    )
    .map_err(|error| format!("could not write replay: {error}"))
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runoff_uses_neighbour_heights_without_moving_incoming_water_twice() {
        let terrain = Terrain::parse("300,200,100\n").unwrap();
        let routed = terrain.route(&[ML_PER_MM, 0, 0]);
        assert_eq!(routed, [0, ML_PER_MM, 0]);
        assert_eq!(terrain.route(&routed), [0, 0, ML_PER_MM]);
    }

    #[test]
    fn external_drain_has_an_exact_flow_limit_and_accounts_for_every_ml() {
        let terrain = Terrain::parse("163\n").unwrap();
        let drain = Drain {
            inlet: 0,
            outlet: None,
            capacity_lps: 10,
        };
        let frames = replay(&terrain, 12, Some(drain));
        assert_eq!(frames.len(), 25);
        assert_eq!(frames[1].rain_ml, 900_000);
        assert_eq!(frames[1].discharged_ml, 600_000);
        assert_eq!(frames[1].stored_ml, 300_000);
        assert_eq!(frames[12].stored_ml, 3_600_000);
        assert_eq!(frames[18].stored_ml, 0);
        let last = &frames[24];
        assert_eq!(last.through_drain_ml, 10_800_000);
        assert_eq!(last.discharged_ml, 10_800_000);
        for frame in frames {
            assert_eq!(frame.rain_ml, frame.stored_ml + frame.discharged_ml);
        }
        let baseline = replay(&terrain, 12, None);
        assert_eq!(baseline[24].depth_mm, [12]);
    }

    #[test]
    fn internal_outlet_moves_water_without_discharging_it() {
        let terrain = Terrain::parse("150,150\n").unwrap();
        let drain = Drain {
            inlet: 0,
            outlet: Some(1),
            capacity_lps: 10,
        };
        let frames = replay(&terrain, 12, Some(drain));
        assert_eq!(frames[1].depth_mm, [0, 1]);
        assert_eq!(frames[1].through_drain_ml, 600_000);
        assert_eq!(frames[1].stored_ml, 1_800_000);
        for frame in frames {
            assert_eq!(frame.discharged_ml, 0);
            assert_eq!(frame.rain_ml, frame.stored_ml);
        }
    }
}
