// Compare a signed trial's companion Simulator project, the local JS replay
// and Unity's BakeMesh output in the same space and UV corner order.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {play,root} from './runtime.mjs';

const dir=root+'Validation/Fixtures/sheets/';
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const ref=json(dir+'reference.json');
export const names=['View','Floor','Upright','Trail','Free','Rotate'];
const poses=48;
const rows=6*poses;
const check=points=>{
    assert.equal(points.length,rows);
    assert.equal(ref.length,rows);
    return names.map((name,i)=>{
        let worst=0,pose=0;
        for(let k=0;k<poses;k++){
            const j=i*poses+k;
            assert.equal(ref[j].name,name);
            const a=points[j],b=ref[j].points;
            assert.equal(a.length,12);
            assert.equal(b.length,12);
            for(let c=0;c<12;c++){
                const d=Math.abs(a[c]-b[c]);
                assert(Number.isFinite(a[c])&&Number.isFinite(b[c])&&d<1e-6,`${name} pose ${k}, coordinate ${c}, error ${d} m`);
                if(d>worst){worst=d;pose=k}
            }
        }
        return {name,pose,maximumMicrometers:Number((worst*1e6).toFixed(4))};
    });
};

export function captureSheets(lines,proof){
    assert.equal(proof.packageId,'dev.polyspecs.tests.sheets');
    assert.equal(proof.errors,0);
    assert(proof.signatureVerified);
    assert(proof.checkpoints.includes('Six billboard settings, 288 bakes and 3456 coordinates PASS'));
    const points=Array(rows);
    const captures=lines.filter(line=>line.startsWith('Quad '));
    assert.equal(captures.length,poses);
    for(const [t,line] of captures.entries()){
        const [,step,block]=/^Quad (\d+) ([\d,]+)$/.exec(line)||[];
        assert.equal(Number(step),t);
        const data=block.split(',').map(Number);
        assert.equal(data.length,72);
        assert(data.every(x=>(x>>>0)===x));
        const corners=new Float32Array(Uint32Array.from(data).buffer);
        for(let i=0;i<6;i++)points[i*poses+t]=Array.from(corners.subarray(12*i,12*i+12));
    }
    const perMode=check(points);
    writeFileSync(dir+'simulator.json',JSON.stringify({scriptSha256:proof.scriptSha256,perMode,points})+'\n');
}

export function recordedSheets(){
    const capture=json(dir+'simulator.json');
    const proof=json(root+'Validation/simulator/sheets.json');
    assert.equal(capture.scriptSha256,proof.scriptSha256);
    assert.equal(proof.errors,0);
    assert(proof.signatureVerified&&proof.checkpoints.some(k=>k.includes('3456 coordinates PASS')));
    assert.deepEqual(capture.perMode,check(capture.points));
    return {unity:ref.map(x=>x.points),simulator:capture.points,perMode:capture.perMode};
}

export function replaySheets(hz=60){
    const a=play('../Validation/Fixtures/sheets');
    const points=Array(rows);
    for(let k=0;k<poses;k++){
        a.tick(1,1/hz);
        assert.equal(a.script('SheetProbe').step,k+1);
        for(let i=0;i<6;i++){
            const n=a.state.find(names[i]);
            const groups=a.state.particles.geometry(n);
            assert.equal(groups.size,1);
            const {vertices,indices}=groups.values().next().value;
            assert.equal(vertices.length,48);
            assert.equal(indices.length,6);
            const corners=Array(12);
            for(let j=0;j<48;j+=12){
                const index=(vertices[j+6]>.5?1:0)+(vertices[j+7]>.5?2:0);
                for(let c=0;c<3;c++)corners[index*3+c]=vertices[j+c]*(c===2?-1:1);
            }
            points[i*poses+k]=corners;
        }
    }
    assert.deepEqual(a.logs,[]);
    return {points,perMode:check(points)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const r=recordedSheets(),p=replaySheets();
    console.table(r.perMode.map(({name,maximumMicrometers},i)=>({
        mode:name,simulatorUM:maximumMicrometers,portableUM:p.perMode[i].maximumMicrometers
    })));
}
