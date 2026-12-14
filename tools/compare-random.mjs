import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {polyScene} from './runtime.mjs';

const cases=JSON.parse(readFileSync('Playground/Builds/Tests/random.json','utf8'));
const s=polyScene({v:1,nodes:[],types:{},numerics:true,mathRandom:true},[]);
const call=(name,x,args,out)=>s.numerics.call('Random',name,x,args,out,'');
const comparisons={integers:0,floats:0,doubles:0,orientations:0};
const maximum={floats:0,doubles:0,orientations:0};
const failures=new Map();
let draws=0;
for(const [source,key,initial,steps] of cases){
    const rng=call(source,null,[key],'Random');
    assert.equal(rng.state,initial,source+' seed '+key);
    for(const [name,out,args,expected,after] of steps){
        const result=call(name,rng,args,out);
        assert.equal(rng.state,after,name+' state after stream '+key);
        const band=name.endsWith('Direction')||out==='quaternion'?'orientations':
            name.startsWith('NextFloat')?'floats':name.startsWith('NextDouble')?'doubles':'integers';
        const tolerance=band==='orientations'?3e-7:band==='doubles'?5e-15:0;
        const walk=(a,b)=>{
            if(typeof b==='object'){
                for(const k of Object.keys(b))walk(a[k],b[k]);
                return;
            }
            comparisons[band]++;
            // Json.NET emits the shortest round-trip decimal for Single.
            const value=band==='floats'?Math.fround(b):b;
            const delta=Math.abs(a-value);
            if(band!=='integers')maximum[band]=Math.max(maximum[band],delta);
            if(!(delta<=tolerance)&&!failures.has(name))failures.set(name,{key,args,a,value,delta});
        };
        walk(result,expected);
        draws++;
    }
}
console.log({draws,comparisons,maximum});
if(failures.size){
    for(const [key,v] of failures)console.error(key,JSON.stringify(v));
    process.exitCode=1;
}else if(process.argv.includes('--write')){
    const report={streams:cases.length,overloads:cases[0][3].length,draws,matchedStates:draws+cases.length,comparisons,maximum};
    writeFileSync('Validation/random.json',JSON.stringify(report,null,2)+'\n');
}
