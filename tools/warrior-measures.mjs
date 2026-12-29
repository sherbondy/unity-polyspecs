// Compare observed Lens transforms to a separately built Unity player.
// Reconstruct only from the exported mesh, inverse bind poses, and the
// measured Lens joint matrices. No authored animation curves are sampled.
import assert from 'node:assert/strict';
import {decode,polyMath} from './runtime.mjs';

import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,readdirSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const read=file=>readFileSync(file,'utf8');
const hash=data=>createHash('sha256').update(data).digest('hex');
const digest=file=>hash(readFileSync(file));
const paths=['Editor/WarriorsTrials.cs','Editor/CharacterPlayer.cs','Runtime/CharacterCapture.cs',
    'Interop/WarriorsTrace.js','warriors.lock.json'];
const source=file=>join('Validation',file);
const fingerprints=()=>Object.fromEntries(paths.map(name=>[name,digest(source(name))]));
const lock=()=>JSON.parse(read(source('warriors.lock.json')));
const marker='Warriors | 144 updates, 25 poses captured';
const length=4*(74*144+25*(1+12*58));
const transforms=['player','renderer','hand','tool'];
const limits={metres:.001,degrees:.1,animation:.0001,material:.00001};

function passes(r){
    return r.state&&r.menu&&r.labels&&r.phase<=limits.animation&&r.speed<=limits.animation&&
        r.badge<=limits.material&&r.tint<=limits.material&&transforms.every(name=>
            r[name]<=limits.metres&&r[name+'Angle']<=limits.degrees)&&(!r.skin||r.skin.count===r.skin.within);
}
export function warriorSummary(frames,microseconds){
    const poses=frames.filter(row=>row.skin);
    const times=microseconds.slice().sort((a,b)=>a-b);
    return {compared:frames.length,matched:frames.filter(r=>passes(r)).length,
        labelsMatched:frames.filter(r=>r.labels&&r.badge<=limits.material&&r.tint<=limits.material).length,
        vertexSamples:poses.reduce((n,r)=>n+r.skin.count,0),withinMillimetre:poses.reduce((n,r)=>n+r.skin.within,0),
        peakMetres:Math.max(...poses.map(r=>r.skin.peak)),poses:poses.length,
        fps:microseconds.length*1e6/microseconds.reduce((t,x)=>t+x,0),
        p95:times[Math.ceil(.95*times.length)-1]/1000,worst:times.at(-1)/1000};
}

function reader(bytes){
    let offset=0;
    function read(kind){
        const value=bytes[kind](offset);offset+=4;
        assert(Number.isFinite(value),'non-finite sample');return value;
    }
    return {position:()=>offset,int:()=>read('readInt32LE'),real:()=>read('readFloatLE'),end:()=>assert.equal(offset,bytes.length)};
}

function textField(read,n){
    const length=read.int();
    assert(length>=0&&length<=n);
    const codes=Array.from({length:n},read.int);
    assert(codes.every((v,i)=>v>=0&&v<=65535&&(i<length||v===0)));
    return String.fromCharCode(...codes.slice(0,length));
}
function distance(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
function rotation(a,b){
    const u=a.slice(3),v=b.slice(3);
    const norm=Math.hypot(...u)*Math.hypot(...v);
    assert(Math.abs(1-norm)<.001,'invalid rotation');
    return Math.acos(Math.min(1,Math.abs(u.reduce((s,x,i)=>s+x*v[i],0)/norm)))*360/Math.PI;
}

export function compareWarriors(doc,record,positions,actual,original=null){
    assert.equal(record.unity,'6000.7.1f1');
    assert.equal(record.scene,'Scene_Example_Warriors');
    assert.equal(record.optimized,true);
    assert.equal(record.publicBones,0);
    assert.equal(record.rows.length,144);
    const bodies=doc.nodes.filter(n=>n.name==='Warrior_Body'&&!n.prefab);
    assert.equal(bodies.length,1);
    const node=bodies[0];
    assert.equal(node.parts.length,1);
    assert(node.skin.skeleton&&node.skin.bones.length===58);
    const {vertices,skin}=decode(doc.meshes[node.parts[0].mesh]);
    const M=polyMath(null,67);
    const bind=skin.inverse.map(data=>[0,1,2,3].map(i=>{
        const read=j=>(i===2)!==(j===2)?-data[i*4+j]:data[i*4+j];
        return M.v(read(0),read(1),read(2));
    }));
    assert.equal(bind.length,58);
    const observed=reader(actual),reference=reader(positions),frames=[];
    // The native trace interleaves wall-clock samples with every pose.
    // Prove the gameplay bytes match by replaying the baseline timestamps
    // into a copy. Never replace the actual timing or its published hash.
    const normalized=original?Buffer.from(actual):null;
    if(original)assert.equal(original.microseconds.length,record.rows.length);
    const microseconds=[];
    assert.equal(actual.length,length);
    assert(record.rows.at(-1).player[0]-record.rows[0].player[0]>3);
    assert(new Set(record.rows.map(row=>row.state)).size>=2);
    assert(record.rows.every(row=>row.draws>=row.frame&&row.main==='Gameplay - Camera'));
    for(const row of record.rows){
        const frame=observed.int();
        assert.equal(frame,row.frame);
        assert.equal(frame,frames.length+1);
        if(normalized)normalized.writeInt32LE(original.microseconds[frames.length],observed.position());
        const elapsed=observed.int();assert(elapsed>0);microseconds.push(elapsed);
        const state=observed.int(),dest=observed.int(),phase=observed.real(),speed=observed.real();
        const scale=observed.real(),map=observed.int();
        const d={frame,state:state===row.state&&dest===row.destination,phase:Math.abs(phase-row.progress),
            speed:Math.abs(speed-row.speed),menu:scale===row.scale&&['','Player Controls','Menu Controls'][map]===row.map};
        assert.equal(row.map,frame>=90&&frame<120?'Menu Controls':'Player Controls');
        assert.equal(row.scale,frame>=90&&frame<120?0:1);
        const number=textField(observed,4),device=textField(observed,24);
        assert.equal(row.playerNumber,'1');
        assert.equal(row.deviceName,'Keyboard');
        d.labels=number===row.playerNumber&&device===row.deviceName;
        for(const k of ['badge','tint']){
            assert(row[k].length===4&&row[k].every(Number.isFinite));
            d[k]=Math.max(...row[k].map(x=>Math.abs(x-observed.real())));
        }
        for(const name of transforms){
            const value=Array.from({length:7},observed.real);
            assert(row[name].length===7&&row[name].every(Number.isFinite));
            d[name]=distance(value,row[name]);d[name+'Angle']=rotation(value,row[name]);
        }
        if(frame===1||frame%6===0){
            const count=reference.int();
            assert.equal(row.vertices,count);
            assert.equal(count,3322);
            assert.equal(count*8,vertices.length);
            assert.equal(observed.int(),bind.length);
            const palette=bind.map(b=>{
                const columns=Array.from({length:4},()=>M.v(observed.real(),observed.real(),observed.real()));
                return M.composeMatrix(columns,b);
            });
            let peak=0,total=0,within=0;
            for(let i=0;i<count;i++){
                const j=i*8,point=M.v(vertices[j],vertices[j+1],-vertices[j+2]);
                let p=M.v();
                for(let k=i*4;k<i*4+4;k++){
                    const weight=skin.weights[k];
                    if(!(weight>0))continue;
                    const basis=palette[skin.bones[k]];
                    p=M.add(p,M.scale(M.add(M.transformColumn(basis,point),basis[3]),weight));
                }
                const delta=distance([p.x,p.y,p.z],Array.from({length:3},reference.real));
                assert(Number.isFinite(delta));
                if(delta<=limits.metres)within++;
                total+=delta;peak=Math.max(delta,peak);
            }
            d.skin={count,within,peak,mean:total/count};
        }else assert.equal(row.vertices,0);
        d.pass=passes(d);
        frames.push(d);
    }
    reference.end();observed.end();
    if(normalized)assert.equal(hash(normalized),original.simulator,'Warriors gameplay bytes changed');
    return {frames,microseconds,...warriorSummary(frames,microseconds)};
}

// Keep source geometry, C# assets and joint matrices in the private
// checkout. Publish per-update errors, counts and input digests only.
export function verifyWarriors(proof){
    requireComparison(proof,'warriors','warriors');
    assert.equal(proof.checkpoints.filter(line=>line===marker).length,1);
    const q=proof.comparison,pins=lock();
    assert.equal(proof.unity,pins.unity);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    for(const [visited,total] of [['entered','emittedMethods'],['reached','slots']])
        assert(Number.isSafeInteger(proof.usage[visited])&&proof.usage[visited]>0&&proof.usage[visited]<=proof.usage[total]);
    assert.deepEqual(q.sources,fingerprints());
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(q.commit,pins.commit);
    assert.deepEqual(q.limits,limits);
    assert.equal(q.optimized,true);
    assert.equal(q.publicBones,0);
    assert.equal(q.joints,58);
    assert.equal(q.rows.length,144);
    assert.equal(q.microseconds.length,144);
    assert(q.microseconds.every(t=>Number.isSafeInteger(t)&&t>0));
    assert.equal(q.bytes,length);
    const digests=['reference','pose','scene','simulator'].map(k=>q[k]);
    for(const h of digests)assert(/^[a-f0-9]{64}$/.test(h)&&new Set(h).size>1);
    assert.equal(new Set(digests).size,digests.length);
    const check=d=>assert(Number.isFinite(d)&&d>=0);
    for(const [i,row] of q.rows.entries()){
        const frame=i+1;
        assert.equal(row.frame,frame);
        for(const k of ['state','menu','labels'])assert.equal(typeof row[k],'boolean');
        for(const k of ['speed','phase','badge','tint',...transforms,...transforms.map(n=>n+'Angle')])check(row[k]);
        if(frame===1||frame%6===0){
            const {count,within,peak,mean}=row.skin;
            assert.equal(count,3322);
            assert(Number.isInteger(within)&&within>=0&&within<=count);
            check(mean);check(peak);
            assert(mean<=peak+1e-12);
            assert.equal(within===count,peak<=limits.metres);
        }else assert.equal(row.skin,undefined);
        assert.equal(row.pass,passes(row));
    }
    const summary=warriorSummary(q.rows,q.microseconds);
    assert.deepEqual(q.result,summary);
    return summary;
}

function inputs(lab){
    const pin=lock();
    const key=read(join(lab,'Inputs/character-source.txt')).trim();
    assert.match(key,/^Warrior-[a-f0-9]{32}\/Record-[a-z0-9-]+$/);
    const dir=join(lab,'Builds',key);
    assert.equal(realpathSync(dir),dir);
    for(const f of Object.keys(pin.files)){
        const target=join(lab,f);
        assert.equal(realpathSync(target),target);
        assert.equal(digest(target),pin.migrations[f]||pin.files[f],f);
    }
    const code=readdirSync(join(lab,'Assets'),{recursive:true}).filter(f=>f.endsWith('.cs')).map(f=>'Assets/'+f);
    assert.deepEqual(code.sort(),Object.keys(pin.files).filter(f=>f.endsWith('.cs')).sort());
    for(const f of paths.slice(0,3))
        assert.equal(digest(join(lab,'AgentScripts',basename(f))),digest(source(f)),f);
    assert(read(join(dir,'Player.log')).split(/\r?\n/).some(s=>s.trim()==='Character comparison complete'));
    return dir;
}

export function captureWarriors(lines,proof,folder,original=null){
    const lab=resolve(folder,'../../../..');
    assert.equal(basename(lab),'Warriors');
    const dir=inputs(lab);
    assert.equal(lines.filter(line=>line===marker).length,1);
    assert(read(join(folder,'Assets/Bridge.js')).includes(read(source(paths[3])).trim()));
    const reference=readFileSync(join(dir,'reference.json')),positions=readFileSync(join(dir,'pose.bin'));
    const scene=readFileSync(join(folder,'../scene.json')),data=readTrace(lines,'Warriors',length);
    const {frames,microseconds,...result}=compareWarriors(JSON.parse(scene),JSON.parse(reference),positions,data,original);
    proof.comparison={player:'StandaloneOSX',commit:lock().commit,sources:fingerprints(),limits,
        optimized:true,publicBones:0,joints:58,bytes:data.length,reference:hash(reference),pose:hash(positions),
        scene:hash(scene),simulator:hash(data),rows:frames,microseconds,result};
    verifyWarriors(proof);
}
