import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {verifyControls} from '../tools/managed-controls.mjs';

for(const id of ['selection','choices','keycaps','ui-selection','ui-choices','ui-keycaps']){
    test(id+' executes original managed UI methods in the signed project',()=>{
        const proof=JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
        const {calls}=verifyControls(id,proof);
        for(const key of Object.keys(calls)){
            const changed=structuredClone(proof);
            delete changed.managed.calls[key];
            assert.throws(()=>verifyControls(id,changed));
        }
        for(const mutation of [{entered:0},{compiled:0},{files:{}},{assembly:'Assembly-CSharp'}])
            assert.throws(()=>verifyControls(id,{...proof,managed:{...proof.managed,...mutation}}));
    });
}
test('standalone bindings and dispatch do not recognize package names',()=>{
    const root='Playground/Packages/com.polyspecs.bridge/Runtime~/';
    for(const file of readdirSync(root).filter(f=>/\.(js|json)$/.test(f))){
        const text=readFileSync(root+file,'utf8');
        assert.doesNotMatch(text,/TMPro\.|TMP_(InputField|Dropdown|Text)|TextMeshPro|RootMotion\.FinalIK|DamageNumbersPro|DG\.Tweening|Cysharp\.Threading/,file);
    }
});
