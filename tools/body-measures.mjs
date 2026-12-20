// Assemble only the geometry observer's rows. Fail on truncation, mixed
// solvers, unexpected loads, duplicate chunks and non-finite measurements.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,dirname,basename} from 'node:path';
import {createHash} from 'node:crypto';
export const end='Bodies | 54 scenes, 5400 steps PASS';
export function bodies(lines,kind){
    assert(['script','native'].includes(kind));
    assert.equal(lines.filter(l=>l===end).length,1);
    const rows=[];
    let parts=[],count=0;
    for(const line of lines){
        if(!line.startsWith('Body data '))continue;
        const [,index,k,n,row]=/^Body data (\d+) (\d+)\/(\d+) (.*)$/.exec(line);
        assert.equal(Number(index),rows.length);
        assert.equal(Number(k),parts.length);
        if(!parts.length)count=Number(n);
        assert(Number(n)===count&&count>0&&count<=128&&row.length<=1700);
        parts.push(row);
        if(parts.length<count)continue;
        const rec=JSON.parse(parts.join(''));
        parts=[];
        assert.match(rec.name,/^[A-Za-z0-9_ ()-]+$/);
        assert.equal(rec[kind],100,rec.name);
        assert.equal(rec[kind==='native'?'script':'native'],0,rec.name);
        assert(rec.moving.every(b=>typeof b==='boolean')&&rec.moving.some(Boolean));
        assert.equal(rec.frames.length,12);
        for(const values of rec.frames){
            assert.equal(values.length,rec.moving.length);
            for(const pose of values)assert(pose.length===3&&pose.every(Number.isFinite));
        }
        rows.push(rec);
    }
    assert(!parts.length);
    assert.equal(rows.length,54);
    assert.equal(new Set(rows.map(r=>r.name)).size,54);
    return rows;
}
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function captureBodies(lines,proof,folder){
    const path=dirname(folder),root=dirname(path);
    const kind=proof.label.slice('bodies-'.length);
    assert.equal(proof.packageId,'dev.polyspecs.tests.bodies'+kind);
    assert.equal(dirname(root),resolve('.work/Unity67/Mechanisms/Builds'));
    assert.equal(realpathSync(path),path);
    assert.match(basename(root),/^Bodies-[a-f0-9]{32}$/);
    assert.equal(basename(path),proof.label);
    const source=readFileSync('Validation/Interop/BodyTrace.js','utf8').trim();
    assert(readFileSync(resolve(folder,'Assets/Bridge.js'),'utf8').includes(source));
    const rows=bodies(lines,kind);
    const data=JSON.stringify(rows);
    const doc=JSON.parse(readFileSync(resolve(path,'scene.json')));
    const r=JSON.parse(readFileSync(resolve(path,'report.json')));
    assert.deepEqual(rows.map(r=>r.name),doc.scenes.map(e=>e.name));
    assert.equal(r.sceneRankedPhysics,1134);
    assert(!r.playerPrepared&&!r.playerRankedPhysics);
    assert.equal(proof.scripts,0);
    assert.equal(proof.methods,0);
    assert.equal(!!proof.nativeBytes,kind==='native');
    proof.comparison={scenes:rows.length,ranked:r.sceneRankedPhysics,steps:rows.reduce((a,r)=>a+r[kind],0),kind,
        samplesSha256:digest(data),observerSha256:digest(source)};
    writeFileSync(resolve(path,'captured.json'),data+'\n');
}
