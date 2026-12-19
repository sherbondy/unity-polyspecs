import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyComposition,verifyKeyLayout} from '../tools/composition.mjs';

for(const [name,verify] of [['IME Input',verifyComposition],['logical key lookup',verifyKeyLayout]]){
    test(name+' binds the signed export, reference program and uninterrupted frame window',()=>{
        const p=verify();
        const bad=edit=>{
            const next=structuredClone(p);
            edit(next,next.comparison);
            assert.throws(()=>verify(next));
        };
        bad(v=>v.errors++);
        bad(v=>v.unity='6000.2.6f2');
        bad(v=>v.packageId+='1');
        bad((_,c)=>c.hardware=true);
        bad((_,c)=>c.run.intervals--);
        bad((_,c)=>c.entries[50][0]++);
        bad((_,c)=>c.entries.splice(47,1));
        bad((_,c)=>c.full.elapsedNs--);
        bad((_,c)=>delete c.sources['Validation/composition.json']);
        if(p.label==='composition'){
            bad((_,c)=>c.frames[4][3]='日本日本');
            bad((_,c)=>c.frames[3][2]='');
            bad((_,c)=>c.frames[0][1]++);
            bad((_,c)=>c.frames.pop());
            bad((_,c)=>c.run.opens++);
            bad((_,c)=>c.sample.script='');
            bad((_,c)=>c.play.skip=0);
        }else{
            bad((_,c)=>c.keys[55][2]='');
            bad((_,c)=>c.keys[22][3]='invalid');
            bad((_,c)=>c.keys[10][6]++);
            bad((_,c)=>c.keys.pop());
            bad((_,c)=>c.events[2][5]+='!');
            bad((_,c)=>c.browse.count--);
        }
    });
}
