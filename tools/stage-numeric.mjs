// Run from the repository root with Unity closed. This only touches
// generated inputs inside the private Courier validation project.
import assert from 'node:assert/strict';
import {mkdirSync,existsSync,writeFileSync,readFileSync,realpathSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {join,resolve} from 'node:path';
import {compass} from './compass-measures.mjs';
import {lattice} from './lattice-measures.mjs';

const target=resolve('.work/Unity67/Courier');
assert.equal(realpathSync(target),target);
assert(!existsSync(join(target,'Temp/UnityLockfile')),'Close Courier in Unity first');
assert.match(readFileSync(join(target,'ProjectSettings/ProjectVersion.txt'),'utf8'),/6000\.7\.1f1/);
const copy=name=>readFileSync(new URL('../Validation/'+name,import.meta.url),'utf8');
// Reuse exactly the same 3,648 near-collinear inputs across Unity versions.
// The reference file generated for the player contains no expected answers.
function rotationInputs(){
    const file=readFileSync(resolve('Validation/rotation-arcs.json.gz'));
    assert.equal(createHash('sha256').update(file).digest('hex'),'26c43372f89e171f60cd9c8813d510d4beb2adcc3c937025faf2bfbba09758f2');
    const {values}=JSON.parse(gunzipSync(file,{maxOutputLength:4000000}));
    assert.equal(values.length,3648);
    const buffer=Buffer.alloc(3648*14*4);
    let offset=0;
    for(const {a,b,s,t} of values){
        assert.deepEqual([a.length,b.length,s.length,t.length],[3,3,4,4]);
        for(const v of [...a,...b,...s,...t]){
            assert(Number.isFinite(v));
            offset=buffer.writeFloatLE(v,offset);
        }
    }
    assert.equal(offset,buffer.length);
    return buffer;
}
const inputs={
    'Inputs/rotations.input':rotationInputs(),
    'Assets/Numeric/LinearCases.cs':lattice.src,
    'Assets/Numeric/SpatialValues.cs':compass.src,
    'Assets/Numeric/LatticeTrial.cs':copy('Runtime/LatticeTrial.cs'),
    'Assets/Numeric/CompassTrial.cs':copy('Runtime/CompassTrial.cs'),
    'Assets/Numeric/NumericCapture.cs':copy('Runtime/NumericCapture.cs'),
    'Assets/Numeric/Numeric.asmdef':copy('Fixtures/Numeric.asmdef'),
    'AgentScripts/NumericExport.cs':copy('Editor/NumericExport.cs'),
    'Inputs/NumericTrace.js':copy('Interop/NumericPairs.js'),
};
for(const folder of ['Assets','Assets/Numeric','AgentScripts','Inputs']){
    const dir=join(target,folder);
    if(!existsSync(dir))mkdirSync(dir);
    assert.equal(realpathSync(dir),dir);
}
for(const [path,value] of Object.entries(inputs)){
    const file=join(target,path);
    const stat=lstatSync(file,{throwIfNoEntry:false});
    if(stat){
        assert(stat.isFile()&&stat.nlink===1,path);
        if(readFileSync(file).equals(Buffer.from(value)))continue;
        assert(process.argv.includes('--refresh'),'Changed validation file '+path+'. Use --refresh to replace generated inputs.');
    }
    writeFileSync(file,value,{flag:stat?'w':'wx'});
}
console.log('Generated '+lattice.pages.flat().length+' Mathematics and '+compass.pages.flat().length+' engine calls.');
