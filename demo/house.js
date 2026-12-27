// Flat drawing of the home, for browsers without WebGL. Each part takes the colour of its effect on the price.
import { percent, t } from "./language.js";

const NS = "http://www.w3.org/2000/svg";
const GROUND = 262, LEFT = 112;
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

export const signed = (v) => `${v < -0.0005 ? "−" : v > 0.0005 ? "+" : ""}${percent(Math.abs(100 * v), Math.abs(v) < 0.0995 ? 1 : 0)}`;

export function tint(effect, neutral = "--grid") {
  const share = Math.round(62 * Math.min(1, Math.abs(effect) / 0.2));
  return `color-mix(in oklab, var(${effect < 0 ? "--s2" : "--s1"}) ${share}%, var(${neutral}))`;
}

function add(parent, name, attributes, text) {
  const element = document.createElementNS(NS, name);
  for (const key in attributes) element.setAttribute(key, attributes[key]);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

/** row: the completed home. effects: effect on the price of each part, as a fraction. */
export function drawHouse(host, row, effects) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "-20 0 540 352");
  svg.setAttribute("class", "house");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("Drawing of the home. The effect of each part is also listed below."));

  const part = (name) => add(svg, "g", { "data-part": name });
  const fill = (name) => ({ class: "shape", style: `fill:${tint(effects[name])}` });
  const label = (group, x, y, title, name, anchor = "middle") =>
    add(group, "text", { x, y, "text-anchor": anchor }, `${t(title)} ${signed(effects[name])}`);

  const width = clamp(150 + row["1stFlrSF"] / 14, 215, 250), right = LEFT + width, middle = LEFT + width / 2;
  const floors = row["2ndFlrSF"] > 0 ? 2 : 1, floor = floors === 2 ? 68 : 84;
  const eaves = GROUND - floors * floor, ridge = eaves - 58;

  const ground = part("location");
  add(ground, "rect", { x: 2, y: GROUND, width: 516, height: 86, rx: 6, ...fill("location") });
  label(ground, 506, GROUND + 74, "Location", "location", "end");

  const hasBasement = row.TotalBsmtSF > 0, basement = part("basement");
  add(basement, "rect", { x: LEFT, y: GROUND, width, height: 46, ...fill("basement"), class: `shape${hasBasement ? "" : " absent"}` });
  label(basement, middle, GROUND + 28, hasBasement ? "Basement" : "No basement", "basement");

  const hasFire = row.Fireplaces > 0, extras = part("extras");
  add(extras, "rect", { x: LEFT + 30, y: ridge + 2, width: 20, height: 56, ...fill("extras"), class: `shape${hasFire ? "" : " absent"}` });
  add(extras, "path", { class: "guide", d: `M${LEFT + 28},${ridge + 10}H${LEFT + 14}` });
  label(extras, LEFT + 10, ridge + 14, "Extras", "extras", "end");

  const roof = part("age");
  add(roof, "path", { d: `M${LEFT - 12},${eaves}L${LEFT + 52},${ridge}H${right - 52}L${right + 12},${eaves}Z`, ...fill("age") });
  label(roof, middle, eaves - 22, "Age", "age");

  const walls = part("both");
  add(walls, "rect", { x: LEFT, y: eaves, width, height: floors * floor, ...fill("both") });
  label(walls, middle, eaves + 18, "Size × quality", "both");

  const quality = part("quality"), door = middle - 15;
  for (let level = 0; level < floors; level++) {
    const y = GROUND - (level + 1) * floor + (floors === 2 && level === 0 ? 16 : 28);
    const columns = level === 0 ? [LEFT + 18, right - 52] : [LEFT + 18, middle - 17, right - 52];
    for (const x of columns) {
      add(quality, "rect", { x, y, width: 34, height: 30, ...fill("quality") });
      add(quality, "path", { class: "guide", d: `M${x + 17},${y}v30M${x},${y + 15}h34` });
    }
  }
  add(quality, "rect", { x: door, y: GROUND - 44, width: 30, height: 44, ...fill("quality") });
  const window = GROUND - floor + (floors === 2 ? 31 : 43);
  add(quality, "path", { class: "guide", d: `M${LEFT + 16},${window}H${LEFT - 6}` });
  label(quality, LEFT - 10, window + 4, "Quality", "quality", "end");

  const size = part("size"), y = ridge - 14;
  add(size, "path", { class: "guide", d: `M${LEFT},${y - 5}v10M${LEFT},${y}H${right}M${right},${y - 5}v10` });
  label(size, middle, y - 8, "Size", "size");

  const cars = row.GarageCars, garage = part("garage"), garageWidth = 34 * clamp(cars, 2, 3) + 12, top = GROUND - 58;
  const absent = cars > 0 ? "" : " absent";
  add(garage, "path", { d: `M${right},${top}h${garageWidth}V${GROUND}H${right}Z`, ...fill("garage"), class: `shape${absent}` });
  for (let i = 0; i < Math.min(cars, 3); i++) {
    const door = garageWidth / Math.min(cars, 3);
    add(garage, "path", { class: "guide", d: `M${right + i * door + 6},${GROUND}v-38h${door - 12}v38m0,-26h${12 - door}m0,13h${door - 12}` });
  }
  label(garage, right + 18, top - 10, cars > 0 ? "Garage" : "No garage", "garage", "start");

  host.replaceChildren(svg);
}
