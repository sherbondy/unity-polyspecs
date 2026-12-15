// Regenerate with Unity's LookAtStudy output in a private test project.
// Only aggregate errors and the compact angular transfer function are public.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const file='Playground/Packages/com.polyspecs.bridge/Runtime~/gaze.js';
const report='Validation/gaze-profile.json';
const read=name=>readFileSync(name,'utf8');
const hash=text=>createHash('sha256').update(text).digest('hex');
const header=()=>{
    const code=read(file);
    const run=runInNewContext(code+'\npolyGazeLimit');
    for(let i=0;i<=180;i++){
        const a=i*Math.PI/180;
        assert.equal(run(a,0),a);
        assert.equal(run(a,1),0);
        for(let j=0;j<=100;j++){
            const angle=run(a,j/100);
            assert(angle>=0&&angle<=a);
            if(i<=(100-j)*1.8-1e-6)assert.equal(angle,a);
        }
    }
    return {run,signature:hash(code+read('Validation/Editor/LookAtStudy.cs')+read('Validation/Packages/Runtime/GazeSample.cs'))};
};
if(process.argv.includes('--record')){
    const {unity,points,orthogonal}=JSON.parse(read('.work/CompatLab/Builds/gaze-profile.json'));
    assert.equal(points.length,129*129+5000);
    const rows=[];
    for(let i=0;i<=32;i++){
        const row=[];
        for(let j=0;j<=32;j++)row.push(Math.round(points[i*4*129+4*j][2]*100));
        rows.push('    '+row.join(','));
    }
    const source=read(file).replace(/const polyGazeProfile=\[[\s\S]*?\];/,
        'const polyGazeProfile=[\n'+rows.join(',\n')+'\n];');
    writeFileSync(file,source);
    const {run,signature}=header();
    const errors=points.slice(129*129).map(([a,weight,expected])=>({
        a,weight,error:Math.abs(expected-run(a*Math.PI/180,weight)*180/Math.PI)
    }));
    function stats(results){
        const sorted=results.map(x=>x.error).sort((a,b)=>a-b);
        return {count:results.length,withinQuarterDegree:sorted.filter(x=>x<=.25).length,
            median:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],max:sorted.at(-1)};
    }
    assert.equal(orthogonal.length,5000);
    const variation=points.slice(129*129).map(([a,weight,expected],i)=>({a,weight,error:Math.abs(expected-orthogonal[i])}));
    const data={unity,signature,grid:33*33,random:stats(errors),
        perpendicularUnitySweep:stats(variation),perpendicularBelow179:stats(variation.filter(x=>x.a<179)),
        below179:stats(errors.filter(x=>x.a<179)),below170:stats(errors.filter(x=>x.a<170)),
        rearSector:stats(errors.filter(x=>x.a>=170))};
    writeFileSync(report,JSON.stringify(data,null,2)+'\n');
}
const {signature}=header(),data=JSON.parse(read(report));
assert.equal(data.signature,signature);
assert.equal(data.random.count,5000);
assert.equal(data.below170.count+data.rearSector.count,5000);
assert.equal(data.below170.withinQuarterDegree+data.rearSector.withinQuarterDegree,data.random.withinQuarterDegree);
assert.equal(data.below170.withinQuarterDegree,data.below170.count);
assert.equal(data.perpendicularUnitySweep.count,5000);
console.log(data.random,data.below179);
