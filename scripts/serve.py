#!/usr/bin/env python3
"""Serve the offline workbench and run the local Rust simulation."""

import argparse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "target/debug/storm-replay"
TERRAIN = ROOT / "map-data/salt-river.csv"
DEFAULTS = {"rain": 60, "inlet": 1275, "outlet": -1, "capacity": 100}
FILES = {
    "/": ("web/index.html", "text/html"),
    "/style.css": ("web/style.css", "text/css"),
    "/app.js": ("web/app.js", "text/javascript"),
    "/docs/MODEL.md": ("docs/MODEL.md", "text/plain"),
    "/docs/DATA-SOURCES.md": ("docs/DATA-SOURCES.md", "text/plain"),
    "/map-data/NOTICE.md": ("map-data/NOTICE.md", "text/plain"),
}


def parse_scenario(query, cell_count):
    supplied = parse_qs(query, keep_blank_values=True, strict_parsing=True, max_num_fields=4)
    if any(name not in DEFAULTS or len(values) != 1 for name, values in supplied.items()):
        raise ValueError("Use one value per setting: rain, inlet, outlet or capacity.")

    limits = {"rain": (0, 150), "inlet": (-1, cell_count - 1),
              "outlet": (-1, cell_count - 1), "capacity": (0, 5000)}
    scenario = DEFAULTS.copy()
    for name, values in supplied.items():
        try:
            value = int(values[0])
        except ValueError:
            raise ValueError(f"{name} must be a whole number.") from None
        low, high = limits[name]
        if not low <= value <= high:
            raise ValueError(f"{name} must be between {low} and {high}.")
        scenario[name] = value
    if scenario["inlet"] != -1 and scenario["inlet"] == scenario["outlet"]:
        raise ValueError("Choose different inlet and outlet cells.")
    return scenario


class Workbench(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path)
        if path.path == "/api/replay":
            self.replay(path.query)
            return

        asset = FILES.get(path.path)
        if asset is None:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        name, content_type = asset
        self.respond(HTTPStatus.OK, content_type, (ROOT / name).read_bytes())

    def replay(self, query):
        try:
            scenario = parse_scenario(query, self.server.cell_count)
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return

        args = [ENGINE, TERRAIN, str(scenario["rain"]), str(scenario["inlet"]),
                str(scenario["outlet"]), str(scenario["capacity"])]
        try:
            result = subprocess.run(args, capture_output=True, timeout=10, check=True)
            data = json.loads(result.stdout)
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            self.log_error("Simulation failed: %s", error)
            self.json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "The simulation could not run."})
            return

        data["scenario"] = scenario
        self.json(HTTPStatus.OK, data)

    def json(self, status, data):
        self.respond(status, "application/json", json.dumps(data, separators=(",", ":")).encode())

    def respond(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4174)
    args = parser.parse_args()
    if not ENGINE.is_file():
        parser.error("Build the engine first with cargo build --locked --offline.")

    with ThreadingHTTPServer(("127.0.0.1", args.port), Workbench) as server:
        rows = TERRAIN.read_text(encoding="utf-8").splitlines()
        server.cell_count = sum(len(row.split(",")) for row in rows)
        print(f"Storm Replay is running at http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
