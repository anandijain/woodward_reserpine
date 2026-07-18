# Woodward Reserpine Intermediates

A small static slideshow for the hand-drawn Ketcher intermediates in the Woodward reserpine synthesis. The page renders the `.ket` files directly for 2D structure drawings and uses generated `.mol` files for the rotating 3D view.

## Build the derived assets

```bash
node scripts/build-assets.mjs
```

The script writes:

- `data/intermediates.json`
- `data/3d/*.mol`

The first two 3D structures come from PubChem:

- `1a`: p-benzoquinone, PubChem CID `4650`
- `1b`: methyl `(2E)-penta-2,4-dienoate`, PubChem CID `6001087`, adjusted into the s-cis diene conformer

For the later intermediates, the script uses `data/*_3d.mol` when present and otherwise runs Open Babel `--gen3d` from the hand-authored V3000 molfile. Open Babel writes through a temporary file first, so an interrupted generation should not leave behind a zero-byte derived molfile.

The site vendors Three.js in `vendor/three.module.min.js`, so the rotating 3D pane does not depend on a CDN at runtime.

## Run locally

Use any static file server from the repository root, for example:

```bash
python3 -m http.server 4173
```

Then open `http://localhost:4173/`.

## Publish on GitHub Pages

Commit the repository contents after running the asset script, then enable GitHub Pages for the branch and root folder in the repository settings.
