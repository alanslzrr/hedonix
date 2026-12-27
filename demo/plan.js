// Geometry of the home, in feet, from the fields of the model. x: right, y: up, z: towards the street.
const DEPTH_OF_BASEMENT = 8, SOIL = 11, YARD = 15, BACK = 7;
const WALL = 9, BAND = 0.9, FLOOR = WALL + BAND;

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** Measurements of the home. The numbers can be interpolated between two homes. */
export function measure(row) {
  const first = row["1stFlrSF"], width = Math.sqrt(first * 1.45), depth = first / width;
  const share = Math.min(1, row["2ndFlrSF"] / first);
  const porch = row.OpenPorchSF + row.EnclosedPorch + row.ScreenPorch + row["3SsnPorch"];
  return {
    size: {
      width, depth, upper: share > 0.8 ? width : share * width, basement: Math.min(width, row.TotalBsmtSF / depth),
      garage: row.GarageCars * 11 + (row.GarageCars > 0 ? 2 : 0), porch: Math.min(16, porch / 6),
    },
    cars: row.GarageCars, apart: row.GarageType === "Detchd", hip: row.RoofStyle === "Hip", fires: row.Fireplaces,
  };
}

/** Faces and lines of one part of the home. */
class Part {
  constructor() { Object.assign(this, { faces: [], shades: [], edges: [], details: [], dashes: [] }); }

  /** Flat convex face, counterclockwise from outside. shade darkens the colour of the part. */
  face(points, { shade = 1, edges = true } = {}) {
    for (let i = 2; i < points.length; i++) {
      this.faces.push(...points[0], ...points[i - 1], ...points[i]);
      this.shades.push(...Array(9).fill(shade));
    }
    if (edges) points.forEach((p, i) => this.edges.push(...p, ...points[(i + 1) % points.length]));
  }

  box([x0, x1], [y0, y1], [z0, z1], options) {
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], options);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], options);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], options);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], options);
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], options);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], options);
  }

  /** Lines parallel to the first side of a face, such as rows of shingles or boards. */
  rows([a, b, c, d], step, out = [0, 0, 0]) {
    const length = Math.hypot(...a.map((v, i) => (v + b[i] - c[i] - d[i]) / 2)), count = Math.floor(length / step);
    const move = (p) => p.map((v, i) => v + out[i]);
    for (let i = 1; i <= count; i++) {
      const k = (i * step) / length;
      if (k < 0.98) this.details.push(...move(mix(a, d, k)), ...move(mix(b, c, k)));
    }
  }

  dashed(points) {
    for (let i = 0; i < points.length; i += 2) {
      const [a, b] = [points[i], points[i + 1]], length = Math.hypot(...a.map((v, j) => v - b[j]));
      for (let at = 0; at < length; at += 1.6) this.dashes.push(...mix(a, b, at / length), ...mix(a, b, Math.min(1, (at + 0.9) / length)));
    }
  }

  outline([x0, x1], [y0, y1], [z0, z1]) {
    const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    this.dashed(corners.flatMap(([x, z], i) => {
      const [u, v] = corners[(i + 1) % 4];
      return [[x, y0, z], [x, y1, z], [x, y0, z], [u, y0, v], [x, y1, z], [u, y1, v]];
    }));
  }
}

/** Roof with its ridge along x over a block with walls up to y. `walls` receives the gables. `joined`: its left end meets a wall. */
function roof(part, walls, [x0, x1], y, [z0, z1], hip, joined) {
  const over = 1.5, thick = 0.7, slope = 0.56, half = (z1 - z0) / 2, middle = (z0 + z1) / 2;
  const left = joined ? x0 : x0 - over, right = x1 + over, front = z1 + over, back = z0 - over;
  const eave = y + thick - over * slope, ridge = y + thick + half * slope, low = eave - thick;
  const inset = hip ? Math.min(half + over, (right - left) / 2) : 0;
  const a = [left, eave, front], b = [right, eave, front], c = [right, eave, back], d = [left, eave, back];
  const e = [left + (joined ? 0 : inset), ridge, middle], f = [right - inset, ridge, middle];
  const down = ([x, , z]) => [x, low, z];
  part.face([a, b, f, e]); part.rows([a, b, f, e], 1.5, [0, 0.05, 0.03]);
  part.face([c, d, e, f]); part.rows([c, d, e, f], 1.5, [0, 0.05, -0.03]);
  if (hip) {
    if (!joined) { part.face([d, a, e]); part.rows([d, a, e, e], 1.5, [-0.03, 0.05, 0]); }
    part.face([b, c, f]); part.rows([b, c, f, f], 1.5, [0.03, 0.05, 0]);
    for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) part.face([down(p), down(q), q, p]);
    part.face([down(d), down(c), down(b), down(a)], { edges: false });
    return ridge;
  }
  const under = (p) => [p[0], p[1] - thick, p[2]];
  for (const [p, q] of [[a, b], [c, d]]) part.face([under(p), under(q), q, p]);
  part.face([under(d), under(e), e, d]); part.face([under(e), under(a), a, e]);
  part.face([under(b), under(f), f, b]); part.face([under(f), under(c), c, f]);
  part.face([under(b), under(a), under(e), under(f)], { edges: false });
  part.face([under(d), under(c), under(f), under(e)], { edges: false });
  const top = y + half * slope;
  walls.face([[x0, y, z0], [x0, y, z1], [x0, top, middle]], { edges: false });
  walls.face([[x1, y, z1], [x1, y, z0], [x1, top, middle]], { edges: false });
  walls.rows([[x0, y, z0], [x0, y, z1], [x0, top, middle], [x0, top, middle]], 1.1, [-0.04, 0, 0]);
  return ridge;
}

/** Opening on a wall. `at` places it: (u, y, out) to a point, with u along the wall and out from it. */
function opening(part, at, u, y, width, height, door) {
  const quad = (u0, u1, y0, y1, out, shade) => part.face([at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out)], { shade });
  const slab = (u0, u1, y0, y1, out) => {
    quad(u0, u1, y0, y1, out, 1);
    for (const [p, q] of [[[u0, y0], [u1, y0]], [[u1, y0], [u1, y1]], [[u1, y1], [u0, y1]], [[u0, y1], [u0, y0]]]) {
      part.face([at(...p, 0), at(...q, 0), at(...q, out), at(...p, out)], { edges: false, shade: 0.9 });
    }
  };
  const left = u - width / 2, right = u + width / 2, frame = 0.45;
  slab(left - frame, left, y, y + height, 0.4); slab(right, right + frame, y, y + height, 0.4);
  slab(left - frame, right + frame, y + height, y + height + frame, 0.5);
  if (!door) slab(left - frame - 0.2, right + frame + 0.2, y - 0.4, y, 0.7);
  quad(left, right, y, y + height, 0.08, door ? 0.8 : 0.58);
  const line = (...points) => part.edges.push(...points.flatMap(([a, b]) => at(a, b, 0.12)));
  if (door) for (const [p, q] of [[0.12, 0.45], [0.55, 0.9]]) {
    const [a, b, c, d] = [left + 0.5, right - 0.5, y + height * p, y + height * q];
    line([a, c], [b, c], [b, c], [b, d], [b, d], [a, d], [a, d], [a, c]);
  } else line([u, y], [u, y + height], [left, y + height / 2], [right, y + height / 2]);
}

/** Parts of the home and the point that each label marks. Points on the left wall have another one for the view from the front. */
export function build({ size, cars, apart, hip, fires }) {
  const { width, depth } = size;
  const names = ["location", "basement", "size", "both", "quality", "age", "garage", "extras"];
  const parts = Object.fromEntries(names.map((name) => [name, new Part()])), anchors = {}, front = {};
  const { location, basement, both, quality, age, garage, extras } = parts;
  const z = [-depth, 0];

  // Blocks: a part with two floors at the left, and the rest with one.
  const upper = size.upper > 7 ? (width - size.upper < 7 ? width : size.upper) : 0;
  const blocks = upper ? [{ x: [0, upper], floors: 2 }] : [];
  if (upper < width) blocks.push({ x: [upper, width], floors: 1 });
  const main = blocks[0], span = main.x[1] - main.x[0];
  const columns = Math.max(2, Math.round(span / 11)), column = (i) => main.x[0] + (span * (i + 0.5)) / columns;
  const entry = column(columns - 1), door = BAND;

  const street = (u, y, out) => [u, y, out], rear = (u, y, out) => [-u, y, -depth - out];
  const side = (u, y, out) => [-out, y, u];
  for (const { x, floors } of blocks) {
    const [x0, x1] = x, top = floors * FLOOR + BAND;
    both.box(x, [0, top], z);
    both.rows([[x0, BAND, 0], [x1, BAND, 0], [x1, top, 0], [x0, top, 0]], 1.1, [0, 0, 0.04]);
    if (x0 === 0) both.rows([[0, BAND, -depth], [0, BAND, 0], [0, top, 0], [0, top, -depth]], 1.1, [-0.04, 0, 0]);
    both.rows([[x1, BAND, 0], [x1, BAND, -depth], [x1, top, -depth], [x1, top, 0]], 1.1, [0.04, 0, 0]);
    // Each floor rests on a band that shows its area.
    for (let level = 0; level < floors; level++) parts.size.box([x0 - 0.4, x1 + 0.4], [level * FLOOR, level * FLOOR + BAND], [z[0] - 0.4, z[1] + 0.4]);
    const count = Math.max(1, Math.round((x1 - x0) / 11));
    for (let level = 0; level < floors; level++) {
      const y = level * FLOOR + BAND + 2.7;
      for (let i = 0; i < Math.max(count, x === main.x ? columns : 1); i++) {
        const u = x0 + ((x1 - x0) * (i + 0.5)) / Math.max(count, x === main.x ? columns : 1);
        if (level === 0 && u === entry) opening(quality, street, u, door, 3.4, 7, true); else opening(quality, street, u, y, 3.6, 4.8);
        opening(quality, rear, -u, y, 3.6, 4.8);
      }
      if (x0 === 0) for (const k of [0.27, 0.73]) opening(quality, side, -depth * k, y, 3.2, 4.8);
    }
    const ridge = roof(age, both, x, top, z, hip, x0 > 0);
    if (x === main.x) {
      const middle = (x0 + x1) / 2;
      anchors.age = [middle + span * 0.12, top + 0.8 + depth * 0.25 * 0.56, -depth * 0.25];
      anchors.size = floors === 2 ? [-0.4, FLOOR + BAND / 2, -depth * 0.5] : [-0.4, BAND / 2, -depth * 0.5];
      anchors.both = [-0.05, top - (floors === 2 ? 3.6 : 1.4), -depth * 0.5];
      const between = column(0) + span / columns / 2;
      front.size = [between, anchors.size[1], 0.4];
      front.both = [between, anchors.both[1], 0.05];
      anchors.quality = [floors === 2 ? entry : column(Math.max(0, columns - 2)), (floors - 1) * FLOOR + BAND + 5.2, 0.2];
      // The chimney crosses the roof behind the ridge.
      const cx = x0 + Math.max(4.5, span * 0.2), chimney = [[cx - 1.6, cx + 1.6], [top, ridge + 3.4], [-depth / 2 - 3.6, -depth / 2 - 1]];
      if (fires > 0) {
        extras.box(...chimney);
        extras.box([cx - 2, cx + 2], [ridge + 3.4, ridge + 4], [-depth / 2 - 4, -depth / 2 - 0.6]);
      } else extras.outline(chimney[0], [ridge - 1.4, ridge + 3.4], chimney[2]);
      anchors.extras = [cx, ridge + 3.4, -depth / 2 - 1];
    }
  }

  // Porch over the door.
  const wide = size.porch, deep = 5.5, porch = [entry - wide / 2, entry + wide / 2];
  const step = Math.max(wide, 5) / 2;
  if (wide > 4) {
    extras.box(porch, [0, BAND], [0.4, deep]);
    for (const x of [porch[0] + 0.5, porch[1] - 0.5]) extras.box([x - 0.35, x + 0.35], [BAND, 9.2], [deep - 1, deep - 0.3]);
    extras.box([porch[0] - 0.6, porch[1] + 0.6], [9.2, 10], [0, deep + 0.7]);
  }

  // Garage beside the home, or apart from it.
  const start = width + (apart ? 7 : 0), long = cars > 0 ? size.garage : 22, inside = [start, start + long], set = [-24 - 1.5, -1.5];
  if (size.garage > 6) {
    const top = 9.4;
    garage.box(inside, [0, top], set);
    garage.rows([[inside[0], 0.4, set[1]], [inside[1], 0.4, set[1]], [inside[1], top, set[1]], [inside[0], top, set[1]]], 1.1, [0, 0, 0.04]);
    garage.rows([[inside[1], 0.4, set[1]], [inside[1], 0.4, set[0]], [inside[1], top, set[0]], [inside[1], top, set[1]]], 1.1, [0.04, 0, 0]);
    roof(garage, garage, inside, top, set, hip, false);
    const doors = Math.max(1, Math.round(size.garage / 11)), bay = (long - 1.4) / doors;
    for (let i = 0; i < doors; i++) {
      const x0 = inside[0] + 0.7 + bay * i + 0.7, x1 = x0 + bay - 1.4, at = set[1] + 0.15;
      garage.face([[x0, 0.2, at], [x1, 0.2, at], [x1, 7.6, at], [x0, 7.6, at]], { shade: 0.72 });
      for (let k = 1; k < 4; k++) garage.edges.push(x0, 0.2 + 1.85 * k, at + 0.05, x1, 0.2 + 1.85 * k, at + 0.05);
    }
    anchors.garage = [inside[0] + long * 0.6, top + 0.8 + 6 * 0.56, set[1] - 6];
  } else {
    garage.outline(inside, [0.05, 9.4], [set[0] + 3, set[1]]);
    anchors.garage = [inside[1] - 1, 9.4, set[1]];
  }

  // Ground. Its front left corner is cut to show the basement.
  const cut = Math.max(span * 0.22, Math.min(entry - step - 1.5, width - 8)), end = inside[1] + 5, far = Math.min(z[0], set[0]) - BACK;
  const soil = { shade: 0.86 };
  location.face([[cut, 0, YARD], [end, 0, YARD], [end, 0, far], [cut, 0, far]], { edges: false });
  location.face([[0, 0, 0], [cut, 0, 0], [cut, 0, far], [0, 0, far]], { edges: false });
  location.face([[cut, -SOIL, YARD], [end, -SOIL, YARD], [end, 0, YARD], [cut, 0, YARD]], soil);
  location.face([[end, -SOIL, YARD], [end, -SOIL, far], [end, 0, far], [end, 0, YARD]], soil);
  location.face([[end, -SOIL, far], [0, -SOIL, far], [0, 0, far], [end, 0, far]], soil);
  location.face([[0, -SOIL, far], [0, -SOIL, 0], [0, 0, 0], [0, 0, far]], soil);
  location.face([[0, -SOIL, 0], [cut, -SOIL, 0], [cut, 0, 0], [0, 0, 0]], soil);
  location.face([[cut, -SOIL, 0], [cut, -SOIL, YARD], [cut, 0, YARD], [cut, 0, 0]], soil);
  // Path and driveway.
  const strip = (x0, x1, near) => { for (const x of [x0, x1]) location.edges.push(x, 0.06, near, x, 0.06, YARD); };
  strip(entry - 2, entry + 2, wide > 4 ? deep : 0.4);
  if (size.garage > 6) strip(inside[0] + 1, inside[1] - 1, set[1]);
  anchors.location = [end - 3, 0, YARD - 4];

  const room = size.basement;
  if (room > 3) {
    const shown = Math.min(room, cut);
    const x = [-0.3, room <= cut ? room : cut - 0.02], y = [-DEPTH_OF_BASEMENT, 0];
    basement.face([[x[0], y[0], 0.3], [x[1], y[0], 0.3], [x[1], y[1], 0.3], [x[0], y[1], 0.3]]);
    basement.face([[x[0], y[0], z[0]], [x[0], y[0], 0.3], [x[0], y[1], 0.3], [x[0], y[1], z[0]]]);
    if (room <= cut) basement.face([[x[1], y[0], 0.3], [x[1], y[0], 0], [x[1], y[1], 0], [x[1], y[1], 0.3]]);
    basement.rows([[x[0], y[0], 0.3], [x[1], y[0], 0.3], [x[1], y[1], 0.3], [x[0], y[1], 0.3]], 2, [0, 0, 0.04]);
    basement.rows([[x[0], y[0], z[0]], [x[0], y[0], 0.3], [x[0], y[1], 0.3], [x[0], y[1], z[0]]], 2, [-0.04, 0, 0]);
    anchors.basement = [-0.3, -DEPTH_OF_BASEMENT / 2, -depth * 0.45];
    front.basement = [shown / 2, -DEPTH_OF_BASEMENT / 2, 0.3];
  } else {
    basement.outline([-0.1, cut - 0.1], [-DEPTH_OF_BASEMENT, -0.1], [z[0], 0.1]);
    anchors.basement = [-0.1, -DEPTH_OF_BASEMENT / 2, -depth * 0.45];
    front.basement = [cut / 2, -DEPTH_OF_BASEMENT / 2, 0.1];
  }

  return { parts, anchors, front, limits: { x: [0, end], z: [far, YARD] } };
}
