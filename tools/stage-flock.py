"""Set up Sebastian Lague's obstacle scene in a private, empty test project."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tarfile import open as taropen

PIN = 'fdda4db1368df92fbacd8a644bbe6dc61d705441'
FILES = ('Runtime/FlockSeed.cs', 'Runtime/FlockCapture.cs', 'Editor/FlockExport.cs', 'Interop/FlockTrace.js')
ORIGINAL = 'Assets/Scripts/BoidCompute.compute'


def setup(source, repo, validation, packages):
    dest = repo / '.work/Unity67/Flock'
    if dest.resolve() != dest or dest.exists():
        raise ValueError('Flock must be a fresh, private project.')
    raw = subprocess.check_output(['git', '-C', str(source), 'archive', '--format=tar', PIN, 'Assets',
                                   'ProjectSettings/TagManager.asset', 'LICENSE'])
    files = {}
    with taropen(fileobj=BytesIO(raw)) as bundle:
        for member in bundle:
            if member.isdir():
                continue
            path = Path(member.name)
            if path.is_absolute() or '..' in path.parts or not member.isfile() or member.name in files:
                raise ValueError(member.name)
            files[member.name] = bundle.extractfile(member).read()
    digest = lambda data: sha256(data).hexdigest()
    identity = {name: digest(data) for name, data in sorted(files.items())}
    if sum(name.endswith('.cs') for name in files) != 5 or 'Assets/Scenes/Obstacles.unity' not in files:
        raise ValueError('Wrong source archive.')
    shader = files[ORIGINAL]
    mark = b'    for (int indexB = 0; indexB < numBoids; indexB ++) {'
    if shader.count(mark) != 1:
        raise ValueError('Expected one compute loop.')
    # The final work group may have fewer records than lanes. Guard it in
    # both players before attempting either backend, including on the Mac.
    files[ORIGINAL] = shader.replace(mark, b'    if (id.x >= (uint)numBoids) return;\n' + mark)
    provenance = dict(revision=PIN, files=identity, guarded=digest(files[ORIGINAL]))
    files['Inputs/flock-inputs.json'] = (json.dumps(provenance, indent=2) + '\n').encode()
    files['Packages/manifest.json'] = (json.dumps(packages, indent=2) + '\n').encode()
    files['ProjectSettings/ProjectVersion.txt'] = b'm_EditorVersion: 6000.7.1f1\n'
    folders = dict(Runtime='Assets', Editor='AgentScripts', Interop='Inputs')
    for path in FILES:
        group, name = path.split('/')
        files[folders[group] + '/' + name] = (validation / path).read_bytes()
    dest.mkdir(parents=True, exist_ok=False)
    for name, data in files.items():
        path = dest / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as stream:
            stream.write(data)
    print(dest, len(identity), provenance['guarded'])


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Pass the local Boids checkout as the only argument.')
    root = Path(__file__).resolve().parents[1]
    manifest = dict(dependencies={
        'com.polyspecs.bridge': 'file:' + str(root / 'Playground/Packages/com.polyspecs.bridge'),
        'com.unity.inputsystem': '6.7.0', 'com.unity.ugui': '2.7.0',
        'com.unity.modules.physics': '1.0.0', 'com.unity.modules.audio': '1.0.0'
    })
    setup(Path(sys.argv[1]), root, root / 'Validation', manifest)
