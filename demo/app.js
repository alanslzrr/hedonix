import { bars, chart, onResize, slider } from "./chart.js";
import { drawHouse, signed } from "./house.js";
import { describe } from "./labels.js";
import { current, number, onLanguage, percent, t } from "./language.js";
import { Model } from "./model.js";
import { segmented, tiles } from "./tiles.js";

const model = new Model(await (await fetch("model.json")).json());
const $ = (id) => document.getElementById(id);
const dollars = (v) => (current() === "es" ? `${number(Math.round(v))}\u00a0$` : `$${number(Math.round(v))}`);
const area = (v) => t("{area} sq ft", { area: number(v) });
const score = (v) => t("{score} of 10", { score: v });
const element = (tag, className, text) => Object.assign(document.createElement(tag), { className: className || "", textContent: text ?? "" });

const NEIGHBORHOODS = {
  Blmngtn: "Bloomington Heights", Blueste: "Bluestem", BrDale: "Briardale", BrkSide: "Brookside", ClearCr: "Clear Creek", CollgCr: "College Creek",
  Crawfor: "Crawford", Edwards: "Edwards", Gilbert: "Gilbert", IDOTRR: "Iowa DOT and Rail Road", MeadowV: "Meadow Village", Mitchel: "Mitchell",
  NAmes: "North Ames", NoRidge: "Northridge", NPkVill: "Northpark Villa", NridgHt: "Northridge Heights", NWAmes: "Northwest Ames", OldTown: "Old Town",
  SWISU: "South and West of the university", Sawyer: "Sawyer", SawyerW: "Sawyer West", Somerst: "Somerset", StoneBr: "Stone Brook", Timber: "Timberland", Veenker: "Veenker",
};
const PARTS = {
  both: "Size × quality", size: "Size", quality: "Quality", age: "Age", location: "Location", basement: "Basement",
  garage: "Garage", bathrooms: "Bathrooms", extras: "Fireplace, porch, pool", sale: "Sale type and date",
};
// Label, values and the text of a value.
const OPTIONAL = {
  TotalBsmtSF: ["Basement area", [0, 500, 800, 1100, 1500, 2000], (v) => (v === "0" ? t("No basement") : area(Number(v)))],
  KitchenQual: ["Kitchen quality", ["Ex", "Gd", "TA", "Fa"], (v) => t({ Ex: "Excellent", Gd: "Good", TA: "Typical", Fa: "Fair" }[v])],
  OverallCond: ["Overall condition", [3, 5, 7, 9], score],
  LotArea: ["Lot area", [3000, 6000, 9500, 14000, 25000], (v) => area(Number(v))],
  BedroomAbvGr: ["Bedrooms", [1, 2, 3, 4, 5], (v) => v],
  Fireplaces: ["Fireplaces", [0, 1, 2], (v) => (v === "0" ? t("No fireplace") : v)],
  CentralAir: ["Air conditioning", ["Y", "N"], (v) => t({ Y: "Yes", N: "No" }[v])],
};
const EXAMPLES = {
  small: { GrLivArea: 900, OverallQual: 5, YearBuilt: 1925, GarageCars: 1, FullBath: 1, Neighborhood: "OldTown" },
  family: { GrLivArea: 1700, OverallQual: 7, YearBuilt: 1998, GarageCars: 2, FullBath: 2, Neighborhood: "CollgCr" },
  large: { GrLivArea: 2600, OverallQual: 9, YearBuilt: 2006, GarageCars: 3, FullBath: 2, Neighborhood: "NridgHt" },
};
const CURVES = {
  GrLivArea: { label: "Living area", unit: "Square feet", low: 600, high: 3200, step: 50 },
  OverallQual: { label: "Overall quality", unit: "Quality", low: 1, high: 10, step: 1 },
  YearBuilt: { label: "Year built", unit: "Year", low: 1900, high: 2010, step: 5 },
  GarageCars: { label: "Garage spaces", unit: "Spaces", low: 0, high: 4, step: 1 },
  FullBath: { label: "Full bathrooms", unit: "Bathrooms", low: 0, high: 3, step: 1 },
};

$("Neighborhood").append(...Object.keys(NEIGHBORHOODS).map((code) => new Option("", code)));
$("field").append(...Object.keys(CURVES).map((name) => new Option("", name)));
for (const [name, [, values]] of Object.entries(OPTIONAL)) {
  const control = element("label", "control"), select = element("select");
  select.id = name;
  select.append(new Option("", ""), ...values.map((value) => new Option("", value)));
  control.append(element("span"), select);
  $("optional").append(control);
}

/** Write the texts of the lists. Their selection stays when the language changes. */
function nameOptions() {
  const name = (id, text) => { for (const option of $(id).options) option.text = text(option.value); };
  const places = $("Neighborhood"), chosen = places.value;
  name("Neighborhood", (code) => t(NEIGHBORHOODS[code]));
  places.append(...[...places.options].sort((a, b) => a.text.localeCompare(b.text)));
  places.value = chosen;
  name("field", (field) => t(CURVES[field].label));
  for (const [id, [label, , text]] of Object.entries(OPTIONAL)) {
    $(id).previousElementSibling.textContent = t(label);
    name(id, (value) => (value === "" ? t("Not set") : text(value)));
  }
}
nameOptions();

let queued = false;
const changed = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
};
const format = { GrLivArea: area, OverallQual: score, GarageCars: (v) => v || t("No garage") };
const edited = () => { example.set(null); changed(); };
const sliders = Object.fromEntries(Object.keys(CURVES).map((name) => [name, slider(name, edited, format[name])]));
const example = segmented("example", [["small", "Small, old"], ["family", "Family"], ["large", "Large, new"]], (name) => { useExample(name); changed(); });

function useExample(name) {
  for (const field in EXAMPLES[name]) sliders[field] ? sliders[field].set(EXAMPLES[name][field]) : ($(field).value = EXAMPLES[name][field]);
  for (const field in OPTIONAL) $(field).value = "";
}

function stated() {
  const home = Object.fromEntries(Object.entries(sliders).map(([name, value]) => [name, value()]));
  home.Neighborhood = $("Neighborhood").value;
  for (const name in OPTIONAL) if ($(name).value !== "") home[name] = $(name).value;
  return home;
}

function table(host, head, rows) {
  const line = (cells, tag) => {
    const row = element("tr");
    row.append(...cells.map((text) => element(tag, "", text)));
    return row;
  };
  host.replaceChildren(line(head.map((name) => t(name)), "th"), ...rows.map((cells) => line(cells, "td")));
}

/** Mark the same part in the drawing and in the list. */
function mark(name) {
  for (const item of document.querySelectorAll("[data-part]")) item.classList.toggle("on", item.dataset.part === name);
  model3d?.mark(name);
}

const effectRows = Object.fromEntries(Object.keys(PARTS).map((name) => {
  const row = element("div"), track = element("span", "track");
  row.dataset.part = name;
  track.append(element("i"));
  row.append(element("span"), track, element("b"));
  return [name, row];
}));
let lengths, lengthsFrame;

function drawBars(effects) {
  const values = Object.values(effects), low = Math.min(0, ...values), span = Math.max(0, ...values) - low || 1;
  lengths = effects;
  $("effects").style.setProperty("--zero", `${(-100 * low) / span}%`);
  for (const [name, value] of Object.entries(effects)) {
    const bar = effectRows[name].querySelector("i");
    bar.className = value < 0 ? "down" : "up";
    bar.style.width = `${(100 * Math.abs(value)) / span}%`;
  }
}

/** The figures and their order change at once. The bars follow in the same time as the drawing. */
function drawEffects(effects) {
  const from = lengths, start = performance.now();
  for (const [name, row] of Object.entries(effectRows)) {
    row.firstChild.textContent = t(PARTS[name]);
    row.lastChild.textContent = signed(effects[name]);
  }
  const order = Object.keys(effects).sort((a, b) => Math.abs(effects[b]) - Math.abs(effects[a])).map((name) => effectRows[name]);
  if (order.some((row, i) => row !== $("effects").children[i])) $("effects").replaceChildren(...order);
  cancelAnimationFrame(lengthsFrame);
  if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) return drawBars(effects);
  const move = (now) => {
    const k = Math.min(1, Math.max(0, now - start) / 260), eased = 1 - (1 - k) ** 3;
    drawBars(k < 1 ? Object.fromEntries(Object.entries(effects).map(([name, value]) => [name, from[name] + (value - from[name]) * eased])) : effects);
    if (k < 1) lengthsFrame = requestAnimationFrame(move);
  };
  lengthsFrame = requestAnimationFrame(move);
}

function drawCurve(home) {
  const name = $("field").value, { label, unit, low, high, step } = CURVES[name];
  const x = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const y = x.map((value) => model.predict({ ...home, [name]: value }) / 1000);
  const plain = (v) => (name === "YearBuilt" ? String(v) : number(v));
  chart($("curve"), {
    x, xLabel: t(unit), yLabel: t("Estimated price, thousands of dollars"), title: t("Estimated price by {field}", { field: t(label).toLowerCase() }), height: 280,
    format: (v) => dollars(1000 * v), xFormat: plain, xTick: plain,
    series: [{ name: t("Estimate"), color: "var(--s1)", y }],
    events: [{ x: Math.max(low, home[name]), label: t("This home") }],
  });
}

function drawErrors() {
  bars($("error-bars"), [[6, 7.9], [23, 6.1], [79, 5.7]].map(([count, error]) => ({
    label: t("{count} fields", { count }), share: error / 7.9, text: percent(error, 1), color: "var(--muted)",
  })));
}

// The model in three dimensions loads after the first estimate. Without WebGL there is a flat drawing.
let house, model3d;
const drawHome = () => { if (model3d) model3d.draw(house.row, house.effects); else if (model3d === null) drawHouse($("house"), house.row, house.effects); };

function draw() {
  const home = stated(), result = model.explain(home), { row, neighbors, price, shap } = result;
  const logs = Object.fromEntries(Object.keys(PARTS).map((name) => [name, 0]));
  for (const { feature, value } of shap) logs[describe(feature).group] += value;
  const effects = Object.fromEntries(Object.entries(logs).map(([name, value]) => [name, Math.expm1(value)]));

  tiles($("tiles"), [
    [t("Estimated price"), dollars(price)],
    [t("Typical home"), dollars(model.baseline)],
    [t("Difference"), signed(price / model.baseline - 1)],
  ]);
  house = { row, effects };
  drawHome();
  $("parts-note").textContent = t("The typical home, {price}, is the geometric mean of the estimates for 50 homes. Multiplying it by every effect gives the price.", { price: dollars(model.baseline) });
  drawEffects(effects);
  table($("features-table"), ["Feature", "Effect"], shap.toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 15).map(({ feature, value }) => {
    const label = t(describe(feature).label), option = feature.includes("_") ? feature.slice(feature.indexOf("_") + 1) : "";
    const chosen = option in NEIGHBORHOODS ? t(NEIGHBORHOODS[option]) : option.replace("infrequent_sklearn", t("uncommon value"));
    return [option ? `${label}: ${chosen}` : label, signed(Math.expm1(value))];
  }));
  drawCurve(home);

  const sale = (name, i) => model.value(model.columns[name], i);
  table($("sales"), ["Sold for", "Living area", "Quality", "Built", "Garage", "Baths", "Year of sale", "Neighborhood"], neighbors.map((i) => [
    dollars(model.sale_prices[i]), area(sale("GrLivArea", i)), sale("OverallQual", i), sale("YearBuilt", i),
    sale("GarageCars", i), sale("FullBath", i), sale("YrSold", i), t(NEIGHBORHOODS[sale("Neighborhood", i)]),
  ]));
  table($("completed"), ["Field", "Value"], model.fields.filter(({ name }) => !(name in home)).map(({ name }) => [t(describe(name).label), t(String(row[name] ?? "None"))]));
}

for (const id of ["Neighborhood", ...Object.keys(OPTIONAL)]) $(id).addEventListener("change", edited);
$("field").addEventListener("change", () => drawCurve(stated()));
document.addEventListener("pointerover", (event) => { if (!model3d?.host.contains(event.target)) mark(event.target.closest?.("[data-part]")?.dataset.part); });
$("house").addEventListener("part", (event) => mark(event.detail ?? undefined));
example.set("family");
useExample("family");
draw();
drawErrors();
onResize(draw);
import("./model3d.js").then(({ Model3D }) => { model3d = new Model3D($("house")); $("turn").hidden = false; }).catch(() => { model3d = null; }).then(drawHome);
onLanguage(() => { nameOptions(); draw(); drawErrors(); });
