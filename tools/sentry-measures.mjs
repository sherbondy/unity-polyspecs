// Pair independent Unity and Lens runs at a fixed simulation delta.
// Compare the original game's own input events before comparing outcomes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';

const frames=360,stride=19*4,size=stride*frames;
const samplesSize=size*2+frames*4;
const revision='46df271368d79a64e064713efb2cbabbe97697f4';
const sources='433bfa615567942bf4a97c87c7cac94ca27d92717de8aadd3c4ab4a86895dfd6';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const id='dev.polyspecs.tests.sentry';

export function readSentry(lines){
    let done=false,at=0,dt=0;
    const bytes=Buffer.alloc(size+4*frames);
    for(const line of lines){
        if(!line.startsWith('Sentry '))continue;
        assert(!done,'Repeated capture');
        if(line.startsWith('Sentry data ')){
            const batch=JSON.parse(line.slice('Sentry data '.length));
            assert.equal(batch.length,2);
            assert.equal(dt,0);
            for(const row of batch){
                assert.equal(row.length,19);
                assert.equal(row[0],at+1);
                assert(at<frames);
                for(let i=0;i<19;i++){
                    assert(Number.isFinite(row[i]));
                    const pos=at*stride+4*i;
                    if(i<10){
                        assert(Number.isInteger(row[i]));
                        bytes.writeInt32LE(row[i],pos);
                    }else bytes.writeFloatLE(row[i],pos);
                }
                ++at;
            }
        }else if(line.startsWith('Sentry intervals ')){
            assert.equal(at,frames);
            const [,index,list]=line.match(/^Sentry intervals (\d+) (\[.*\])$/);
            assert.equal(+index,dt);
            const values=JSON.parse(list);
            assert.equal(values.length,Math.min(48,frames-dt));
            for(const t of values){
                assert(Number.isInteger(t)&&t>0&&dt<frames);
                bytes.writeUInt32LE(t,size+4*dt++);
            }
        }else{
            assert.equal(line,'Sentry | 360 controller samples');
            assert.equal(at,frames);
            assert.equal(dt,frames);
            done=true;
        }
    }
    assert(done,'Incomplete capture');
    return bytes;
}

export function decodeSentry(buffer){
    assert.equal(buffer.length,size);
    return Array.from({length:frames},(_,f)=>{
        const row=Array.from({length:19},(_,i)=>i<10?
            buffer.readInt32LE(f*stride+4*i):buffer.readFloatLE(f*stride+4*i));
        assert.equal(row[0],f+1);
        assert(row.every(Number.isFinite));
        const [frame,state,moves,down,up,enemies,shots,onMesh,menu,wave,health]=row;
        return {frame,state,moves,down,up,enemies,shots,onMesh,menu,wave,health,
            position:row.slice(11,14),axis:row.slice(14,16),muzzle:row.slice(16)};
    });
}

const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function summarize(records){
    const last=records.at(-1);
    let travel=0;
    const transitions=[],shots=[];
    for(let i=0;i<records.length;i++){
        const p=records[i],prev=records[i-1];
        if(i)travel+=distance(prev.position,p.position);
        if(!i||p.state!==prev.state)transitions.push([p.frame,p.state]);
        if(p.shots>(prev?.shots??0))shots.push(p.frame);
    }
    const first=k=>records.find(t=>t[k]>0)?.frame??null;
    return {moves:last.moves,down:last.down,up:last.up,shots:last.shots,transitions,travel,
        firstEnemy:first('enemies'),firstWave:first('wave'),enemies:Math.max(...records.map(x=>x.enemies)),
        health:last.health,onMesh:records.filter(x=>x.onMesh).length,shotFrames:shots};
}

export function compareSentry(data){
    assert.equal(data.length,samplesSize);
    const a=decodeSentry(data.subarray(0,size)),b=decodeSentry(data.subarray(size,2*size));
    const player=summarize(a),simulator=summarize(b);
    let position=0,axis=0,muzzle=0;
    const times=[],diff={};
    for(let i=0;i<frames;i++){
        const p=a[i],q=b[i],us=data.readUInt32LE(2*size+i*4);
        assert(us>0);
        times.push(us);
        const expected=[+(p.frame>=12),+(p.frame>=146)+(p.frame>=244),+(p.frame>=208)+(p.frame>=306)];
        const aim=p.frame<146?[0,0]:p.frame<244?[.8,.6]:[-.6,.8];
        for(const rec of [p,q]){
            assert.deepEqual([rec.moves,rec.down,rec.up],expected,'Input events at '+rec.frame);
            axis=Math.max(axis,distance(rec.axis,aim));
        }
        for(const key of ['state','onMesh','menu','wave','enemies','shots','health'])
            if(p[key]!==q[key])diff[key]=(diff[key]||0)+1;
        position=Math.max(position,distance(p.position,q.position));
        muzzle=Math.max(muzzle,distance(p.muzzle,q.muzzle));
    }
    times.sort((a,b)=>a-b);
    const fps=frames*1e6/times.reduce((n,t)=>n+t,0);
    return {frames,moves:simulator.moves,shots:simulator.shots,axis,position,muzzle,diff,player,simulator,
        fps,p95:times[Math.ceil(.95*frames)-1]/1e3,late:times.filter(t=>t*30>1e6).length};
}

export function captureSentry(lines,proof,parent,report){
    assert.equal(report.packageId,id);
    assert.equal(report.unity,'6000.7.1f1');
    assert(report.accepted&&report.signatureVerified&&report.physX);
    const inputs=JSON.parse(readFileSync(join(parent,'../../Inputs/receipt.json')));
    assert.equal(inputs.revision,revision);
    assert.equal(sha(JSON.stringify(inputs)),sources);
    for(const [path,digest] of Object.entries(inputs.files)){
        if(path!=='Assets/Scripts/InputAbstraction.cs.meta'&&!path.endsWith('.cs')&&path!=='ProjectSettings/InputManager.asset'&&path!=='Assets/Scenes/VR.unity')continue;
        let bytes=readFileSync(join(parent,'../..',path));
        // Unity 6.7's API Updater renames exactly three Editor-only calls.
        // Reverse only that spelling before comparing the full source.
        if(path==='Assets/NavMeshComponents/Scripts/NavMeshSurface.cs'&&sha(bytes)!==digest){
            const to='UnityEditor.AI.NavMeshEditorHelpers.CollectSourcesInStage(';
            assert.equal(bytes.toString().split(to).length,4);
            bytes=Buffer.from(bytes.toString().replaceAll(to,'UnityEditor.AI.NavMeshBuilder.CollectSourcesInStage('));
        }
        if(path==='Assets/Scripts/InputAbstraction.cs.meta'){
            const meta=bytes.toString();
            assert.equal(meta.split('executionOrder: -200\n').length,2);
            bytes=Buffer.from(meta.replace('executionOrder: -200\n','executionOrder: 0\n'));
        }
        assert.equal(sha(bytes),digest,path);
    }
    const scene=JSON.parse(readFileSync(join(parent,'scene.json')));
    const orders=scene.nodes.flatMap(n=>n.scripts||[]).filter(s=>s.type==='InputAbstraction');
    assert.deepEqual(orders.map(t=>t.order),[-200]);
    const log=readFileSync(join(parent,'capture.log'),'utf8');
    assert(log.includes('Sentry recorded 360 frames with 0 errors')&&!log.includes('Exception:'));
    const player=readFileSync(join(parent,'sentry.values'));
    const replay=readSentry(lines);
    assert.equal(player.length,size);
    const samples=Buffer.concat([player,replay]);
    const bytes=gzipSync(samples,{level:9});
    proof.comparison={revision,sources,...compareSentry(samples),captureSha256:sha(bytes)};
    return bytes;
}

export function verifySentry(proof,bytes){
    assert.equal(proof.packageId,id);
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25000000&&proof.nativeBytes>0);
    assert.equal(proof.errors,0);
    assert(proof.usage?.entered&&proof.usage?.reached);
    assert.equal(proof.comparison.captureSha256,sha(bytes));
    const data=compareSentry(gunzipSync(bytes,{maxOutputLength:samplesSize}));
    assert.deepEqual(proof.comparison,{revision,sources,...data,captureSha256:sha(bytes)});
    for(const s of [data.player,data.simulator]){
        assert(s.travel>0.25&&s.enemies>0&&s.shots>=2&&s.onMesh===frames);
        assert.deepEqual(s.transitions.map(t=>t[1]),[1,2]);
        assert(s.firstWave&&s.firstEnemy);
    }
    assert(data.axis<0.00001&&data.position<0.003&&data.muzzle<0.001);
    assert.deepEqual(data.diff,{});
    return data;
}
