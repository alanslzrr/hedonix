// Model of the home in three dimensions. Each part takes the colour of its effect on the price.
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial, Vector3 } from "./vendor/three.js";
import { signed, tint } from "./house.js";
import { t } from "./language.js";
import { build, measure } from "./plan.js";
import { colour, Stage } from "./stage3d.js";
import { ease } from "./tiles.js";

const LABELS = {
  extras: ["left", "Extras"], both: ["left", "Size × quality"], size: ["left", "Size"], basement: ["left", "Basement", "No basement"],
  age: ["right", "Age"], quality: ["right", "Quality"], garage: ["right", "Garage", "No garage"], location: ["right", "Location"],
};
const CORNERS = [["extras", "age", true, true], ["garage", "quality", true, false], ["size", "basement", false, true], ["location", "both", false, false]];
const LINES = { edges: 0.62, details: 0.13, dashes: 0.8 };
const LARGEST = 104, NARROW = 560;

const blend = (from, to, k) => ({ ...to, size: Object.fromEntries(Object.entries(to.size).map(([name, v]) => [name, from.size[name] + (v - from.size[name]) * k])) });

export class Model3D extends Stage {
  #objects = {}; #stop = () => {};

  draw(row, effects) {
    const target = measure(row), from = this.shape, same = JSON.stringify(from) === JSON.stringify(target);
    this.row = row; this.effects = effects;
    this.host.setAttribute("aria-label", t("Drawing of the home, to scale. The effect of each part is also listed below. The arrow keys turn it."));
    this.#stop();
    if (!from || same) this.#shape(target);
    else this.#stop = ease((k) => this.#shape(k < 1 ? blend(from, target, k) : target));
    this.paint(); this.render();
  }

  /** The objects and their materials stay, and only their points change. */
  #shape(shape) {
    if (shape === this.shape) return;
    this.shape = shape;
    const { parts, anchors, front, limits } = build(shape);
    Object.assign(this, { anchors, front });
    this.hull = ["location", "age", "garage", "extras"].flatMap((name) => [...parts[name].faces, ...parts[name].dashes]);
    for (const [name, part] of Object.entries(parts)) {
      for (const kind of ["faces", ...Object.keys(LINES)]) {
        const object = this.#objects[`${name} ${kind}`] ??= this.#object(name, kind), geometry = new BufferGeometry();
        object.geometry.dispose();
        object.visible = part[kind].length > 0;
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(part[kind]), 3));
        if (kind === "faces") {
          geometry.setAttribute("color", new BufferAttribute(new Float32Array(part.shades), 3));
          geometry.computeVertexNormals();
        }
        object.geometry = geometry;
      }
    }
    const { x, z } = limits;
    this.light(new Vector3((x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2), Math.max(x[1] - x[0], z[1] - z[0]) * 0.8);
    this.refresh();
  }

  #object(name, kind) {
    const object = kind === "faces"
      ? new Mesh(undefined, new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))
      : new LineSegments(undefined, new LineBasicMaterial({ transparent: true }));
    object.name = name; object.kind = kind;
    object.castShadow = object.receiveShadow = kind === "faces";
    this.model.add(object);
    return object;
  }

  paint() {
    if (!this.effects) return;
    for (const { name, kind, material } of Object.values(this.#objects)) {
      const quiet = this.marked && name !== this.marked;
      if (kind === "faces") material.color.copy(colour(tint(this.effects[name], "--solid"))).lerp(colour("var(--surface)"), quiet ? 0.6 : 0);
      else {
        material.color.copy(colour("var(--ink)"));
        material.opacity = LINES[kind] * (quiet ? 0.3 : 1);
      }
    }
  }

  height(width) { return width < NARROW ? width * 0.66 + 108 : Math.min(410, width * 0.52); }

  /** The home is centred as seen from the front corner, at the distance that fits it between the labels. */
  aim(width, height) {
    if (!this.hull) return;
    const { hull, camera, azimuth } = this, room = width < NARROW ? { x: 1, y: 1 - 108 / height } : { x: 1 - 290 / width, y: 0.98 };
    const back = this.back(azimuth), right = new Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth)), up = new Vector3().crossVectors(back, right);
    const axes = [right, up, back].map((axis) => axis.toArray()), low = [Infinity, Infinity, Infinity], high = low.map((v) => -v);
    for (let i = 0; i < hull.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = hull[i] * axes[k][0] + hull[i + 1] * axes[k][1] + hull[i + 2] * axes[k][2];
        if (v < low[k]) low[k] = v;
        if (v > high[k]) high[k] = v;
      }
    }
    const center = [right, up, back].reduce((sum, axis, k) => sum.addScaledVector(axis, (low[k] + high[k]) / 2), new Vector3());
    const tan = Math.tan((camera.fov * Math.PI) / 360), fit = Math.max((high[0] - low[0]) / camera.aspect / room.x, (high[1] - low[1]) / room.y) / 2 / tan;
    // Small homes look small, without leaving the drawing empty.
    const largest = LARGEST / camera.aspect / room.x / 2 / tan;
    camera.position.copy(center).addScaledVector(this.back(), Math.max(fit, fit ** 0.65 * largest ** 0.35) + (high[2] - low[2]) * 0.2);
    camera.lookAt(center);
  }

  label(width, height) {
    if (!this.shape) return;
    this.overlay.replaceChildren();
    const narrow = width < NARROW, facing = this.angle > -0.36;
    const items = Object.entries(LABELS).map(([name, [side, title, none]]) => {
      const front = facing || (narrow && ["basement", "both"].includes(name)), point = (front && this.front[name]) || this.anchors[name];
      const absent = (name === "garage" && this.row.GarageCars === 0) || (name === "basement" && this.row.TotalBsmtSF === 0);
      return { name, side, title: t(absent ? none : title), value: signed(this.effects[name]), ...this.project(point) };
    });
    if (narrow) this.corners(items, CORNERS, width, height); else this.columns(items, width, height);
  }
}
