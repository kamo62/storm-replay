"use strict";

const byId = (id) => document.getElementById(id);
const form = byId("scenario");
const settings = byId("scenario-controls");
const rain = byId("rain");
const capacity = byId("capacity");
const enabled = byId("drain-enabled");
const scope = byId("off-map");
const drainDetails = byId("drain-details");
const outletDetails = byId("outlet-details");
const time = byId("time-step");
const status = byId("status");
const retry = byId("retry");
const replay = byId("replay");
const maps = { baseline: byId("baseline-map"), proposed: byId("proposed-map") };
const endpoints = {
  inlet: { row: byId("inlet-row"), column: byId("inlet-column"), button: byId("pick-inlet") },
  outlet: { row: byId("outlet-row"), column: byId("outlet-column"), button: byId("pick-outlet") },
};
const number = new Intl.NumberFormat("en-ZA", { maximumFractionDigits: 2 });
const WATER_SHADES = ["#80c6c1", "#4ba5b5", "#297e9c", "#185b80", "#113e60"];
const WATER_BOUNDS = [10, 30, 100, 300];

let result;
let terrain;
let selecting;
let busy = false;

function setStatus(message, error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
}

function setSelection(which) {
  selecting = which;
  for (const [name, fields] of Object.entries(endpoints)) {
    fields.button.setAttribute("aria-pressed", String(name === which));
  }
  maps.proposed.classList.toggle("is-picking", Boolean(which));
  byId("placement").textContent = which
    ? "Choose the " + which + " on this map."
    : "Rows run north to south, columns west to east.";
}

function syncControls() {
  drainDetails.disabled = !enabled.checked;
  outletDetails.hidden = scope.checked;
  for (const field of [endpoints.outlet.row, endpoints.outlet.column]) {
    field.disabled = scope.checked;
  }
  if (!enabled.checked || (scope.checked && selecting === "outlet")) {
    setSelection(undefined);
  }
}

function coordinates(index) {
  return { row: Math.floor(index / result.width) + 1, column: index % result.width + 1 };
}

function setEndpoint(which, index) {
  const { row, column } = coordinates(index);
  endpoints[which].row.value = row;
  endpoints[which].column.value = column;
}

function endpointIndex(which) {
  return (endpoints[which].row.valueAsNumber - 1) * result.width
    + endpoints[which].column.valueAsNumber - 1;
}

function setDimensions() {
  for (const fields of Object.values(endpoints)) {
    fields.row.max = result.height;
    fields.column.max = result.width;
  }
  byId("map-size").textContent = result.width + " × " + result.height + " cells at "
    + result.cellSizeM + " m";
  for (const canvas of Object.values(maps)) {
    canvas.width = terrain.width;
    canvas.height = terrain.height;
    canvas.style.aspectRatio = result.width + " / " + result.height;
  }
}

function initControls() {
  const scenario = result.scenario;
  rain.value = scenario.rain;
  capacity.value = scenario.capacity;
  enabled.checked = scenario.inlet >= 0;
  scope.checked = scenario.outlet < 0;
  const middle = Math.floor(result.height / 2) * result.width + Math.floor(result.width / 2);
  setEndpoint("inlet", scenario.inlet >= 0 ? scenario.inlet : middle);
  setEndpoint("outlet", scenario.outlet >= 0 ? scenario.outlet : 0);
  syncControls();
}

function editNotice() {
  setStatus("Settings changed. Run the storm to update the comparison.");
}

function makeTerrain({ width, height, elevationCm: heights }) {
  const canvas = document.createElement("canvas");
  const pixelScale = 12;
  canvas.width = width * pixelScale;
  canvas.height = height * pixelScale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  const min = Math.min(...heights);
  const span = Math.max(Math.max(...heights) - min, 1);

  const heightAt = (x, y) => heights[
    Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))
  ];
  for (let index = 0; index < heights.length; index++) {
    const x = index % width;
    const y = Math.floor(index / width);
    const elevation = heights[index];
    const relative = Math.sqrt((elevation - min) / span);
    const slope = (heightAt(x + 1, y) - heightAt(x - 1, y))
      + (heightAt(x, y + 1) - heightAt(x, y - 1));
    const relief = Math.max(-22, Math.min(22, slope / 22));
    const red = Math.round(147 + relative * 67 + relief);
    const green = Math.round(174 + relative * 26 + relief);
    const blue = Math.round(153 + relative * 16 + relief);
    context.fillStyle = "rgb(" + red + "," + green + "," + blue + ")";
    context.fillRect(x * pixelScale, y * pixelScale, pixelScale, pixelScale);

    const band = Math.floor(elevation / 500);
    context.fillStyle = "rgba(30,60,45,0.18)";
    if (x > 0 && Math.floor(heights[index - 1] / 500) !== band) {
      context.fillRect(x * pixelScale, y * pixelScale, 1, pixelScale);
    }
    if (y > 0 && Math.floor(heights[index - width] / 500) !== band) {
      context.fillRect(x * pixelScale, y * pixelScale, pixelScale, 1);
    }
  }
  return canvas;
}

function drawMap(canvas, frame, showDrain) {
  const context = canvas.getContext("2d");
  const cell = canvas.width / result.width;
  context.drawImage(terrain, 0, 0);
  context.globalAlpha = .82;
  for (let index = 0; index < frame.depthMm.length; index++) {
    const depth = frame.depthMm[index];
    if (depth <= 0) continue;
    const shade = WATER_BOUNDS.findIndex((bound) => depth < bound);
    context.fillStyle = shade === -1 ? WATER_SHADES.at(-1) : WATER_SHADES[shade];
    context.fillRect((index % result.width) * cell, Math.floor(index / result.width) * cell, cell, cell);
  }
  context.globalAlpha = 1;
  if (showDrain && result.scenario.inlet >= 0) drawDrain(context, cell);
  drawMapScale(context, cell);
}

function drawDrain(context, cell) {
  const { inlet, outlet } = result.scenario;
  function centre(index) {
    return [((index % result.width) + .5) * cell, (Math.floor(index / result.width) + .5) * cell];
  }
  const [inletX, inletY] = centre(inlet);
  const radius = cell * .63;
  context.strokeStyle = "#fffdf8";
  context.lineWidth = 2;
  context.fillStyle = "#a95612";
  if (outlet >= 0) {
    const [outletX, outletY] = centre(outlet);
    context.beginPath();
    context.setLineDash([7, 5]);
    context.moveTo(inletX, inletY);
    context.lineTo(outletX, outletY);
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(outletX, outletY - radius);
    context.lineTo(outletX + radius, outletY);
    context.lineTo(outletX, outletY + radius);
    context.lineTo(outletX - radius, outletY);
    context.closePath();
    context.fill();
    context.stroke();
  }
  context.beginPath();
  context.arc(inletX, inletY, radius, 0, 2 * Math.PI);
  context.fill();
  context.stroke();
}

function drawMapScale(context, cell) {
  const width = context.canvas.width;
  const height = context.canvas.height;
  const barCells = Math.min(10, Math.floor(result.width / 3));
  context.font = "600 14px system-ui, sans-serif";
  context.textAlign = "center";
  context.fillStyle = "#fbfcf5";
  context.fillRect(width - 39, 10, 27, 47);
  context.fillStyle = "#233d34";
  context.fillText("N", width - 25, 28);
  context.beginPath();
  context.moveTo(width - 25, 32);
  context.lineTo(width - 31, 46);
  context.lineTo(width - 20, 46);
  context.fill();

  if (!barCells) return;
  const barWidth = barCells * cell;
  const y = height - 31;
  context.fillStyle = "#fbfcf5";
  context.fillRect(11, y - 10, barWidth + 16, 30);
  context.fillStyle = "#233d34";
  context.fillText(barCells * result.cellSizeM + " m", 19 + barWidth / 2, y + 4);
  context.fillRect(19, y + 9, barWidth, 2);
  context.fillRect(19, y + 7, 2, 6);
  context.fillRect(17 + barWidth, y + 7, 2, 6);
}

function addMetric(label, format, before, after) {
  const row = byId("metrics").insertRow();
  const heading = document.createElement("th");
  heading.scope = "row";
  heading.textContent = label;
  row.append(heading);
  row.insertCell().textContent = format(before);
  row.insertCell().textContent = format(after);
}

function render() {
  const step = time.valueAsNumber;
  const minute = step * result.stepSeconds / 60;
  const phase = step === 0 ? "Before rain" : step < 12 ? "Rain falling"
    : step === 12 ? "Rain ends" : "After rain";
  byId("time-readout").textContent = minute + " min · " + phase;
  time.setAttribute("aria-valuetext", minute + " minutes, " + phase);

  const { baseline, withDrain, scenario, cellSizeM } = result;
  const original = baseline[step];
  const revised = withDrain[step];
  drawMap(maps.baseline, original, false);
  drawMap(maps.proposed, revised, true);

  const mm = (value) => number.format(value) + " mm";
  const volume = (value) => number.format(value / 1e6) + " m³";
  const area = (value) => number.format(value * cellSizeM * cellSizeM / 1e4) + " ha";
  byId("metrics").replaceChildren();
  addMetric("Deepest cell", mm, original.maxDepthMm, revised.maxDepthMm);
  if (scenario.inlet >= 0) {
    addMetric("Depth at inlet", mm, original.depthMm[scenario.inlet], revised.depthMm[scenario.inlet]);
  }
  addMetric("Wet area (≥1 mm)", area, original.wetCells, revised.wetCells);
  addMetric("Rain received", volume, original.rainMl, revised.rainMl);
  addMetric("Water on map", volume, original.storedMl, revised.storedMl);
  addMetric("Through drain", volume, original.throughDrainMl, revised.throughDrainMl);
  addMetric("Discharged off map", volume, original.dischargedMl, revised.dischargedMl);

  const areaLabel = scenario.inlet < 0 ? "drain disabled"
    : scenario.capacity + " L/s drain, " + (scenario.outlet < 0 ? "off-map outlet" : "on-map outlet");
  byId("run-description").textContent = "Last run: " + scenario.rain + " mm rainfall, " + areaLabel + ".";
}

async function runScenario(params) {
  if (busy) return;
  busy = true;
  settings.disabled = true;
  retry.hidden = true;
  time.disabled = true;
  replay.setAttribute("aria-busy", "true");
  setSelection(undefined);
  setStatus("Running storm replay…");

  try {
    const url = params ? "/api/replay?" + new URLSearchParams(params).toString() : "/api/replay";
    const response = await fetch(url);
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      throw new Error(details?.error || "The engine returned HTTP " + response.status + ".");
    }
    const next = await response.json();
    const { width, height, elevationCm, baseline, withDrain, scenario } = next;
    const size = width * height;
    if (!scenario || !size || elevationCm?.length !== size || !baseline?.length
        || baseline.length !== withDrain?.length
        || ![...baseline, ...withDrain].every((frame) => frame?.depthMm?.length === size)) {
      throw new Error("The engine returned an incomplete replay.");
    }
    const initial = !result;
    if (initial) terrain = makeTerrain(next);
    result = next;
    if (initial) {
      setDimensions();
      initControls();
    }
    time.max = result.baseline.length - 1;
    render();
    setStatus("Replay ready. Move the time slider to inspect the results.");
  } catch (error) {
    const context = result ? " The last successful comparison is still shown." : "";
    setStatus("Couldn’t run the storm. " + error.message + context, true);
    retry.hidden = Boolean(result);
  } finally {
    replay.setAttribute("aria-busy", "false");
    busy = false;
    settings.disabled = !result;
    time.disabled = !result;
  }
}

enabled.addEventListener("input", syncControls);
scope.addEventListener("input", syncControls);
form.addEventListener("input", editNotice);
time.addEventListener("input", render);
retry.addEventListener("click", () => runScenario());
for (const [which, fields] of Object.entries(endpoints)) {
  fields.button.addEventListener("click", () => setSelection(selecting === which ? undefined : which));
}
maps.proposed.addEventListener("click", (event) => {
  if (busy || !result || !selecting) return;
  const rect = maps.proposed.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) * result.width / rect.width);
  const y = Math.floor((event.clientY - rect.top) * result.height / rect.height);
  if (x < 0 || y < 0 || x >= result.width || y >= result.height) return;
  setEndpoint(selecting, y * result.width + x);
  setSelection(undefined);
  editNotice();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const inlet = enabled.checked ? endpointIndex("inlet") : -1;
  const outlet = enabled.checked && !scope.checked ? endpointIndex("outlet") : -1;
  if (inlet >= 0 && inlet === outlet) {
    setStatus("Choose an outlet in a different cell from the inlet.", true);
    endpoints.outlet.row.focus();
    return;
  }
  runScenario({
    rain: rain.value,
    inlet,
    outlet,
    capacity: enabled.checked ? capacity.value : 0,
  });
});

runScenario();
