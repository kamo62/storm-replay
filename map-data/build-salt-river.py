"""Build the metre-grid Salt River fixture from the pinned Copernicus source tile."""

import argparse
import hashlib
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject


SOURCE_SHA256 = "1a41c3310b250d0e03c590c4f3d431f4c8b7f613dbad00cbe58b9f4588c045aa"
WIDTH = HEIGHT = 48
CELL_SIZE_METRES = 30
WEST = 265140
NORTH = 6243330
MAP_CRS = "EPSG:32734"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="original Copernicus GeoTIFF")
    parser.add_argument("output", type=Path, help="new grid CSV")
    args = parser.parse_args()

    with args.source.open("rb") as source_bytes:
        actual_hash = hashlib.file_digest(source_bytes, "sha256").hexdigest()
    if actual_hash != SOURCE_SHA256:
        parser.error(f"source tile SHA-256 differs from the pinned input ({actual_hash})")

    elevations = np.full((HEIGHT, WIDTH), np.nan, dtype=np.float32)
    with rasterio.open(args.source) as source:
        reproject(
            rasterio.band(source, 1),
            elevations,
            dst_crs=MAP_CRS,
            dst_transform=from_origin(WEST, NORTH, CELL_SIZE_METRES, CELL_SIZE_METRES),
            dst_nodata=np.nan,
            resampling=Resampling.bilinear,
        )
    if not np.isfinite(elevations).all():
        parser.error("resampled grid contains missing or non-finite heights")

    heights_cm = np.rint(elevations.astype(np.float64) * 100).astype(np.int32)
    with args.output.open("x", encoding="ascii", newline="\n") as stream:
        np.savetxt(stream, heights_cm, fmt="%d", delimiter=",")


if __name__ == "__main__":
    main()
