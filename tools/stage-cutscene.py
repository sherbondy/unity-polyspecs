"""Stage the installed Unity Timeline demo and a separate readback component."""
from hashlib import sha256
import json
from pathlib import Path
import sys

SOURCE = 'c62bc3ae417cc91c833fc89ee9a49411904b4ae3fa2c6acf3370f35dbfda07ec'
DEMO = 'GameplaySequenceDemo'
FILES = ('Runtime/CutsceneTrial.cs', 'Runtime/CutsceneCapture.cs', 'Editor/CutsceneExport.cs', 'Interop/CutsceneTrace.js')


def stage(package, repo, validation, manifest):
    root = repo / '.work/Unity67/Cutscene'
    version = json.loads((package / 'package.json').read_text())
    if version['name'] != 'com.unity.timeline' or version['version'] != '6.7.0':
        raise ValueError('Use Timeline 6.7.0.')
    src = package / 'Samples~' / DEMO
    if root.exists() or root.resolve() != root or src.resolve() != src:
        raise ValueError('Use an empty, private location without symlinks.')
    items = sorted(src.rglob('*'))
    if any(p.is_symlink() for p in items):
        raise ValueError('Unexpected link in Timeline demo.')
    original = {str(f.relative_to(src)): f.read_bytes() for f in items if f.is_file()}
    checks = {k: sha256(v).hexdigest() for k, v in original.items()}
    if len(checks) != 159 or sha256(json.dumps(checks, sort_keys=True).encode()).hexdigest() != SOURCE:
        raise ValueError('The installed demo differs from the reference.')
    output = {'Assets/' + DEMO + '/' + k: v for k, v in original.items()}
    output['Inputs/source.json'] = (json.dumps(checks, sort_keys=True)+'\n').encode()
    output['Packages/manifest.json'] = (json.dumps(manifest, indent=2)+'\n').encode()
    output['ProjectSettings/ProjectVersion.txt'] = b'm_EditorVersion: 6000.7.1f1\n'
    folders = {'Runtime':'Assets', 'Editor':'AgentScripts', 'Interop':'Inputs'}
    for file in FILES:
        folder, name = file.split('/')
        output[folders[folder]+'/'+name] = (validation / file).read_bytes()
    root.mkdir(parents=True)
    for key, data in output.items():
        path = root / key
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as f:
            f.write(data)
    print(root, len(original), 'original files')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Supply the installed Timeline package directory.')
    repo = Path(__file__).resolve().parents[1]
    packages = {
        'com.polyspecs.bridge':'file:' + str(repo / 'Playground/Packages/com.polyspecs.bridge'),
        'com.unity.timeline':'6.7.0',
        'com.unity.render-pipelines.universal':'17.7.0','com.unity.shadergraph':'17.7.0',
        'com.unity.ugui':'2.7.0',
        **{'com.unity.modules.' + n:'1.0.0' for n in (
            'director', 'animation', 'audio', 'physics', 'particlesystem', 'ui', 'xr')}
    }
    stage(Path(sys.argv[1]).absolute(), repo, repo/'Validation', {'dependencies':packages})
