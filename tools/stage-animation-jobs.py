"""Stage Unity's Animation Jobs Samples for private validation."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys

revision = '8345d25a8e4898b9d10415eda1cdb64faa5a9fdf'
origin = 'https://github.com/Unity-Technologies/animation-jobs-samples'
sample = 'animation-jobs-samples'
control = f'{sample}/Samples/Scripts/FullBodyIK/FullBodyIK.cs'
jobs = ('DampingJob', 'FullBodyIKJob', 'LookAtJob', 'MixerJob', 'TwoBoneIKJob')
scenes = ('Damping', 'FullBodyIK', 'LookAt', 'SimpleMixer', 'TwoBoneIK', 'WeightedMaskMixer')


def stage(repo, root):
    repo = Path(repo).resolve(strict=True)
    dest = Path(root).resolve(strict=True) / 'Assets'
    if not dest.is_dir() or dest.is_symlink() or (dest.parent / 'Temp/UnityLockfile').exists():
        raise ValueError('Close the dedicated Strands project first.')
    if (dest / sample).exists() or (dest / f'{sample}.meta').exists():
        raise FileExistsError('Use a clean project to stage the sample.')

    def git(*args):
        return subprocess.check_output(['git', '-C', repo, *args])

    if git('rev-parse', 'HEAD').decode().strip() != revision:
        raise ValueError('Expected the pinned Unity animation jobs revision.')
    source = repo / 'Assets'
    objects = {}
    for line in git('ls-tree', '-rz', 'HEAD', '--', 'Assets').split(b'\0'):
        if not line:
            continue
        data, name = line.split(b'\t', 1)
        mode, kind, sha = data.split()
        key = Path(os.fsdecode(name)).relative_to('Assets')
        if mode != b'100644' or kind != b'blob' or '..' in key.parts:
            raise ValueError(str(key))
        f = source / key
        if f.resolve() != f:
            raise ValueError(str(f))
        payload = f.read_bytes()
        if hashlib.sha1(b'blob ' + str(len(payload)).encode() + b'\0' + payload).hexdigest() != sha.decode():
            raise ValueError('Local modifications in ' + str(f))
        objects[key.as_posix()] = payload
    for name in jobs:
        if f'{sample}/Runtime/AnimationJobs/{name}.cs' not in objects:
            raise ValueError(name)
    for name in scenes:
        if f'{sample}/Scenes/{name}.unity' not in objects:
            raise ValueError(name)
    # The sample's selection gate is an Editor input. A stand-alone game
    # has no inspected scene objects. Both players start with none selected.
    original = objects[control]
    using = b'using UnityEditor;'
    query = b'var selectedTransform = Selection.transforms;'
    if original.count(using) != 1 or original.count(query) != 1:
        raise ValueError('Unexpected selection source.')
    objects[control] = original.replace(using, b'').replace(query, b'var selectedTransform = System.Array.Empty<Transform>();')
    for path, payload in objects.items():
        out = dest / path
        out.parent.mkdir(parents=True, exist_ok=True)
        with out.open('xb') as f:
            f.write(payload)
    notice = dest.parent / 'Animation-Jobs-LICENSE.md'
    with notice.open('xb') as f:
        f.write(git('show', revision + ':LICENSE.md'))
    print(len(objects), 'sample assets and metadata,', len(jobs), 'original jobs,', len(scenes), 'scenes')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('Usage: stage-animation-jobs.py <Unity sample repository> <new private Strands project>')
    stage(*sys.argv[1:])
