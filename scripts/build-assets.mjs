#!/usr/bin/env node
import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = process.cwd();
const dataDir = path.join(root, "data");
const threeDir = path.join(dataDir, "3d");

const titleOverrides = {
  "1a": "1a: p-Benzoquinone",
  "1b": "1b: Methyl (2E)-penta-2,4-dienoate",
};

const pubchem3d = {
  "1a": {
    cid: 4650,
    url: "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/4650/SDF?record_type=3d",
  },
  "1b": {
    cid: 6001087,
    url: "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/6001087/SDF?record_type=3d",
  },
};

await mkdir(threeDir, { recursive: true });

const ketFiles = (await readdir(dataDir))
  .filter((file) => file.endsWith(".ket"))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const manifest = [];
for (const ketFile of ketFiles) {
  const id = ketFile.replace(/\.ket$/, "");
  const target3d = path.join(threeDir, `${id}.mol`);
  let source3d = "";

  if (pubchem3d[id]) {
    source3d = `PubChem CID ${pubchem3d[id].cid}`;
    if (!(await isUsableMolfile(target3d))) {
      console.log(`Fetching ${id} from ${source3d}`);
      const response = await fetch(pubchem3d[id].url);
      if (!response.ok) throw new Error(`PubChem fetch failed for ${id}: ${response.status}`);
      await writeFile(target3d, await response.text());
    }
    if (id === "1b") {
      await writeFile(target3d, forceMethylPentaDienoateSCis(await readFile(target3d, "utf8")));
      source3d += ", s-cis adjusted";
    }
  } else if (existsSync(path.join(dataDir, `${id}_3d.mol`))) {
    source3d = `${id}_3d.mol`;
    if (!(await isUsableMolfile(target3d))) {
      await writeFile(target3d, await readFile(path.join(dataDir, `${id}_3d.mol`), "utf8"));
    }
  } else {
    source3d = "Open Babel --gen3d";
    const inputMol = path.join(dataDir, `${id}.mol`);
    if (!existsSync(inputMol)) throw new Error(`No 3D source path for ${id}`);
    if (!(await isUsableMolfile(target3d))) {
      console.log(`Generating ${id} with Open Babel`);
      await generateWithOpenBabel(id, inputMol, target3d);
    }
  }

  const ket = JSON.parse(await readFile(path.join(dataDir, ketFile), "utf8"));
  const atomCount = ket.mol0?.atoms?.length ?? 0;
  const bondCount = ket.mol0?.bonds?.length ?? 0;
  manifest.push({
    id,
    title: titleOverrides[id] || `Intermediate ${id}`,
    ket: `data/${ketFile}`,
    model3d: `data/3d/${id}.mol`,
    source3d,
    atomCount,
    bondCount,
  });
}

await writeFile(path.join(dataDir, "intermediates.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${manifest.length} intermediates to data/intermediates.json`);

async function generateWithOpenBabel(id, inputMol, target3d) {
  const tempTarget = `${target3d}.tmp-${process.pid}`;
  try {
    await execFileAsync("obabel", [inputMol, "-O", tempTarget, "-h", "--gen3d"], {
      cwd: root,
      maxBuffer: 1024 * 1024 * 8,
    });
    if (!(await isUsableMolfile(tempTarget))) {
      throw new Error("Open Babel wrote an empty or invalid molfile");
    }
    await rename(tempTarget, target3d);
  } catch (error) {
    await unlinkIfExists(tempTarget);
    throw new Error(`Open Babel failed for ${id}: ${error.message}`);
  }
}

async function isUsableMolfile(filePath) {
  if (!existsSync(filePath)) return false;
  const text = await readFile(filePath, "utf8");
  return text.length > 128 && /M\s+END|M\s+V30 END CTAB/.test(text);
}

async function unlinkIfExists(filePath) {
  try {
    await unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function coord(value) {
  return value.toFixed(4).padStart(10, " ");
}

function field(value, width) {
  return String(value).padStart(width, " ");
}

function forceMethylPentaDienoateSCis(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const atomCount = Number.parseInt(lines[3].slice(0, 3), 10);
  const atoms = [];
  for (let i = 0; i < atomCount; i += 1) {
    const line = lines[4 + i];
    atoms.push({
      x: Number.parseFloat(line.slice(0, 10)),
      y: Number.parseFloat(line.slice(10, 20)),
      z: Number.parseFloat(line.slice(20, 30)),
    });
  }

  // PubChem CID 6001087 atom order: C3=C5-C7=C8 is atoms 3,5,7,8.
  const axisA = atoms[4];
  const axisB = atoms[6];
  const fixedDieneAtom = atoms[2];
  const terminalDieneAtom = atoms[7];
  if (!axisA || !axisB || !fixedDieneAtom || !terminalDieneAtom) return text;

  const sideA = sideOfAxis(axisA, axisB, fixedDieneAtom);
  const sideB = sideOfAxis(axisA, axisB, terminalDieneAtom);
  if (sideA * sideB >= 0) return text;

  [7, 13, 14, 15].forEach((atomIndex) => {
    atoms[atomIndex] = rotate180AroundAxis(atoms[atomIndex], axisA, axisB);
  });

  atoms.forEach((atom, index) => {
    const line = lines[4 + index];
    lines[4 + index] = `${coord(atom.x)}${coord(atom.y)}${coord(atom.z)}${line.slice(30)}`;
  });
  return lines.join("\n");
}

function sideOfAxis(axisA, axisB, point) {
  const abx = axisB.x - axisA.x;
  const aby = axisB.y - axisA.y;
  const apx = point.x - axisA.x;
  const apy = point.y - axisA.y;
  return abx * apy - aby * apx;
}

function rotate180AroundAxis(point, axisA, axisB) {
  const ux = axisB.x - axisA.x;
  const uy = axisB.y - axisA.y;
  const uz = axisB.z - axisA.z;
  const length = Math.hypot(ux, uy, uz) || 1;
  const nx = ux / length;
  const ny = uy / length;
  const nz = uz / length;
  const px = point.x - axisA.x;
  const py = point.y - axisA.y;
  const pz = point.z - axisA.z;
  const dot = px * nx + py * ny + pz * nz;
  return {
    x: axisA.x + 2 * dot * nx - px,
    y: axisA.y + 2 * dot * ny - py,
    z: axisA.z + 2 * dot * nz - pz,
  };
}
