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

test('R2 camera offsets follow the frame across views without changing gameplay randomness',()=>{
    const s=scene(),random=generator(s);
    random('InitState',[123456789]);
    const before=random('get_state');
    const offsets=frame=>{
        s.time.frameCount=frame;
        const a={raw:{obscurance:{blue:true,r2:true}}},b={raw:{obscurance:{blue:true,r2:true}}};
        s.cameras.obscurance(a);
        s.cameras.obscurance(b);
        assert.deepEqual(a.ao,b.ao);
        assert.notEqual(a.ao,b.ao);
        const first=a.ao;
        s.cameras.obscurance(a);
        assert.deepEqual(a.ao,first);
        return [a.ao.x,a.ao.y];
    };
    // URP 17.7 uses the low 32 fractional bits, rounded down for both steps.
    const plastic=1.324717957244746;
    const phase=(n,k)=>Math.fround(Number((BigInt(n)+1n)*BigInt(Math.trunc(2**32/plastic**k))&0xffffffffn)/2**32);
    for(const frame of [0,1,2,255,9381,1048576,2147483647,-2147483648])
        assert.deepEqual(offsets(frame),[phase(frame,1),phase(frame,2)]);
    assert.deepEqual(random('get_state'),before);
});

test('camera switches preserve older URP draws and drop offsets on renderers without occlusion',()=>{
    const s=scene(),random=generator(s),other=generator(scene());
    random('InitState',[42]);
    other('InitState',[42]);
    const view={raw:{obscurance:{blue:true}}};
    for(let render=0;render<3;render++){
        s.cameras.obscurance(view);
        assert.equal(view.ao.x,other('get_value'));
        assert.equal(view.ao.y,other('get_value'));
    }
    view.raw.obscurance={blue:false};
    s.cameras.obscurance(view);
    assert.equal(view.ao.x,0);
    assert.equal(view.ao.y,0);
    delete view.raw.obscurance;
    s.cameras.obscurance(view);
    assert.equal(view.ao,null);
    assert.deepEqual(random('get_state'),other('get_state'));
});
