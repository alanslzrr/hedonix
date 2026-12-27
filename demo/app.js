import { bars, chart, onResize, slider } from "./chart.js";
import { drawHouse, percent } from "./house.js";
import { describe } from "./labels.js";
import { Model } from "./model.js";
import { segmented, tiles } from "./tiles.js";

const model = new Model(await (await fetch("model.json")).json());
const $ = (id) => document.getElementById(id);
const dollars = (v) => `$${Math.round(v).toLocaleString("en")}`;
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
const OPTIONAL = {
  TotalBsmtSF: ["Basement area", [[0, "No basement"], ...[500, 800, 1100, 1500, 2000].map((v) => [v, `${v.toLocaleString("en")} sq ft`])]],
  KitchenQual: ["Kitchen quality", [["Ex", "Excellent"], ["Gd", "Good"], ["TA", "Typical"], ["Fa", "Fair"]]],
  OverallCond: ["Overall condition", [[3, "3 of 10"], [5, "5 of 10"], [7, "7 of 10"], [9, "9 of 10"]]],
  LotArea: ["Lot area", [3000, 6000, 9500, 14000, 25000].map((v) => [v, `${v.toLocaleString("en")} sq ft`])],
  BedroomAbvGr: ["Bedrooms", [1, 2, 3, 4, 5].map((v) => [v, v])],
  Fireplaces: ["Fireplaces", [0, 1, 2].map((v) => [v, v || "None"])],
  CentralAir: ["Air conditioning", [["Y", "Yes"], ["N", "No"]]],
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

$("Neighborhood").append(...Object.entries(NEIGHBORHOODS).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => new Option(name, code)));
$("field").append(...Object.entries(CURVES).map(([name, { label }]) => new Option(label, name)));
for (const [name, [label, options]] of Object.entries(OPTIONAL)) {
  const control = element("label", "control"), select = element("select");
  select.id = name;
  select.append(new Option("Not set", ""), ...options.map(([value, text]) => new Option(text, value)));
  control.append(element("span", "", label), select);
  $("optional").append(control);
}

let queued = false;
const changed = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
};
const format = { GrLivArea: (v) => `${v.toLocaleString("en")} sq ft`, OverallQual: (v) => `${v} of 10`, GarageCars: (v) => v || "No garage" };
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
  host.replaceChildren(line(head, "th"), ...rows.map((cells) => line(cells, "td")));
}

/** Mark the same part in the drawing and in the list. */
function mark(name) {
  for (const item of document.querySelectorAll("[data-part]")) item.classList.toggle("on", item.dataset.part === name);
}

function drawEffects(effects) {
  const values = Object.values(effects), low = Math.min(0, ...values), span = Math.max(0, ...values) - low || 1;
  $("effects").style.setProperty("--zero", `${(-100 * low) / span}%`);
  $("effects").replaceChildren(...Object.entries(effects).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([name, value]) => {
    const row = element("div"), track = element("span", "track"), bar = element("i", value < 0 ? "down" : "up");
    row.dataset.part = name;
    bar.style.width = `${(100 * Math.abs(value)) / span}%`;
    track.append(bar);
    row.append(element("span", "", PARTS[name]), track, element("b", "", percent(value)));
    return row;
  }));
}

function drawCurve(home) {
  const name = $("field").value, { label, unit, low, high, step } = CURVES[name];
  const x = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const y = x.map((value) => model.predict({ ...home, [name]: value }) / 1000);
  const number = (v) => (name === "YearBuilt" ? String(v) : v.toLocaleString("en"));
  chart($("curve"), {
    x, xLabel: unit, yLabel: "Estimated price, thousands of dollars", title: `Estimated price by ${label.toLowerCase()}`, height: 280,
    format: (v) => dollars(1000 * v), xFormat: number, xTick: number,
    series: [{ name: "Estimate", color: "var(--s1)", y }],
    events: [{ x: Math.max(low, home[name]), label: "This home" }],
  });
}

function draw() {
  const home = stated(), result = model.explain(home), { row, neighbors, price, shap } = result;
  const logs = Object.fromEntries(Object.keys(PARTS).map((name) => [name, 0]));
  for (const { feature, value } of shap) logs[describe(feature).group] += value;
  const effects = Object.fromEntries(Object.entries(logs).map(([name, value]) => [name, Math.expm1(value)]));

  tiles($("tiles"), [
    ["Estimated price", dollars(price)],
    ["Typical home", dollars(model.baseline)],
    ["Difference", percent(price / model.baseline - 1)],
  ]);
  drawHouse($("house"), row, effects);
  $("parts-note").textContent = `The typical home, ${dollars(model.baseline)}, is the geometric mean of the estimates for 50 homes. Multiplying it by every effect gives the price.`;
  drawEffects(effects);
  table($("features-table"), ["Feature", "Effect"], shap.toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 15).map(({ feature, value }) => {
    const { label } = describe(feature), option = feature.includes("_") ? feature.slice(feature.indexOf("_") + 1) : "";
    return [option ? `${label}: ${NEIGHBORHOODS[option] ?? option.replace("infrequent_sklearn", "uncommon value")}` : label, percent(Math.expm1(value))];
  }));
  drawCurve(home);

  const sale = (name, i) => model.value(model.columns[name], i);
  table($("sales"), ["Neighborhood", "Sold for", "Year of sale", "Living area", "Quality", "Built", "Garage", "Baths"], neighbors.map((i) => [
    NEIGHBORHOODS[sale("Neighborhood", i)], dollars(model.sale_prices[i]), sale("YrSold", i), `${sale("GrLivArea", i).toLocaleString("en")} sq ft`,
    sale("OverallQual", i), sale("YearBuilt", i), sale("GarageCars", i), sale("FullBath", i),
  ]));
  table($("completed"), ["Field", "Value"], model.fields.filter(({ name }) => !(name in home)).map(({ name }) => [describe(name).label, row[name] ?? "None"]));
}

bars($("error-bars"), [["6 fields", 7.9], ["23 fields", 6.1], ["79 fields", 5.7]].map(([label, error]) => ({
  label, share: error / 7.9, text: `${error}%`, color: "var(--muted)",
})));
for (const id of ["Neighborhood", ...Object.keys(OPTIONAL)]) $(id).addEventListener("change", edited);
$("field").addEventListener("change", () => drawCurve(stated()));
document.addEventListener("pointerover", (event) => mark(event.target.closest?.("[data-part]")?.dataset.part));
example.set("family");
useExample("family");
draw();
onResize(draw);
