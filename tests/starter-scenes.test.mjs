import test from 'node:test';
import {execFileSync} from 'node:child_process';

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
