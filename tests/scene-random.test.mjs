import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const rows=JSON.parse(readFileSync('Validation/random-vectors.json')).output;
const m=polyMath();
const scene=()=>polyScene({v:1,nodes:[],sceneRandom:true},[]);
function generator(s){
    return (name,args=[],integer=false)=>s.call('Random',name,null,args,null,integer?'System.Int32':'System.Single');
}
function checkState(random,state){
    const {s0,s1,s2,s3}=random('get_state');
    assert.deepEqual({s0,s1,s2,s3},state);
}
test('InitState and value advance the same four words as Unity, including negative and extreme seeds',()=>{
    const random=generator(scene());
    assert.equal(rows.length,18);
    for(const r of rows){
        random('InitState',[r.seed]);
        checkState(random,r.first);
        const saved=random('get_state');
        for(const input of r.values)assert.equal(random('get_value'),Math.fround(input));
        random('set_state',[saved]);
        checkState(random,r.first);
        saved.s0=0;
        assert.equal(random('get_seed'),r.seed);
    }
});
test('Integer Range handles swapped bounds, zero width and the entire signed range',()=>{
    const random=generator(scene());
    for(const r of rows){
        random('set_seed',[r.seed]);
        const results=[[-6,13],[9,-20],[6,6],[-2147483648,2147483647],[0,2147483647]]
            .map((args,i)=>random(i===1?'RandomRange':'Range',args,true));
        assert.deepEqual(results,r.ints);
        checkState(random,r.final);
    }
});
const params={float:[-2.25,3.75],reverse:[1.75,-4.5],constant:[2.25,2.25],color:[.14,.96,.5,1,.1,1.5,.3,.8]};
for(const {key} of rows[0].probes){
    test('Unity random '+key+' agrees in both value and subsequent stream position',()=>{
        const random=generator(scene());
        for(const r of rows){
            const probe=r.probes.find(p=>p.key===key);
            random('set_state',[r.first]);
            const name=key==='color'||key==='hsv'?'ColorHSV':params[key]?'Range':'get_'+key;
            const raw=random(name,(params[key]||[]).map(Math.fround));
            const result=typeof raw==='number'?[raw]:m.ar(raw);
            const distance=Math.hypot(...result.map((v,i)=>v-Math.fround(probe.value[i])));
            assert(distance<2e-6,JSON.stringify({key,seed:r.seed,distance,result,expected:probe.value}));
            checkState(random,probe.state);
            assert.equal(random('get_seed'),probe.last);
        }
    });
}
