// The served model of Hedonix in the browser: completion of omitted fields, preprocessing, trees
// and exact SHAP values. apps/api/tests/test_demo_page.py compares the results with the API.

const NEIGHBORS = 5;
const distances = new WeakMap();
const FACTORIAL = [1, 1, 2, 6, 24, 120, 720];
const given = (value) => value !== undefined && value !== null && value !== "";

export class Model {
  constructor(data) {
    Object.assign(this, data);
    this.columns = Object.fromEntries(data.fields.map((f) => [f.name, f]));
    this.count = data.sale_prices.length;
    this.trees = data.trees.map(([features, values, left, right]) => ({ features, values: Float32Array.from(values), left, right }));
    this.reference = data.background.map((i) => this.encode(this.home(i)));
    this.baselineLog = this.reference.reduce((sum, row) => sum + this.predictLog(row), 0) / this.reference.length;
    this.baseline = Math.expm1(this.baselineLog);
  }

  value(field, i) {
    const v = field.values[i];
    return v === null || !field.levels ? v : field.levels[v];
  }

  home(i) {
    return Object.fromEntries(this.fields.map((f) => [f.name, this.value(f, i)]));
  }

  /** Homes closest to the stated fields; all of them when nothing is stated. */
  nearest(stated) {
    const all = Array.from({ length: this.count }, (_, i) => i);
    const names = Object.keys(stated).filter((n) => given(stated[n]));
    if (!names.length) return all;
    const distance = new Float64Array(this.count);
    for (const field of this.fields) {
      if (!names.includes(field.name)) continue;
      const own = this.distances(field, stated[field.name]);
      for (let i = 0; i < this.count; i++) distance[i] += own[i];
    }
    // The closest homes in order, and the first one of the list when two are at the same distance.
    const closest = [];
    for (let i = 0; i < this.count; i++) {
      if (closest.length === NEIGHBORS && distance[i] >= distance[closest[NEIGHBORS - 1]]) continue;
      let at = closest.length;
      while (at && distance[i] < distance[closest[at - 1]]) at--;
      closest.splice(at, 0, i);
      closest.length = Math.min(closest.length, NEIGHBORS);
    }
    return closest;
  }

  /** Distance of every home in one field. The last ones are kept, because a chart changes one field and repeats the others. */
  distances(field, stated) {
    const kept = distances.get(field);
    if (kept?.stated === stated) return kept.own;
    const own = new Float64Array(this.count), code = field.levels?.indexOf(String(stated)), target = Number(stated);
    for (let i = 0; i < this.count; i++) {
      const value = field.values[i];
      own[i] = field.levels ? Number(value !== code) : value === null ? 1 : Math.abs(value - target) / field.scale;
    }
    distances.set(field, { stated, own });
    return own;
  }

  /** A value for every field: the stated one, or the median or most frequent of the similar homes. */
  complete(stated, neighbors = this.nearest(stated)) {
    const row = {};
    for (const field of this.fields) {
      if (given(stated[field.name])) {
        row[field.name] = field.levels ? String(stated[field.name]) : Number(stated[field.name]);
        continue;
      }
      const known = neighbors.map((i) => field.values[i]).filter((v) => v !== null);
      if (2 * known.length < neighbors.length) { row[field.name] = null; continue; }
      if (field.levels) {
        const votes = field.levels.map(() => 0);
        for (const code of known) votes[code]++;
        row[field.name] = field.levels[votes.indexOf(Math.max(...votes))];
      } else {
        known.sort((a, b) => a - b);
        const middle = known.length >> 1;
        row[field.name] = known.length % 2 ? known[middle] : (known[middle - 1] + known[middle]) / 2;
      }
    }
    return row;
  }

  encode(row) {
    const local = (table) => table.neighborhoods[row.Neighborhood] ?? table.otherwise;
    const n = (name) => Number(row[name] ?? 0);
    const sold = Number(row.YrSold), age = (year) => Math.max(0, sold - year);
    const floors = n("1stFlrSF") + n("2ndFlrSF"), total = floors + n("TotalBsmtSF");
    const full = {
      ...row,
      LotFrontage: row.LotFrontage ?? local(this.lot_frontage),
      HouseAge: age(row.YearBuilt),
      RemodAge: age(row.YearRemodAdd),
      GarageAge: row.GarageYrBlt === null ? 0 : age(row.GarageYrBlt),
      TotalSF: total,
      TotalBathrooms: n("FullBath") + 0.5 * n("HalfBath") + n("BsmtFullBath") + 0.5 * n("BsmtHalfBath"),
      TotalPorchSF: n("OpenPorchSF") + n("EnclosedPorch") + n("3SsnPorch") + n("ScreenPorch"),
      AllFloorsSF: floors,
      QualArea: n("OverallQual") * n("GrLivArea"),
      QualTotalSF: n("OverallQual") * total,
      HasGarage: Number(row.GarageYrBlt !== null || n("GarageArea") > 0),
      IsRemodeled: Number(row.YearRemodAdd !== row.YearBuilt),
      IsNewHouse: Number(sold === row.YearBuilt),
      HasPool: Number(n("PoolArea") > 0),
      Has2ndFloor: Number(n("2ndFlrSF") > 0),
      HasBsmt: Number(n("TotalBsmtSF") > 0),
      HasFireplace: Number(n("Fireplaces") > 0),
      NeighborhoodPriceLog: local(this.neighborhood_price_log),
    };
    const encoded = new Float32Array(this.encoded.length);
    for (const step of this.encoding) {
      const value = full[step.column];
      if (step.order) encoded[step.at] = step.order.indexOf(value ?? "NA");
      else if (typeof step.at === "object") { const at = step.at[value ?? "missing"]; if (at !== undefined) encoded[at] = 1; }
      else encoded[step.at] = step.log ? Math.log1p(value ?? step.median) : value ?? step.median;
    }
    return encoded;
  }

  /** XGBoost adds the trees with 32-bit numbers, so the same rounding is applied here. */
  predictLog(encoded) {
    let sum = Math.fround(this.base_score);
    for (const { features, values, left, right } of this.trees) {
      let node = 0;
      while (features[node] !== -1) node = encoded[features[node]] < values[node] ? left[node] : right[node];
      sum = Math.fround(sum + values[node]);
    }
    return sum;
  }

  predict(stated) {
    return Math.expm1(this.predictLog(this.encode(this.complete(stated))));
  }

  /** Exact interventional SHAP values against the background, on the logarithm of the price. */
  shap(encoded) {
    const phi = new Float64Array(encoded.length);
    for (const { features, values, left, right } of this.trees) {
      if (features[0] === -1) continue;
      for (const other of this.reference) {
        const walk = (node, own, theirs) => {
          const feature = features[node];
          if (feature === -1) {
            const a = own.length, b = theirs.length, v = values[node];
            if (a) for (const f of own) phi[f] += v * FACTORIAL[a - 1] * FACTORIAL[b] / FACTORIAL[a + b];
            if (b) for (const f of theirs) phi[f] -= v * FACTORIAL[a] * FACTORIAL[b - 1] / FACTORIAL[a + b];
            return;
          }
          const mine = encoded[feature] < values[node] ? left[node] : right[node];
          const its = other[feature] < values[node] ? left[node] : right[node];
          if (mine === its || own.includes(feature)) walk(mine, own, theirs);
          else if (theirs.includes(feature)) walk(its, own, theirs);
          else { walk(mine, [...own, feature], theirs); walk(its, own, [...theirs, feature]); }
        };
        walk(0, [], []);
      }
    }
    return phi.map((v) => v / this.reference.length);
  }

  /** Price, completed row, similar homes and the SHAP value of every encoded feature. */
  explain(stated) {
    const neighbors = this.nearest(stated), row = this.complete(stated, neighbors), encoded = this.encode(row);
    const shap = this.shap(encoded);
    return {
      row, neighbors,
      price: Math.expm1(this.predictLog(encoded)),
      shap: this.encoded.map((feature, i) => ({ feature, value: shap[i] })).filter((c) => c.value),
    };
  }
}
