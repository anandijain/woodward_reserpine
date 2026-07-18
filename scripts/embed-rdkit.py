#!/usr/bin/env python3
import sys
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import AllChem


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: embed-rdkit.py input.mol output.mol", file=sys.stderr)
        return 2

    input_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2])

    mol = Chem.MolFromMolFile(str(input_path), removeHs=False, sanitize=True)
    if mol is None:
        raise RuntimeError(f"RDKit could not read {input_path}")

    mol = Chem.AddHs(mol, addCoords=True)
    params = AllChem.ETKDGv3()
    params.randomSeed = 0xF00D
    params.enforceChirality = True
    params.useSmallRingTorsions = True
    params.useMacrocycleTorsions = True
    params.maxIterations = 1000

    status = AllChem.EmbedMolecule(mol, params)
    if status != 0:
        raise RuntimeError(f"RDKit embedding failed with status {status}")

    AllChem.MMFFOptimizeMolecule(mol, maxIters=1000)
    Chem.MolToMolFile(mol, str(output_path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
