import test from 'node:test';
import {execFileSync} from 'node:child_process';

function run(body) {
    execFileSync('python3',['-B','-c',String.raw`
import gzip, json, runpy
from pathlib import Path
from tempfile import TemporaryDirectory
compact=runpy.run_path('tools/compact-inventories.py')['compact']
bridge=runpy.run_path('tools/binding-evidence67.py')
def rejects(fn):
    try:
        fn()
    except (ValueError, OSError, EOFError):
        return
    raise AssertionError("Expected refusal")
with TemporaryDirectory() as work:
    root=Path(work).resolve()
    p=root/'Sample'
    (p/'Builds').mkdir(parents=True)
    (p/'Temp').mkdir()
    t=p/'Builds/api-Sample.tsv'
    summary=t.with_suffix('.tsv.json')
    archive=t.with_suffix('.tsv.gz')
    data=('A\tUnityEngine.CoreModule\tversion\r\n'
          'M\tUnityEngine.CoreModule\tUnityEngine\tTransform\tRotate(Single)\r\n').encode('utf-8-sig')
    t.write_bytes(data)
    info=dict(lab='Sample',size=len(data),assemblies=1,compiled=1,sources=1,
              target='StandaloneOSX',unity='6000.7.1f1')
    summary.write_text(json.dumps(info))
    scope=lambda:bridge['module_scope']({'Sample':p})
    inventory=lambda:bridge['audit']['inventory'](['Sample'],root)
    pack=lambda:compact(root,'Sample',True)
${body.trimEnd().split('\n').map(line=>'    '+line).join('\n')}`],{stdio:'pipe'});
}

test('Closed validation projects keep the same public declarations after compression',()=>{
    run(`
before,modules=inventory(),scope()
assert before[0] and modules=={'UnityEngine.CoreModule':{'Transform::Rotate(Single)'}}
assert compact(root,'Sample')==len(data) and t.exists() and not archive.exists()
pack()
assert not t.exists() and gzip.decompress(archive.read_bytes())==data
assert inventory()==before and modules==scope()
t.write_bytes(data)
pack()
assert not t.exists() and inventory()==before
archive.write_bytes(archive.read_bytes()[:-2])
rejects(scope)
rejects(inventory)
`);
});

test('Incomplete files, links, an open Editor or a conflicting archive preserve the source',()=>{
    run(`
lock=p/'Temp/UnityLockfile'
lock.touch()
rejects(pack)
lock.unlink()
rejects(lambda: compact(root,'../Sample',True))
t.write_bytes(data[:-1])
rejects(pack)
rejects(scope)
t.write_bytes(data)
archive.symlink_to(summary)
rejects(pack)
archive.unlink()
archive.write_bytes(gzip.compress(b'different'))
rejects(pack)
assert t.read_bytes()==data and gzip.decompress(archive.read_bytes())==b'different'
archive.unlink()
t.rename(p/'raw')
t.symlink_to(p/'raw')
rejects(pack)
assert not archive.exists() and (p/'raw').read_bytes()==data
`);
});
