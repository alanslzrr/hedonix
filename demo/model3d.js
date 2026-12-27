// Model of the home in three dimensions. Each part takes the colour of its effect on the price.
import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial,
  PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from "./vendor/three.js";
import { signed, tint } from "./house.js";
import { t } from "./language.js";
import { build, measure } from "./plan.js";

const NS = "http://www.w3.org/2000/svg";
const AZIMUTH = -0.66, REACH = 0.75, ELEVATION = 0.4;
const LABELS = {
  extras: ["left", "Extras"], both: ["left", "Size × quality"], size: ["left", "Size"], basement: ["left", "Basement", "No basement"],
  age: ["right", "Age"], quality: ["right", "Quality"], garage: ["right", "Garage", "No garage"], location: ["right", "Location"],
};
const LARGEST = 104;

const pixel = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
/** Colour of a CSS value, with the variables of the page. */
function resolve(css) {
  const probe = document.createElement("i");
  probe.style.color = css;
  document.body.append(probe);
  pixel.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  pixel.fillRect(0, 0, 1, 1);
  const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
  return new Color().setRGB(r / 255, g / 255, b / 255, "srgb");
}

/** Direction of the camera from the home. */
const towards = (azimuth) => new Vector3(Math.sin(azimuth) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(azimuth) * Math.cos(ELEVATION));

const blend = (from, to, k) => ({ ...to, size: Object.fromEntries(Object.entries(to.size).map(([name, v]) => [name, from.size[name] + (v - from.size[name]) * k])) });

export class Model3D {
  #angle = AZIMUTH; #marked; #frame = 0; #pending = false;

  constructor(host) {
    this.host = host;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(18, 1, 10, 2000);
    this.sun = new DirectionalLight(0xffffff, 2.15);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.12; this.sun.shadow.radius = 3;
    this.home = new Group();
    this.scene.add(new AmbientLight(0xffffff, 1.1), this.sun, this.sun.target, this.home);
    this.overlay = document.createElementNS(NS, "svg");
    this.overlay.setAttribute("aria-hidden", "true");
    host.classList.add("model");
    host.replaceChildren(this.renderer.domElement, this.overlay);
    host.tabIndex = 0;
    host.setAttribute("role", "img");
    this.#listen();
  }

  #listen() {
    const { host } = this;
    let from;
    host.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      from = { x: event.clientX, angle: this.#angle };
      host.setPointerCapture(event.pointerId);
    });
    host.addEventListener("pointermove", (event) => {
      if (from) return this.#turn(from.angle - (event.clientX - from.x) * 0.006);
      const name = event.target.closest?.("[data-part]")?.dataset.part ?? this.#under(event);
      host.dispatchEvent(new CustomEvent("part", { detail: name, bubbles: true }));
    });
    for (const type of ["pointerup", "pointercancel"]) host.addEventListener(type, () => { from = undefined; });
    host.addEventListener("pointerleave", () => host.dispatchEvent(new CustomEvent("part", { bubbles: true })));
    host.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -0.12, ArrowRight: 0.12 }[event.key];
      if (step) { event.preventDefault(); this.#turn(this.#angle + step); }
    });
    addEventListener("theme", () => { this.#paint(); this.#render(); });
    new ResizeObserver(() => this.#render()).observe(host);
  }

  #turn(angle) {
    this.#angle = Math.max(AZIMUTH - REACH, Math.min(AZIMUTH + REACH, angle));
    this.#render();
  }

  #under(event) {
    const box = this.host.getBoundingClientRect(), ray = new Raycaster();
    ray.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera);
    return ray.intersectObjects(this.home.children.filter((object) => object.isMesh))[0]?.object.name;
  }

  draw(row, effects) {
    const target = measure(row), from = this.shape;
    this.row = row; this.effects = effects;
    this.host.setAttribute("aria-label", t("Drawing of the home, to scale. The effect of each part is also listed below. The arrow keys turn it."));
    cancelAnimationFrame(this.#frame);
    if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches || JSON.stringify(from) === JSON.stringify(target)) return this.#shape(target);
    const start = performance.now();
    const move = (now) => {
      const k = Math.min(1, Math.max(0, now - start) / 260), eased = 1 - (1 - k) ** 3;
      this.#shape(k < 1 ? blend(from, target, eased) : target);
      if (k < 1) this.#frame = requestAnimationFrame(move);
    };
    this.#frame = requestAnimationFrame(move);
  }

  #shape(shape) {
    this.shape = shape;
    for (const { geometry, material } of this.home.children) { geometry.dispose(); material.dispose(); }
    this.home.clear();
    const { parts, anchors, front, limits } = build(shape);
    Object.assign(this, { anchors, front, limits });
    this.hull = ["location", "age", "garage", "extras"].flatMap((name) => { const { faces, dashes } = parts[name]; return [...faces, ...dashes]; });
    const geometry = (points) => new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
    for (const [name, part] of Object.entries(parts)) {
      const add = (object, kind) => { object.name = name; object.kind = kind; this.home.add(object); };
      if (part.faces.length) {
        const faces = geometry(part.faces);
        faces.setAttribute("color", new BufferAttribute(new Float32Array(part.shades), 3));
        faces.computeVertexNormals();
        const mesh = new Mesh(faces, new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
        mesh.castShadow = mesh.receiveShadow = true;
        add(mesh, "faces");
      }
      for (const kind of ["edges", "details", "dashes"]) {
        if (part[kind].length) add(new LineSegments(geometry(part[kind]), new LineBasicMaterial({ transparent: true })), kind);
      }
    }
    this.#light(); this.#paint(); this.#render();
  }

  #light() {
    const { x, z } = this.limits, middle = new Vector3((x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2), reach = Math.max(x[1] - x[0], z[1] - z[0]) * 0.8;
    this.sun.target.position.copy(middle);
    this.sun.position.copy(middle).add(new Vector3(-0.42, 1.05, 0.8).normalize().multiplyScalar(200));
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 50, far: 360 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  #paint() {
    const ink = resolve("var(--ink)"), surface = resolve("var(--surface)"), marked = this.#marked;
    for (const object of this.home.children) {
      const quiet = marked && object.name !== marked;
      if (object.kind === "faces") object.material.color.copy(resolve(tint(this.effects[object.name], "--solid"))).lerp(surface, quiet ? 0.6 : 0);
      else {
        object.material.color.copy(ink);
        object.material.opacity = { edges: 0.62, details: 0.13, dashes: 0.8 }[object.kind] * (quiet ? 0.3 : 1);
      }
    }
  }

  mark(name) {
    if (name === this.#marked) return;
    this.#marked = name;
    if (this.shape) { this.#paint(); this.#render(); }
  }

  #render() {
    if (this.#pending || !this.shape) return;
    this.#pending = true;
    requestAnimationFrame(() => { this.#pending = false; this.#view(); });
  }

  /** Centre of the home as seen from the front corner, and distance that fits it between the labels. */
  #frameHome(room) {
    const { hull, camera } = this, back = towards(AZIMUTH), right = new Vector3(Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH));
    const up = new Vector3().crossVectors(back, right), point = new Vector3(), low = [Infinity, Infinity, Infinity], high = low.map((v) => -v);
    for (let i = 0; i < hull.length; i += 3) {
      point.fromArray(hull, i);
      [right, up, back].forEach((axis, k) => { const v = point.dot(axis); low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
    }
    const center = [right, up, back].reduce((sum, axis, k) => sum.addScaledVector(axis, (low[k] + high[k]) / 2), new Vector3());
    const tan = Math.tan((camera.fov * Math.PI) / 360), fit = Math.max((high[0] - low[0]) / camera.aspect / room.x, (high[1] - low[1]) / room.y) / 2 / tan;
    // Small homes look small, without leaving the drawing empty.
    const largest = LARGEST / camera.aspect / room.x / 2 / tan;
    return { center, distance: Math.max(fit, fit ** 0.65 * largest ** 0.35) + (high[2] - low[2]) * 0.2 };
  }

  #view() {
    const { host, camera } = this, width = host.clientWidth, narrow = width < 560;
    const height = narrow ? Math.round(width * 0.66) + 108 : Math.min(410, Math.round(width * 0.52));
    if (!width) return;
    host.style.height = `${height}px`;
    this.renderer.setPixelRatio(Math.min(2.5, Math.max(1.5, devicePixelRatio)));
    this.renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const { center, distance } = this.#frameHome(narrow ? { x: 1, y: 1 - 108 / height } : { x: 1 - 290 / width, y: 0.98 });
    camera.position.copy(center).addScaledVector(towards(this.#angle), distance);
    camera.lookAt(center);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    this.renderer.render(this.scene, camera);
    this.#label(width, height, narrow);
  }

  #label(width, height, narrow) {
    const add = (parent, name, attributes, text) => {
      const element = document.createElementNS(NS, name);
      for (const key in attributes) element.setAttribute(key, attributes[key]);
      if (text !== undefined) element.textContent = text;
      parent.append(element);
      return element;
    };
    this.overlay.replaceChildren();
    this.overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const fromFront = this.#angle > -0.36;
    const items = Object.entries(LABELS).map(([name, [side, title, none]]) => {
      const p = new Vector3(...(fromFront || (narrow && ["basement", "both"].includes(name)) ? this.front[name] ?? this.anchors[name] : this.anchors[name])).project(this.camera);
      const absent = name === "garage" ? this.row.GarageCars === 0 : name === "basement" ? this.row.TotalBsmtSF === 0 : false;
      return { name, side, title: t(absent ? none : title), x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
    });
    const place = (item, x, y, anchor, path) => {
      const group = add(this.overlay, "g", { "data-part": item.name, class: item.name === this.#marked ? "on" : "" });
      add(group, "path", { d: path }); add(group, "circle", { cx: item.x, cy: item.y, r: 2.5 });
      const text = add(group, "text", { x, y, "text-anchor": anchor });
      add(text, "tspan", {}, `${item.title} `); add(text, "tspan", { class: "value" }, signed(this.effects[item.name]));
      return { group, length: text.getComputedTextLength() };
    };
    if (narrow) {
      // Two labels in each corner. The leader of the one farther from the home passes beside the other.
      for (const [near, far, above, left] of [["extras", "age", true, true], ["garage", "quality", true, false], ["size", "basement", false, true], ["location", "both", false, false]]) {
        const [first, second] = [near, far].map((name) => {
          const item = items.find((other) => other.name === name);
          return { item, ...place(item, left ? 0 : width, 0, left ? "start" : "end", "") };
        });
        const inside = (v) => (left ? v : width - v), beside = Math.max(first.length, second.length + 6) + 8;
        const [y1, y2] = above ? [36, 14] : [height - 28, height - 6];
        first.group.lastChild.setAttribute("y", y1); second.group.lastChild.setAttribute("y", y2);
        first.group.firstChild.setAttribute("d", `M${inside(first.length / 2)},${above ? y1 + 6 : y1 - 15}L${first.item.x},${first.item.y}`);
        second.group.firstChild.setAttribute("d", `M${inside(second.length + 6)},${y2 - 4}H${inside(beside)}L${second.item.x},${second.item.y}`);
      }
      return;
    }
    for (const side of ["left", "right"]) {
      const column = items.filter((item) => item.side === side).sort((a, b) => a.y - b.y), gap = 30;
      column.forEach((item, i) => { item.at = Math.max(16, item.y, i ? column[i - 1].at + gap : 0); });
      let limit = height - 14;
      for (const item of column.toReversed()) { item.at = Math.min(item.at, limit); limit = item.at - gap; }
      for (const item of column) {
        const left = side === "left", { group, length } = place(item, left ? 0 : width, item.at + 4, left ? "start" : "end", "");
        const at = left ? length + 8 : width - length - 8, turn = left ? Math.max(at + 6, 150) : Math.min(at - 6, width - 132);
        group.firstChild.setAttribute("d", `M${at},${item.at}H${turn}L${item.x},${item.y}`);
      }
    }
  }
}
