"""Stage the Onslaught VR scene in a private Unity 6.7 test project."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import sys
from tarfile import open as taropen

PIN = '46df271368d79a64e064713efb2cbabbe97697f4'
INPUTS = ('Runtime/SentryTrial.cs', 'Runtime/SentryCapture.cs', 'Editor/SentryExport.cs', 'Interop/SentryTrace.js')
VR = 'Assets/Scenes/VR.unity'
SETTINGS = ('InputManager', 'TagManager', 'DynamicsManager', 'NavMeshAreas', 'TimeManager')


def stage(source, repo, validation, packages):
    dest = repo / '.work/Unity67/Sentry'
    if dest.resolve() != dest or dest.exists():
        raise ValueError('Use a new private Sentry project.')
    raw = subprocess.check_output(['git', '-C', str(source), '-c', 'core.hooksPath=/dev/null',
        'archive', '--format=tar', PIN, 'Assets', 'LICENSE.md',
        *['ProjectSettings/' + name + '.asset' for name in SETTINGS]])
    files, guid = {}, {}
    with taropen(fileobj=BytesIO(raw)) as bundle:
        for member in bundle:
            if member.isdir():
                continue
            name = member.name
            path = Path(name)
            if path.is_absolute() or '..' in path.parts or not member.isfile() or name in files:
                raise ValueError(name)
            files[name] = data = bundle.extractfile(member).read()
            if name.endswith('.meta'):
                key = re.search(rb'(?m)^guid: ([0-9a-f]{32})', data)
                if key:
                    if key[1] in guid:
                        raise ValueError('Duplicate asset identifier.')
                    guid[key[1]] = name[:-5]

    # Follow the references in the VR scene and all of its prefabs. Keep
    # supporting gameplay and navigation scripts that have no serialized
    # component. AR Foundation 2 and its phone-only scene stay out.
    keep, pending = set(), [VR]
    while pending:
        name = pending.pop()
        if name in keep:
            continue
        keep.add(name)
        for g in re.findall(rb'guid: ([0-9a-f]{32})', files[name]):
            if g in guid:
                pending.append(guid[g])
    runtime = {k for k in files if k.endswith('.cs') and '/Editor/' not in k and
               b'using UnityEngine.XR.ARFoundation' not in files[k] and
               Path(k).name not in ('LightEstimationUI.cs', 'RotationController.cs')}
    embedded = {k for k in keep if k.endswith('.cs')}
    if not embedded <= runtime or len(embedded) != 25 or len(runtime) != 35:
        raise ValueError('The VR script dependencies changed.')
    if sum(k.endswith('.prefab') for k in keep) != 10 or len(keep) != 57:
        raise ValueError('Check the VR scene and all serialized dependencies.')
    keep.update(runtime)
    keep.add('Assets/NavMeshComponents/Scripts/NavMeshComponents.asmdef')
    for name in sorted(keep):
        keep.add(name + '.meta')
        for folder in Path(name).parents:
            meta = str(folder) + '.meta'
            if meta in files:
                keep.add(meta)
    keep.update('ProjectSettings/' + name + '.asset' for name in SETTINGS)
    keep.add('LICENSE.md')
    output = {k: files[k] for k in sorted(keep)}
    identity = {k: sha256(v).hexdigest() for k, v in output.items()}
    output['Inputs/receipt.json'] = (json.dumps({'revision': PIN, 'files': identity}, indent=2) + '\n').encode()
    # In this sample, the input events and their consumers share order 0.
    # Set only the input source's priority, identically for both players.
    meta = 'Assets/Scripts/InputAbstraction.cs.meta'
    if output[meta].count(b'executionOrder: 0\n') != 1:
        raise ValueError('Unexpected input importer settings.')
    output[meta] = output[meta].replace(b'executionOrder: 0\n', b'executionOrder: -200\n')
    output['Packages/manifest.json'] = (json.dumps(packages, indent=2) + '\n').encode()
    output['ProjectSettings/ProjectVersion.txt'] = b'm_EditorVersion: 6000.7.1f1\n'
    folders = dict(Runtime='Assets', Editor='AgentScripts', Interop='Inputs')
    for path in INPUTS:
        group, name = path.split('/')
        output[folders[group] + '/' + name] = (validation / path).read_bytes()
    dest.mkdir(parents=True, exist_ok=False)
    for name, data in output.items():
        path = dest / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as stream:
            stream.write(data)
    print(dest, len(identity), 'original files')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Supply the local Onslaught checkout.')
    root = Path(__file__).resolve().parents[1]
    manifest = dict(dependencies={
        'com.polyspecs.bridge': 'file:' + str(root / 'Playground/Packages/com.polyspecs.bridge'),
        'com.unity.xr.legacyinputhelpers': '2.1.11',
        'com.unity.inputsystem': '6.7.0', 'com.unity.ugui': '2.7.0',
        **{'com.unity.modules.' + n: '1.0.0' for n in ('ai', 'animation', 'audio', 'physics', 'ui', 'xr')}
    })
    stage(Path(sys.argv[1]), root, root / 'Validation', manifest)
