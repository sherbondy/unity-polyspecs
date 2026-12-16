import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const record=JSON.parse(readFileSync('Validation/package-imports.json','utf8'));
const sha=/^[0-9a-f]{64}$/;
const roots=['DOTween','Damage Numbers Pro','Final IK','TextMesh Pro','UniTask'];

test('all five upstream libraries have reproducible source inventories',()=>{
    const h=createHash('sha256');
    for(const path of ['tools/package-imports.py','tools/verify-sample-import.py'])h.update(readFileSync(path));
    assert.equal(record.verifier,h.digest('hex'));
    assert.deepEqual(Object.keys(record.packages).sort(),roots);
    const p=record.packages;
    assert.equal(p.UniTask.commit,'73a63b7f672b88f7e9992f6917eb458a8cbb6fa9');
    assert.match(p.UniTask.treeSha256,sha);
    assert.equal(p.UniTask.files,357);
    assert.equal(p.UniTask.scripts,156);
    const tmp=p['TextMesh Pro'].package;
    assert.match(tmp.treeSha256,sha);
    assert.deepEqual([tmp.files,tmp.runtimeScripts,tmp.editorScripts],[242,61,55]);
    const expected=[
        ['DOTween',23,{'.cs':8,'.dll':3},{}],
        ['Final IK',509,{'.cs':253,'.unity':65,'.prefab':5},{}],
        ['Damage Numbers Pro',256,{'.cs':41,'.asmdef':1,'.unity':6,'.prefab':62},{'.mat':7}],
        ['TextMesh Pro',173,{'.cs':34,'.unity':31,'.prefab':3},{'.mat':4,'.asset':4}]
    ];
    const identities=new Set();
    let scripts=p.UniTask.scripts+tmp.runtimeScripts+tmp.editorScripts;
    for(const [name,n,files,diff] of expected){
        const r=p[name];
        assert.equal(r.files,n);
        assert.match(r.importedSha256,sha);
        assert.equal(r.archives.length,name==='TextMesh Pro'?2:1);
        for(const hash of r.archives){
            assert.match(hash,sha);
            assert(!identities.has(hash));
            identities.add(hash);
        }
        assert.deepEqual(r.matched,files);
        assert.deepEqual(r.changed,diff);
        assert.equal(r.exact+Object.values(r.changed).reduce((a,b)=>a+b,0),n);
        scripts+=files['.cs'];
    }
    assert.equal(scripts,608);
    assert.doesNotMatch(JSON.stringify(record),/\/Users\/|Assets\/|\.unitypackage|\.work\//);
});
