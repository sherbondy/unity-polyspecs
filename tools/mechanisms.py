"""Stage only pinned serialized physics examples in a disposable Unity project.

The default comparison imports only serialized data. The separate --scripts
lab includes a reviewed tree of example behaviours at an immutable pin.
Neither lab installs vendor packages, textures, plugins, audio or settings.
Keep both projects and all of their captures under .work.
"""
from pathlib import Path
import argparse
import hashlib
import re
import shutil
from upstream import ROOT, PINS, location, git

REPO = 'Unity-Technologies/PhysicsExamples2D'
SCRIPT_TREE = 'e0ab1bdd3f59fdac83ec07a3aceaa5adaf0e8325'
SCRIPTS = re.compile(r'Scripts/(Generic|SceneSpecific)/[a-zA-Z0-9_]+\.cs(?:\.meta)?$')
PREFIX = 'OldPhysics2D/Assets/'
DATA = re.compile(r'(?:Scenes/(?:[^/]+/)+[^/]+\.unity|Prefabs/[^/]+/[^/]+\.prefab|(?:[^/]+/)*[^/]+\.physicsMaterial2D)(?:\.meta)?$')

def stage(scripts=False, unity67=False):
    lab = ROOT / '.work'
    if unity67:
        lab = lab / 'Unity67'
    target_root = lab / ('Dynamics' if scripts else 'Mechanisms')
    if lab.resolve() != lab or target_root.resolve() != target_root:
        raise ValueError('Use a private directory without symlinks.')
    source = location(REPO)
    pin = PINS[REPO]
    if git(source,'rev-parse','HEAD') != pin or git(source,'remote','get-url','origin')!='https://github.com/'+REPO+'.git':
        raise ValueError('Check the immutable upstream pin before staging data.')
    if scripts and git(source,'rev-parse',pin+':'+PREFIX+'Scripts')!=SCRIPT_TREE:
        raise ValueError('Review the source tree before changing the example behaviour pin.')
    staging=target_root/'AgentScripts'/'source-pin.txt'
    if target_root.exists() and (not staging.is_file() or staging.read_text()!=pin or (target_root/'Library').exists()):
        raise ValueError('Use a fresh disposable project. Keep existing local captures.')
    listing = git(source,'ls-tree','-r',pin,'--',PREFIX)
    entries = {}
    for row in listing.splitlines():
        info,path = row.split('\t',1)
        rel = path.removeprefix(PREFIX)
        if not DATA.fullmatch(rel) and not (scripts and SCRIPTS.fullmatch(rel)): continue
        if not info.startswith('100644 blob ') or '..' in Path(rel).parts or '\\' in rel or not path.startswith(PREFIX):
            raise ValueError(path)
        entries[rel] = info.split()[-1]
    if not entries or any(k+'.meta' not in entries for k in entries if not k.endswith('.meta')):
        raise ValueError('Incomplete fixture closure')
    git(source,'sparse-checkout','add','--stdin',data=''.join('/'+PREFIX+k+'\n' for k in entries))
    for rel,oid in entries.items():
        path=source/PREFIX/rel
        if not path.resolve().is_relative_to(source.resolve()) or path.is_symlink() or path.stat().st_size>32*1024*1024:
            raise ValueError(path)
        content=path.read_bytes()
        if hashlib.sha1(b'blob %d\0'%len(content)+content).hexdigest()!=oid:
            raise ValueError('Modified input '+rel)
        if not rel.endswith(('.meta','.cs')) and not content.startswith(b'%YAML'):
            raise ValueError('Expected text serialization '+rel)
    if not target_root.exists():
        target_root.mkdir(parents=True)
        for part in ['Packages','ProjectSettings']:
            shutil.copytree(ROOT/'Playground'/part,target_root/part)
    for rel in entries:
        target=target_root/'Assets'/'Bench'/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        if target.exists():
            if target.read_bytes()!=(source/PREFIX/rel).read_bytes():raise ValueError('Existing fixture changed')
        else:shutil.copyfile(source/PREFIX/rel,target)
    (target_root/'AgentScripts').mkdir(exist_ok=True)
    (target_root/'AgentScripts'/'source-pin.txt').write_text(pin)
    shutil.copyfile(source/'LICENSE.md',target_root/'upstream-license.md')
    print('Staged',len(entries)//2,'data files at',pin)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scripts', action='store_true',help='Use the reviewed physics behaviours in a separate test project.')
    parser.add_argument('--unity67', action='store_true',help='Keep these projects under .work/Unity67, separate from previous captures.')
    args=parser.parse_args()
    stage(args.scripts, args.unity67)
