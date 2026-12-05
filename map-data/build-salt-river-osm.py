"""Clip the pinned OpenStreetMap extract to the Salt River terrain footprint."""

import argparse
import hashlib
import json
from pathlib import Path

import osmium
from pyproj import Transformer
from shapely import bounds, from_wkb, make_valid, normalize, orient_polygons, set_precision, transform
from shapely.geometry import MultiLineString, MultiPolygon, box, mapping


SOURCE_SHA256 = "2325f52f109ea3a4751d451bf3dbae0cb27675bea52dd45f33d1d8b3d1635379"
ATTRIBUTION = "© OpenStreetMap contributors"
LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/"

# The outer cell edges of the Copernicus crop, in EPSG:32734 (metres).
TERRAIN = box(265140, 6241890, 266580, 6243330)
TO_TERRAIN = Transformer.from_crs("EPSG:4326", "EPSG:32734", always_xy=True)
TO_GEOJSON = Transformer.from_crs("EPSG:32734", "EPSG:4326", always_xy=True)

STREETS = {
    "motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link",
    "trunk_link", "primary_link", "secondary_link", "tertiary_link", "unclassified",
    "residential", "living_street", "pedestrian",
}
ROADS = STREETS | {"service", "busway", "footway", "cycleway", "path", "steps", "track"}
WATERWAYS = {"river", "stream", "canal", "drain", "ditch"}
WATER_AREAS = {"river", "canal", "lake", "pond", "reservoir", "basin"}
PLACES = {"suburb", "quarter", "neighbourhood", "locality"}


def same_dimension_parts(geometry, kind):
    if geometry.is_empty:
        return
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from same_dimension_parts(part, kind)


def clip_to_terrain(geometry, kind):
    projected = transform(geometry, TO_TERRAIN.transform, interleaved=False)
    cut = make_valid(projected).intersection(TERRAIN)
    parts = list(same_dimension_parts(cut, kind))
    if not parts:
        return None
    if len(parts) == 1:
        cut = parts[0]
    elif kind == "Polygon":
        cut = MultiPolygon(parts)
    else:
        cut = MultiLineString(parts)

    geographic = transform(cut, TO_GEOJSON.transform, interleaved=False)
    rounded = set_precision(geographic, 0.0000001)
    if rounded.is_empty:
        return None
    return orient_polygons(normalize(rounded))


def classify(element):
    tags = element.tags
    name = tags.get("name")
    if element.is_area():
        if tags.get("building", "no") != "no":
            return "buildings", "building", None
        if tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
            water = tags.get("water")
            return "water", water if water in WATER_AREAS else "water", name

    if element.is_way():
        highway = tags.get("highway")
        if highway in ROADS and tags.get("access") not in {"private", "no"}:
            return "roads", highway, name if highway in STREETS else None
        waterway = tags.get("waterway")
        if waterway in WATERWAYS and tags.get("natural") != "water":
            return "water", waterway, name
        if tags.get("railway") == "rail":
            return "rail", "rail", None

    if element.is_node() and name:
        if tags.get("place") in PLACES:
            return "labels", tags["place"], name
        if tags.get("railway") in {"station", "halt"}:
            return "labels", tags["railway"], name

    return None


def make_collection(source):
    factory = osmium.geom.WKBFactory()
    features = []
    extents = []
    for element in osmium.FileProcessor(str(source)).with_locations().with_areas():
        classification = classify(element)
        if classification is None:
            continue
        layer, category, name = classification
        if element.is_area():
            source_type = "way" if element.from_way() else "relation"
            feature_id = f"{source_type}/{element.orig_id()}"
            geometry = clip_to_terrain(from_wkb(factory.create_multipolygon(element)), "Polygon")
        elif element.is_way():
            feature_id = f"way/{element.id}"
            geometry = clip_to_terrain(from_wkb(factory.create_linestring(element)), "LineString")
        else:
            feature_id = f"node/{element.id}"
            geometry = clip_to_terrain(from_wkb(factory.create_point(element)), "Point")
        if geometry is None:
            continue

        properties = {"layer": layer, "class": category}
        if name:
            properties["name"] = name
        features.append({
            "type": "Feature",
            "id": feature_id,
            "properties": properties,
            "geometry": mapping(geometry),
        })
        extents.append(bounds(geometry))

    if not features or len({feature["id"] for feature in features}) != len(features):
        raise ValueError("expected a non-empty collection with unique OSM identifiers")
    west, south, east, north = zip(*extents)
    return {
        "type": "FeatureCollection",
        "attribution": ATTRIBUTION,
        "license": LICENSE,
        "bbox": [min(west), min(south), max(east), max(north)],
        "features": sorted(features, key=lambda feature: (feature["properties"]["layer"], feature["id"])),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="original OpenStreetMap .osm download")
    parser.add_argument("output", type=Path, help="new GeoJSON file")
    args = parser.parse_args()

    with args.source.open("rb") as stream:
        actual_hash = hashlib.file_digest(stream, "sha256").hexdigest()
    if actual_hash != SOURCE_SHA256:
        parser.error(f"source extract SHA-256 differs from the pinned input ({actual_hash})")

    collection = make_collection(args.source)
    # Keep each feature on its own line for readable diffs without inflating the file.
    features = collection.pop("features")
    with args.output.open("x", encoding="utf-8", newline="\n") as stream:
        header = json.dumps(collection, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        stream.write(header.removesuffix("}") + ',"features":[\n')
        for index, feature in enumerate(features):
            if index:
                stream.write(",\n")
            json.dump(feature, stream, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        stream.write("\n]}\n")


if __name__ == "__main__":
    main()
