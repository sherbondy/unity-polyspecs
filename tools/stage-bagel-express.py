"""Import selected sources from the exact Bagel Express commit, into a new lab only."""
from pathlib import Path
import json
import subprocess

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = 'Unity-Technologies/BagelExpress'
FONT = 'Assets/UI/Runtime/B00_Themes/T0_Common/Fonts/Poppins-Regular.ttf'
GRAPH = 'Assets/UI/Runtime/B14_Materials/SeasonParticles.'
PIPELINE = 'Assets/Settings/URP/UniversalRenderPipelineAsset'
SOURCES = {
    'Orders': ['Assets/Game', 'Assets/Game.meta', 'Assets/Localization', 'Assets/Localization.meta'],
    'Wisp': [asset + extra for asset in (GRAPH + 'mat', GRAPH + 'shadergraph', GRAPH + 'hlsl',
                                         PIPELINE + '.asset', PIPELINE + '_Renderer.asset')
             for extra in ('', '.meta')],
    **{lab: [FONT] for lab in ('Letterpress', 'Linotype', 'Typesetter', 'Slab')},
}


def stage(source, lab):
    def git(*args):
        return subprocess.check_output(['git', '-C', str(source), *args])

    selection = SOURCES[lab.name]
    pin = json.loads((ROOT / 'Validation/projects.lock.json').read_bytes())[UPSTREAM]
    if git('rev-parse', 'HEAD').decode().strip() != pin or git('rev-parse', '--show-prefix').strip():
        raise ValueError('Use the Bagel Express repo root at ' + pin)
    seen = set()
    for entry in git('ls-tree', '-rz', pin, '--', *selection).split(b'\0'):
        if not entry:
            continue
        row, key = entry.decode().split('\t', 1)
        mode, kind, oid = row.split()
        owner = next((name for name in selection if key == name or key.startswith(name + '/')), None)
        if (not owner or mode != '100644' or kind != 'blob' or '..' in Path(key).parts
                or '\\' in key or not key.startswith('Assets/')):
            raise ValueError('Unexpected entry in Bagel Express')
        seen.add(owner)
        target = lab / ('Assets/Letterpress/Poppins-Regular.ttf' if key == FONT else key)
        target.parent.mkdir(exist_ok=True, parents=True)
        with target.open('xb') as stream:
            stream.write(git('cat-file', 'blob', oid))
    if seen != set(selection):
        raise ValueError('Missing Bagel Express sources')
