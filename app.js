import * as THREE from "./vendor/three.module.min.js";

const state = {
  slides: [],
  index: 0,
  rotation: { x: -0.45, y: 0.6 },
  zoom: 1,
  playing: true,
  dragging: false,
  lastPointer: null,
  molecule3d: null,
  renderer: null,
  scene: null,
  camera: null,
  moleculeGroup: null,
  raf: 0,
};

const els = {
  title: document.querySelector("#slide-title"),
  index: document.querySelector("#slide-index"),
  total: document.querySelector("#slide-total"),
  rail: document.querySelector("#slide-rail"),
  twoD: document.querySelector("#structure-2d"),
  canvas: document.querySelector("#structure-3d"),
  prev: document.querySelector("#prev-slide"),
  next: document.querySelector("#next-slide"),
  dots: document.querySelector("#progress-dots"),
  smiles: document.querySelector("#slide-smiles"),
  pubchemLink: document.querySelector("#pubchem-link"),
  pubchemCid: document.querySelector("#pubchem-cid"),
  pubchemMissing: document.querySelector("#pubchem-missing"),
  ketLink: document.querySelector("#ket-link"),
  molLink: document.querySelector("#mol-link"),
  playToggle: document.querySelector("#play-toggle"),
  resetView: document.querySelector("#reset-view"),
};

const atomColors = {
  H: 0xe9e4da,
  C: 0x293234,
  N: 0x3156a3,
  O: 0xc23b35,
  F: 0x527238,
  Cl: 0x527238,
  Br: 0x7d4b24,
  I: 0x72518d,
  S: 0xc59b22,
  P: 0xb56a2d,
};

init().catch((error) => {
  console.error(error);
  els.title.textContent = "Could not load slideshow";
  els.twoD.innerHTML = `<p class="load-error">${escapeHtml(error.message)}</p>`;
});

async function init() {
  initThree();
  const response = await fetch("data/intermediates.json");
  if (!response.ok) throw new Error("Missing data/intermediates.json. Run scripts/build-assets.mjs.");
  state.slides = await response.json();
  if (!state.slides.length) throw new Error("No intermediates found.");

  buildNavigation();
  bindEvents();
  await showSlide(slideIndexFromHash(), { updateHash: false });
  startAnimation();
}

function initThree() {
  state.renderer = new THREE.WebGLRenderer({
    canvas: els.canvas,
    antialias: true,
    alpha: true,
  });
  state.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  state.renderer.setClearColor(0x000000, 0);

  state.scene = new THREE.Scene();
  state.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1000);
  state.camera.position.set(0, 0, 28);

  const ambient = new THREE.HemisphereLight(0xffffff, 0xd8d0c3, 2.6);
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(4, 6, 8);
  const rim = new THREE.DirectionalLight(0x8dc6c7, 1.2);
  rim.position.set(-5, -2, -7);

  state.moleculeGroup = new THREE.Group();
  state.scene.add(ambient, key, rim, state.moleculeGroup);
}

function buildNavigation() {
  els.total.textContent = String(state.slides.length);
  els.rail.innerHTML = "";
  els.dots.innerHTML = "";

  state.slides.forEach((slide, index) => {
    const item = document.createElement("button");
    item.className = "rail-item";
    item.type = "button";
    item.textContent = slide.id;
    item.setAttribute("aria-label", `Show ${slide.title}`);
    item.addEventListener("click", () => showSlide(index));
    els.rail.append(item);

    const dot = document.createElement("span");
    dot.className = "progress-dot";
    els.dots.append(dot);
  });
}

function bindEvents() {
  els.prev.addEventListener("click", () => showSlide(state.index - 1));
  els.next.addEventListener("click", () => showSlide(state.index + 1));

  els.playToggle.addEventListener("click", () => {
    state.playing = !state.playing;
    els.playToggle.innerHTML = state.playing
      ? '<span aria-hidden="true">II</span>'
      : '<span aria-hidden="true">&#9654;</span>';
    els.playToggle.setAttribute("aria-label", state.playing ? "Pause rotation" : "Resume rotation");
    els.playToggle.setAttribute("title", state.playing ? "Pause rotation" : "Resume rotation");
  });

  els.resetView.addEventListener("click", () => {
    state.rotation = { x: -0.45, y: 0.6 };
    state.zoom = 1;
    draw3d();
  });

  els.canvas.addEventListener("pointerdown", (event) => {
    state.dragging = true;
    state.playing = false;
    state.lastPointer = { x: event.clientX, y: event.clientY };
    els.canvas.setPointerCapture(event.pointerId);
    els.playToggle.innerHTML = '<span aria-hidden="true">&#9654;</span>';
    els.playToggle.setAttribute("aria-label", "Resume rotation");
    els.playToggle.setAttribute("title", "Resume rotation");
  });

  els.canvas.addEventListener("pointermove", (event) => {
    if (!state.dragging || !state.lastPointer) return;
    const dx = event.clientX - state.lastPointer.x;
    const dy = event.clientY - state.lastPointer.y;
    state.rotation.y += dx * 0.012;
    state.rotation.x += dy * 0.012;
    state.lastPointer = { x: event.clientX, y: event.clientY };
    draw3d();
  });

  els.canvas.addEventListener("pointerup", (event) => {
    state.dragging = false;
    state.lastPointer = null;
    els.canvas.releasePointerCapture(event.pointerId);
  });

  els.canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      state.zoom = clamp(state.zoom + (event.deltaY < 0 ? 0.08 : -0.08), 0.55, 2.2);
      draw3d();
    },
    { passive: false },
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "PageDown") showSlide(state.index + 1);
    if (event.key === "ArrowLeft" || event.key === "PageUp") showSlide(state.index - 1);
    if (event.key === " ") {
      event.preventDefault();
      els.playToggle.click();
    }
  });

  window.addEventListener("resize", draw3d);
  window.addEventListener("hashchange", () => {
    const index = slideIndexFromHash();
    if (index !== state.index) showSlide(index, { updateHash: false });
  });
}

async function showSlide(index, options = {}) {
  const { updateHash = true } = options;
  state.index = (index + state.slides.length) % state.slides.length;
  const slide = state.slides[state.index];
  els.title.textContent = slide.title;
  els.index.textContent = String(state.index + 1);
  els.ketLink.href = slide.ket;
  els.molLink.href = slide.model3d;
  els.smiles.textContent = slide.smiles || "Unavailable";
  if (slide.pubchemUrl && slide.pubchemCid) {
    els.pubchemLink.href = slide.pubchemUrl;
    els.pubchemCid.textContent = slide.pubchemCid;
    els.pubchemLink.hidden = false;
    els.pubchemMissing.hidden = true;
  } else {
    els.pubchemLink.hidden = true;
    els.pubchemMissing.hidden = false;
  }
  if (updateHash && window.location.hash !== `#${slide.id}`) {
    history.replaceState(null, "", `#${slide.id}`);
  }

  [...els.rail.children].forEach((item, itemIndex) => {
    item.setAttribute("aria-current", itemIndex === state.index ? "true" : "false");
  });
  [...els.dots.children].forEach((dot, dotIndex) => {
    dot.classList.toggle("active", dotIndex === state.index);
  });

  const [ketText, molText] = await Promise.all([fetchText(slide.ket), fetchText(slide.model3d)]);
  renderKet(JSON.parse(ketText), els.twoD);
  state.molecule3d = parseMolfile(molText);
  fit3dMolecule();
  buildThreeMolecule();
  draw3d();
}

function slideIndexFromHash() {
  const id = window.location.hash.replace(/^#/, "");
  const index = state.slides.findIndex((slide) => slide.id === id);
  return index >= 0 ? index : 0;
}

async function fetchText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}`);
  return response.text();
}

function renderKet(ket, target) {
  const mol = ket.mol0;
  if (!mol?.atoms?.length) {
    target.innerHTML = '<p class="load-error">This KET file does not contain a molecule.</p>';
    return;
  }

  const atoms = mol.atoms.map((atom, index) => ({
    index,
    label: atom.label || "C",
    x: atom.location[0],
    y: atom.location[1],
    charge: atom.charge || 0,
  }));
  const bonds = mol.bonds || [];
  const bounds = get2dBounds(atoms);
  const pad = 1.2;
  const width = Math.max(4, bounds.maxX - bounds.minX + pad * 2);
  const height = Math.max(4, bounds.maxY - bounds.minY + pad * 2);
  const viewBox = `${bounds.minX - pad} ${bounds.minY - pad} ${width} ${height}`;

  const svg = createSvg("svg", {
    viewBox,
    role: "img",
    "aria-label": "2D molecular structure",
  });

  const bondLayer = createSvg("g", {});
  const labelLayer = createSvg("g", {});
  svg.append(bondLayer, labelLayer);

  bonds.forEach((bond) => {
    const a = atoms[bond.atoms[0]];
    const b = atoms[bond.atoms[1]];
    if (!a || !b) return;
    draw2dBond(bondLayer, a, b, bond);
  });

  atoms.forEach((atom) => {
    if (!shouldShowAtomLabel(atom)) return;
    const text = createSvg("text", {
      x: atom.x,
      y: atom.y,
      class: `atom-label ${atom.label}`,
    });
    text.textContent = atomLabel(atom);
    labelLayer.append(text);
  });

  target.replaceChildren(svg);
}

function draw2dBond(layer, a, b, bond) {
  if (bond.stereo === 1) {
    layer.append(drawWedge(a, b));
    return;
  }
  if (bond.stereo === 6) {
    drawHash(layer, a, b);
    return;
  }
  if (bond.type === 2) {
    drawDoubleBond(layer, a, b);
    return;
  }
  layer.append(line(a.x, a.y, b.x, b.y));
}

function drawDoubleBond(layer, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = (-dy / length) * 0.08;
  const ny = (dx / length) * 0.08;
  layer.append(line(a.x + nx, a.y + ny, b.x + nx, b.y + ny));
  layer.append(line(a.x - nx, a.y - ny, b.x - nx, b.y - ny));
}

function drawWedge(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = (-dy / length) * 0.14;
  const ny = (dx / length) * 0.14;
  return createSvg("polygon", {
    points: `${a.x},${a.y} ${b.x + nx},${b.y + ny} ${b.x - nx},${b.y - ny}`,
    class: "wedge",
  });
}

function drawHash(layer, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  for (let i = 0; i < 7; i += 1) {
    const t = (i + 1) / 8;
    const half = 0.035 + t * 0.12;
    const x = a.x + dx * t;
    const y = a.y + dy * t;
    layer.append(
      createSvg("line", {
        x1: x - nx * half,
        y1: y - ny * half,
        x2: x + nx * half,
        y2: y + ny * half,
        class: "hash-line",
      }),
    );
  }
}

function line(x1, y1, x2, y2) {
  return createSvg("line", { x1, y1, x2, y2, class: "bond-line" });
}

function shouldShowAtomLabel(atom) {
  return atom.label !== "C" || atom.charge;
}

function atomLabel(atom) {
  if (!atom.charge) return atom.label;
  const sign = atom.charge > 0 ? "+" : "-";
  const value = Math.abs(atom.charge);
  return `${atom.label}${value === 1 ? sign : value + sign}`;
}

function get2dBounds(atoms) {
  return atoms.reduce(
    (bounds, atom) => ({
      minX: Math.min(bounds.minX, atom.x),
      maxX: Math.max(bounds.maxX, atom.x),
      minY: Math.min(bounds.minY, atom.y),
      maxY: Math.max(bounds.maxY, atom.y),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  );
}

function parseMolfile(text) {
  if (text.includes("V3000")) return parseV3000(text);
  return parseV2000(text);
}

function parseV2000(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const counts = lines[3] || "";
  const atomCount = Number.parseInt(counts.slice(0, 3), 10);
  const bondCount = Number.parseInt(counts.slice(3, 6), 10);
  if (!Number.isFinite(atomCount) || !Number.isFinite(bondCount)) {
    throw new Error("Could not parse V2000 molfile counts.");
  }

  const atoms = [];
  for (let i = 0; i < atomCount; i += 1) {
    const lineText = lines[4 + i] || "";
    atoms.push({
      x: Number.parseFloat(lineText.slice(0, 10)),
      y: Number.parseFloat(lineText.slice(10, 20)),
      z: Number.parseFloat(lineText.slice(20, 30)),
      label: lineText.slice(31, 34).trim() || "C",
    });
  }

  const bonds = [];
  for (let i = 0; i < bondCount; i += 1) {
    const lineText = lines[4 + atomCount + i] || "";
    bonds.push({
      a: Number.parseInt(lineText.slice(0, 3), 10) - 1,
      b: Number.parseInt(lineText.slice(3, 6), 10) - 1,
      order: Number.parseInt(lineText.slice(6, 9), 10) || 1,
    });
  }

  return { atoms, bonds };
}

function parseV3000(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const atoms = [];
  const bonds = [];
  let mode = "";

  lines.forEach((rawLine) => {
    const lineText = rawLine.trim();
    if (lineText.includes("BEGIN ATOM")) mode = "atom";
    else if (lineText.includes("BEGIN BOND")) mode = "bond";
    else if (lineText.includes("END ATOM") || lineText.includes("END BOND")) mode = "";
    else if (mode === "atom" && lineText.startsWith("M  V30")) {
      const parts = lineText.split(/\s+/);
      atoms.push({
        label: parts[3],
        x: Number.parseFloat(parts[4]),
        y: Number.parseFloat(parts[5]),
        z: Number.parseFloat(parts[6]),
      });
    } else if (mode === "bond" && lineText.startsWith("M  V30")) {
      const parts = lineText.split(/\s+/);
      bonds.push({
        order: Number.parseInt(parts[3], 10) || 1,
        a: Number.parseInt(parts[4], 10) - 1,
        b: Number.parseInt(parts[5], 10) - 1,
      });
    }
  });

  return { atoms, bonds };
}

function fit3dMolecule() {
  const molecule = state.molecule3d;
  if (!molecule?.atoms?.length) return;
  const center = molecule.atoms.reduce(
    (sum, atom) => {
      sum.x += atom.x;
      sum.y += atom.y;
      sum.z += atom.z;
      return sum;
    },
    { x: 0, y: 0, z: 0 },
  );
  center.x /= molecule.atoms.length;
  center.y /= molecule.atoms.length;
  center.z /= molecule.atoms.length;

  let radius = 1;
  molecule.atoms.forEach((atom) => {
    atom.cx = atom.x - center.x;
    atom.cy = atom.y - center.y;
    atom.cz = atom.z - center.z;
    radius = Math.max(radius, Math.hypot(atom.cx, atom.cy, atom.cz));
  });
  molecule.radius = radius;
}

function buildThreeMolecule() {
  const molecule = state.molecule3d;
  const group = state.moleculeGroup;
  clearGroup(group);
  if (!molecule?.atoms?.length) return;

  const positions = molecule.atoms.map((atom) => new THREE.Vector3(atom.cx, atom.cy, atom.cz));

  molecule.bonds.forEach((bond) => {
    const start = positions[bond.a];
    const end = positions[bond.b];
    if (!start || !end) return;
    bondOffsets(start, end, bond.order).forEach((offset) => {
      group.add(createBond(start.clone().add(offset), end.clone().add(offset)));
    });
  });

  molecule.atoms.forEach((atom, index) => {
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(atomRadius(atom.label), 32, 18),
      new THREE.MeshStandardMaterial({
        color: atomColors[atom.label] || 0x8c8c86,
        roughness: 0.42,
        metalness: 0.04,
      }),
    );
    sphere.position.copy(positions[index]);
    group.add(sphere);
  });
}

function clearGroup(group) {
  while (group.children.length) {
    const child = group.children.pop();
    child.traverse?.((object) => {
      object.geometry?.dispose?.();
      if (Array.isArray(object.material)) {
        object.material.forEach((material) => material.dispose?.());
      } else {
        object.material?.dispose?.();
      }
    });
  }
}

function bondOffsets(start, end, order) {
  const direction = end.clone().sub(start).normalize();
  let normal = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 0, 1));
  if (normal.lengthSq() < 0.0001) {
    normal = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 1, 0));
  }
  normal.normalize();

  if (order === 2) return [-0.085, 0.085].map((amount) => normal.clone().multiplyScalar(amount));
  if (order === 3) return [-0.13, 0, 0.13].map((amount) => normal.clone().multiplyScalar(amount));
  return [new THREE.Vector3()];
}

function createBond(start, end) {
  const midpoint = start.clone().add(end).multiplyScalar(0.5);
  const direction = end.clone().sub(start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(0.065, 0.065, length, 16);
  const material = new THREE.MeshStandardMaterial({
    color: 0x7b817c,
    roughness: 0.48,
    metalness: 0.02,
  });
  const cylinder = new THREE.Mesh(geometry, material);
  cylinder.position.copy(midpoint);
  cylinder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return cylinder;
}

function atomRadius(label) {
  if (label === "H") return 0.26;
  if (label === "O" || label === "N") return 0.39;
  if (label === "Cl") return 0.48;
  if (label === "Br") return 0.52;
  return 0.35;
}

function startAnimation() {
  const tick = () => {
    if (state.playing && !state.dragging) {
      state.rotation.y += 0.006;
      draw3d();
    }
    state.raf = requestAnimationFrame(tick);
  };
  state.raf = requestAnimationFrame(tick);
}

function draw3d() {
  const rect = els.canvas.getBoundingClientRect();
  if (!rect.width || !rect.height || !state.renderer) return;

  state.renderer.setSize(rect.width, rect.height, false);
  state.camera.aspect = rect.width / rect.height;
  state.camera.position.z = cameraDistance();
  state.camera.updateProjectionMatrix();

  state.moleculeGroup.rotation.x = state.rotation.x;
  state.moleculeGroup.rotation.y = state.rotation.y;
  state.renderer.render(state.scene, state.camera);
}

function cameraDistance() {
  const radius = state.molecule3d?.radius || 4;
  return Math.max(14, radius * 5.8) / state.zoom;
}

function createSvg(tag, attrs) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
    return entities[char];
  });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
