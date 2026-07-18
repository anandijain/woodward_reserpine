# Woodward Reserpine Intermediates

A small static slideshow for the hand-drawn Ketcher intermediates in the Woodward reserpine synthesis. The page renders the `.ket` files directly for 2D structure drawings and uses generated `.mol` files for the rotating 3D view.

## Build the derived assets

```bash
node scripts/build-assets.mjs
```

This requires Open Babel. Rebuilding slide `7` also invokes `uv run --with rdkit` for the RDKit ETKDG/MMFF conformer.

The script writes:

- `data/intermediates.json`
- `data/3d/*.mol`

The first two 3D structures come from PubChem:

- `1a`: p-benzoquinone, PubChem CID `4650`
- `1b`: methyl `(2E)-penta-2,4-dienoate`, PubChem CID `6001087`, adjusted into the s-cis diene conformer

For the later intermediates, the script uses `data/*_3d.mol` when present and otherwise runs Open Babel `--gen3d` from the hand-authored V3000 molfile. Slide `7` uses RDKit ETKDG/MMFF because Open Babel reports `3D coordinate generation failed` for that stereochemical graph and otherwise leaves behind a planar 2D molfile. Generated files write through a temporary file first, and stereochemical intermediates are checked for nonplanar z-coordinate spread.

The site vendors Three.js in `vendor/three.module.min.js`, so the rotating 3D pane does not depend on a CDN at runtime.

Each slide includes a generated SMILES string. PubChem links are included when an exact InChIKey lookup resolved a CID for the drawn structure.

## Run locally

Use any static file server from the repository root, for example:

```bash
python3 -m http.server 4173
```

Then open `http://localhost:4173/`.

## Publish on GitHub Pages

Commit the repository contents after running the asset script, then enable GitHub Pages for the branch and root folder in the repository settings.
