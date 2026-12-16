#!/usr/bin/env python3
"""Audit source identity separately from Unity runtime and graphics results."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import runpy

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / '.work/TwoD'
VERIFY = Path(__file__).with_name('verify-sample-import.py')
OUT = ROOT / 'Validation/sample-imports.json'
SAMPLES = [
    ('Gem Hunter Match', 'Gem', 'c2b5d038ac0dd210b218f7c0915bed1c3c30a4b2c3dc6f923f14c4f2e3bb612a'),
    ('Happy Harvest', 'Harvest', 'af59989d927714957c3c3858f1ae32f0e3eee22a7a7edc3369b80860b98ab1a1')
]


def capture(store):
    verify = runpy.run_path(str(VERIFY))['verify']
    rows = []
    for name, folder, expected in SAMPLES:
        archive = store / (name + ' 2D Sample Project.unitypackage')
        project = LOCAL / folder
        report, differences = verify(archive, project)
        if expected != report['packageSha256']:
            raise ValueError('Review the new Asset Store version of ' + name)
        if report['missing'] or report['guidMismatches'] or len(differences) != report['changed']:
            raise ValueError('Missing or misidentified ' + name + ' imports')
        settings = {'PanelSettings.asset', 'UniversalRenderPipelineGlobalSettings.asset', 'UniversalRP.asset'}
        if any(code != 'changed' or (Path(path).name not in settings and Path(path).suffix != '.mat')
               for code, path in differences):
            raise ValueError('Review new content differences in ' + name)
        for key, suffix in [('scripts', '.cs'), ('scenes', '.unity'), ('prefabs', '.prefab')]:
            if report[key] <= 0 or report[key] != report['exactByType'][suffix]:
                raise ValueError('Modified ' + name + ' ' + key)
        rows.append(dict(name=name, **report))
    return dict(verifier=sha256(VERIFY.read_bytes()).hexdigest(), samples=rows)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('store', type=Path, help='Folder containing the two original Asset Store archives')
    cli.add_argument('--record', action='store_true')
    args = cli.parse_args()
    current = capture(args.store)
    if args.record:
        OUT.write_text(json.dumps(current, indent=2, sort_keys=True) + '\n')
    if current != json.loads(OUT.read_text()):
        raise SystemExit('Review imported file differences before recording a new report.')
    for row in current['samples']:
        print(row['name'], row['exact'], '/', row['files'], row['changedByType'])
