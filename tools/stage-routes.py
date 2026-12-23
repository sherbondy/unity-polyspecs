"""Stage the installed Unity AI Navigation demo and a separate readback component."""
from hashlib import sha256
import json
from pathlib import Path
import sys

SOURCE = '115cf89ab1165b6f6c7661ef45cf38f92a616aca68e15bcfa84939016bc50e4c'
DEMO = 'RoutesSamples'
FILES = ('Runtime/RoutesTrial.cs', 'Runtime/RoutesCapture.cs', 'Editor/RoutesExport.cs', 'Interop/RoutesTrace.js')


def stage(package, repo, validation, manifest):
    root = repo / '.work/Unity67/Routes'
    version = json.loads((package / 'package.json').read_text())
    if version['name'] != 'com.unity.ai.navigation' or version['version'] != '2.0.17':
        raise ValueError('Use AI Navigation 2.0.17.')
    src = package / 'Samples~'
    if root.exists() or root.resolve() != root or src.resolve() != src:
        raise ValueError('Use an empty, private location without symlinks.')
    items = sorted(src.rglob('*'))
    if any(p.is_symlink() for p in items):
        raise ValueError('Unexpected link in AI Navigation demo.')
    original = {str(f.relative_to(src)): f.read_bytes() for f in items if f.is_file()}
    checks = {k: sha256(v).hexdigest() for k, v in original.items()}
    if len(checks) != 209 or sha256(json.dumps(checks, sort_keys=True).encode()).hexdigest() != SOURCE:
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
        raise SystemExit('Supply the installed AI Navigation package directory.')
    repo = Path(__file__).resolve().parents[1]
    packages = {
        'com.polyspecs.bridge':'file:' + str(repo / 'Playground/Packages/com.polyspecs.bridge'),
        'com.unity.ai.navigation':'2.0.17',
        'com.unity.inputsystem':'6.7.0',
        'com.unity.shadergraph':'17.7.0',
        'com.unity.ugui':'2.7.0',
        **{'com.unity.modules.' + n:'1.0.0' for n in (
            'director', 'animation', 'audio', 'ai', 'physics', 'terrain', 'terrainphysics', 'particlesystem', 'ui', 'xr')}
    }
    stage(Path(sys.argv[1]).absolute(), repo, repo/'Validation/Players/Routes', {'dependencies':packages})
