// Compare all selected overloads on the finite inputs emitted by NumericOracle.
// A match here measures numerical work. C# dispatch and actual Lens rendering
// are exercised separately in the Play Mode and Simulator samples.
import {polyScene} from './runtime.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cases=JSON.parse(readFileSync('Playground/Builds/Tests/numerics.json','utf8'));
assert(cases.length>7000);
const numericHashes=JSON.parse(readFileSync('Playground/Builds/Tests/numeric-hashes.json','utf8'));
const s=polyScene({v:1,nodes:[],types:{},numerics:true,rotations:true,mathRandom:true,numericText:true,numericHashes,affine:true,values:true},[]);
const rows={},errors=new Map(),ops=new Set();
const tolerance=0.00001;
let maxScaled=0,scalars=0;
function check(value,ref,integral=false){
    if(typeof ref==='number'||['NaN','Infinity','-Infinity'].includes(ref)){
        const n=Number(ref);
        scalars++;
        if(Object.is(n,value))return;
        const scaled=Math.abs(value-n)/Math.max(1,Math.abs(n));
        if(typeof value!=='number'||!(scaled<=tolerance)||(integral&&n!==value))throw Error('expected '+ref+' got '+value);
        maxScaled=Math.max(scaled,maxScaled);
    }else if(ref&&typeof ref==='object'){
        for(const name of Object.keys(ref)){
            if(name.startsWith('$')&&name!=='$type')continue;
            check(value?.[name],ref[name],integral);
        }
    }else if(ref!==value)throw Error('expected '+ref+' got '+value);
}
for(const [type,name,receiver,inputs,out,first,expected,after,writes] of cases){
    const state=rows[type]??={cases:0,matched:0};
    const op=type+'.'+name;
    ops.add(op);
    state.cases++;
    try{
        const args=inputs.slice();
        for(const i of Object.keys(writes))args[i]=s.ref(inputs,+i);
        const result=s.numerics.call(type,name,receiver,args,out,first);
        if(out!=='Void')check(result,expected,/^(?:Bool|bool|u?int|U?Int)/.test(out));
        if(receiver!=null)check(receiver,after,/^(?:Random|u?int|bool)/.test(type));
        for(const [i,x] of Object.entries(writes))check(inputs[i],x);
        state.matched++;
    }catch(e){
        const detail=op+'('+first+') -> '+out;
        if(!errors.has(detail))errors.set(detail,e.message);
    }
}
if(errors.size){
    const counts=Object.values(rows);
    console.error('Matched',counts.reduce((n,x)=>n+x.matched,0),'of',cases.length,'on',ops.size,'member names');
    for(const [key,v] of errors)console.error(key,v);
    process.exitCode=1;
}else{
    const report={cases:cases.length,memberNames:ops.size,scalars,tolerance,maxScaled,byType:rows};
    if(process.argv.includes('--write'))writeFileSync('Validation/numerics.json',JSON.stringify(report,null,2)+'\n');
    console.log(report.cases,report.memberNames,report.scalars,report.maxScaled);
}
