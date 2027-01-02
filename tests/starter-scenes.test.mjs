import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Arcade exports retain XR overlays on beams, reticles and skeletons without shader fallback',()=>{
    const fields=new Map([
        ['PolySpecs.XR.SpecsPointerVisual',['idle','hover','pressed','rayIdle','rayHover','rayPressed']],
        ['PolySpecs.XR.SpecsHandVisual',['measured','inferred']]
    ]);
    const read=p=>JSON.parse(readFileSync(p,'utf8'));
    let scenes=0;
    for(const {slug,issues} of read('Validation/arcade.json')){
        assert(!issues.some(issue=>issue.code==='PS171'),slug+' has a fallback material');
        const {nodes}=read('Examples/'+slug+'/scene.json');
        const rigs=nodes.flatMap(n=>n.scripts||[]).filter(s=>fields.has(s.type));
        if(!rigs.length)continue;
        scenes++;
        assert(rigs.length>=2,slug);
        for(const rig of rigs)for(const key of fields.get(rig.type)){
            const mat=rig.fields[key]?.$material;
            const label=slug+' '+rig.type+'.'+key;
            assert.equal(mat?.overlay,true,label);
            assert.equal(mat.transparent,true,label);
            assert.equal(mat.lit,false,label);
            assert.equal(mat.meshShader,undefined,label);
        }
    }
    assert.equal(scenes,18);
});

test('the starter contains every enabled Arcade scene once under its own Unity GUID',()=>{
    execFileSync('python3',['-B','-c',String.raw`
import json, re, sys
sys.path.insert(0, 'tools')
from starter import scan, SAMPLES, validate_scenes, INDEX

files, groups = scan()
assert groups == json.loads(INDEX.read_bytes())
assert len(SAMPLES) == 22
key = 'ProjectSettings/EditorBuildSettings.asset'
settings = files[key]
rows = re.findall(rb'  - enabled: 1\n    path: [^\n]+\n    guid: [a-f0-9]{32}\n', settings)
assert len(rows) == len(SAMPLES)
def refuse(contents):
    try:
        validate_scenes(contents, SAMPLES)
    except ValueError:
        return
    raise AssertionError('Accepted an inconsistent starter')
def change(old, new):
    refuse({**files, key: settings.replace(old, new, 1)})

change(rows[-1], b'')
change(rows[1], rows[1].replace(b'enabled: 1', b'enabled: 0'))
change(rows[1], rows[0])
change(rows[-1], rows[-1]+rows[-1])
change(rows[-1], rows[-1].replace(b'guid: ', b'guid: 0'))
change(rows[0]+rows[1], rows[1]+rows[0])
path = rows[-1].split(b'path: ')[1].splitlines()[0].decode()
second = rows[0].split(b'path: ')[1].splitlines()[0].decode()
refuse({**files, path + '.meta':files[second + '.meta']})
refuse({k:v for k,v in files.items() if k != path})
`]);
});

test('the Arcade starter omits CLI dependencies and resolves shared packages at the right depth',()=>{
    execFileSync('python3',['-B','-c',String.raw`
import json, sys
sys.path.insert(0, 'tools')
from starter import scan, starter_packages
original, _ = scan()
files = original.copy()
paths = ['Packages/manifest.json', 'Packages/packages-lock.json']
cli = 'com.unity.pipeline'
def graph(source):
    return [json.loads(source[p])['dependencies'] for p in paths]
starter_packages(files)
before, lock = graph(original)
after, installed = graph(files)
assert cli not in after and cli not in installed
assert after == {k:v for k,v in before.items() if k != cli}
assert installed.keys() == lock.keys() - {cli}
assert files.keys() == original.keys() and all(files[k] == v for k,v in original.items() if k not in paths)
for key, pkg in installed.items():
    assert {**lock[key], 'depth':pkg['depth']} == pkg
    assert {dep for dep in pkg['dependencies']} <= installed.keys()
    if key in after or pkg['source'] == 'embedded':
        assert pkg['depth'] == 0
    else:
        assert pkg['depth'] == 1 + min(p['depth'] for p in installed.values() if key in p['dependencies'])
second = files.copy()
starter_packages(second)
assert files == second
def reject(edit):
    data = json.loads(original[paths[1]])
    edit(data['dependencies'])
    copy = {**original, paths[1]:json.dumps(data).encode()}
    try: starter_packages(copy)
    except ValueError: return
    raise AssertionError('Accepted an inconsistent package graph')
reject(lambda d:d[cli].update(version='0.0.0'))
reject(lambda d:d['com.polyspecs.bridge']['dependencies'].update({cli:'1.1.0'}))
reject(lambda d:d['com.unity.collections'].update(depth=99))
reject(lambda d:d.pop('com.unity.nuget.mono-cecil'))
`]);
});

test('the direct verification script uses the two published checks and refuses existing Editor files',()=>{
    execFileSync('python3',['-B','-c',String.raw`
from pathlib import Path
from tempfile import TemporaryDirectory
import runpy
module = runpy.run_path('tools/verify-arcade.py')
with TemporaryDirectory() as parent:
    root = Path(parent).resolve() / 'PolySpecsArcade'
    (root/'Packages').mkdir(parents=True)
    (root/'Assets/PolySpecs Arcade').mkdir(parents=True)
    for name in ('manifest.json','packages-lock.json'):
        (root/'Packages'/name).write_text('{"dependencies":{}}')
    lock = root/'Temp/UnityLockfile'
    lock.parent.mkdir()
    lock.touch()
    def refuse():
        try: module['prepare'](root)
        except ValueError: return
        raise AssertionError('Modified occupied starter')
    refuse()
    lock.unlink()
    module['prepare'](root)
    file = root/'Assets/Editor/VerifyPolySpecsStarter.cs'
    code = file.read_text()
    for name in ('CheckStarter','BuildArcade'):
        script = Path('Validation/Editor',name+'.cs').read_text()
        assert code.count(script[script.index('\nif('):].strip())==1
    assert code.count('using BuildOptions=')==1 and 'public static void Export()' in code
    refuse()
    assert file.read_text()==code
`]);
});
