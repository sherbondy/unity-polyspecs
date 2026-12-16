// Control experiment only. The fixed benchmark continues to read farm.json.
// No game code, assets, save data or private paths appear in the public record.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {comparePrograms,sampleObserver,verifyBakedEffects} from './sample-pairs.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>readFileSync(file,'utf8');
const json=file=>JSON.parse(read(file));
const digest=b=>createHash('sha256').update(b).digest('hex');
const hash=file=>digest(readFileSync(file));
const proof=name=>json(join(root,'Validation',name+'.json'));
const fields=['AmbientLight','SunRimLight','MoonRimLight'];
const packageId='dev.polyspecs.trial.houseassigned';
const inputs=()=>({
    assignment:hash(join(root,'Validation/Editor/AssignedLightsTrials.cs')),
    observation:hash(join(root,'tools/farm.mjs'))
});

export function captureAssigned(base,folder){
    const builds=realpathSync(join(base,'Builds'));
    const dir=key=>{
        const path=realpathSync(read(join(builds,'latest-'+key+'.txt')).trim());
        assert.equal(dirname(path),builds);
        return path;
    };
    const original=dir('full'),replay=dir('assignedtrace');
    assert.equal(realpathSync(folder),dir('assigned'));
    assert.equal(new Set([original,folder,replay]).size,3);
    const sample=proof('house-reference').sample;
    const game=join(base,'Assets/HappyHarvest');
    assert.equal(hash(join(game,'Scenes/House_Interior.unity')),sample.scene);
    assert.equal(hash(join(game,'Scripts/DayCycleHandler.cs')),sample.script);
    const methods=hash(join(original,'methods.js'));
    const scripts=[folder,replay].map(d=>{
        assert.equal(hash(join(d,'methods.js')),methods);
        const report=json(join(d,'report.json'));
        assert(report.accepted&&report.signatureVerified&&report.packageId===packageId);
        const file=readFileSync(join(d,'PolySpecs.spk'));
        assert.equal(digest(file),report.sha256);
        assert.equal(file.length,report.packageBytes);
        assert(file.length<=25000000);
        return read(join(d,'Project/Assets/Bridge.js'));
    });
    const scene=hash(join(folder,'scene.json'));
    assert.equal(hash(join(replay,'scene.json')),scene);
    const baseline=json(join(original,'scene.json')),variant=json(join(folder,'scene.json'));
    verifyBakedEffects(variant,31,0);
    const handler=doc=>{
        const matches=doc.nodes.filter(n=>n.name==='DayCycleHandler_House');
        assert.equal(matches.length,1);
        const node=matches[0],program=node.scripts.filter(c=>c.type.endsWith('.DayCycleHandler'));
        assert.equal(program.length,1);
        return {node,data:program[0].fields};
    };
    for(const key of fields)assert.equal(handler(baseline).data[key],null);
    const {node,data}=handler(variant);
    assert.equal(variant.nodes.length,baseline.nodes.length+2);
    const ids=['DayLight','NightLight',...fields].map(k=>data[k].$id);
    assert.equal(new Set(ids).size,5);
    for(const id of ids){
        const light=variant.nodes.find(n=>n.id===id);
        assert(light?.active&&light.light2D?.enabled&&light.scene===node.scene);
    }
    return {fields,sample,inputs:inputs(),scene,methods,
        ...comparePrograms(...scripts,sampleObserver('farm')),
        replaySha256:hash(join(replay,'PolySpecs.spk')),
        originalSha256:hash(join(original,'PolySpecs.spk'))};
}

// Bind the scene-only experiment to the same primary comparison and reject
// stale, incomplete, or mislabeled receipts even without the private import.
export function verifyAssigned(record=proof('farm-assigned'),original=proof('farm'),
    launch=proof('simulator/assigned-scenes'),replay=proof('simulator/assigned-walk'),
    pair=proof('sample-pairs').find(p=>p.key==='farm')){
    const c=record.control;
    assert.deepEqual(c.inputs,inputs());
    assert.deepEqual(c.fields,fields);
    assert.deepEqual(c.sample,proof('house-reference').sample);
    assert.equal(pair.key,'farm');
    assert.equal(c.methods,pair.methods);
    assert.equal(c.observer,pair.observer);
    assert.equal(c.observer,digest(sampleObserver('farm')));
    assert.equal(c.extension,pair.extension);
    assert.match(c.scene,/^[a-f0-9]{64}$/);
    assert.notEqual(c.scene,pair.scene);
    assert.equal(c.originalSha256,original.sha256);
    assert(!Object.hasOwn(original,'control'));
    assert.equal(new Set([original.sha256,record.sha256,c.replaySha256]).size,3);
    assert.equal(record.sample,'Happy Harvest');
    assert.equal(record.signatureVerified,true);
    assert.equal(record.audio,true);
    assert.equal(original.audio,true);
    assert.deepEqual(record.soundtrack,original.soundtrack);
    assert.equal(record.soundtrack.clips,37);
    assert.equal(record.soundtrack.stereo,4);
    assert(record.rows.every(row=>row.playback.plays>=row.playback.distinct&&row.playback.distinct>0));
    for(const k of ['sample','unity','methods','textureLimit'])assert.equal(record[k],original[k],k);
    assert.equal(record.packageBytes,launch.packageBytes);
    for(const [label,r,spk,script] of [
        ['assigned-scenes',launch,record.sha256,c.launch],['assigned-walk',replay,c.replaySha256,c.replay]
    ]){
        assert.equal(r.label,label);
        assert.equal(r.runner,'Lens Studio Simulator');
        assert.equal(r.mode,'Standalone');
        assert.equal(r.packageId,packageId);
        assert.equal(r.signatureVerified,true);
        assert(Number.isSafeInteger(r.packageBytes)&&r.packageBytes>0&&r.packageBytes<=25000000);
        assert.match(spk,/^[a-f0-9]{64}$/);
        assert.match(script,/^[a-f0-9]{64}$/);
        assert.equal(r.packageSha256,spk);
        assert.equal(r.scriptSha256,script);
        assert.equal(r.unity,record.unity);
        assert.equal(r.methods,record.methods);
        assert(r.checkpoints.some(s=>s.startsWith('60 frames |')));
        assert.equal(r.errors,0);
        assert.notEqual(r.status,'failed');
    }
    for(const k of ['objects','scripts','meshCount','triangles','textures'])assert.equal(launch[k],replay[k],k);
    assert.notEqual(c.launch,c.replay);
    const events=[/^Menu, house, doorway, farm walk, [1-9]\d* lights, camera follow PASS$/,
        /^Fence, till, seed and water PASS$/, /^Harvested 2 items through dual-hand input PASS$/,
        /^Reload and inventory PASS$/];
    const stages=replay.checkpoints.filter(s=>s.endsWith(' PASS'));
    assert.equal(stages.length,3);
    stages.forEach((event,i)=>assert.match(event,events[i]));
    assert.equal(record.errors,0);
    assert.deepEqual(record.rows.map(row=>row.hz),[60,30,10,'variable']);
    verifyReplays(record.rows,events);
    assert(record.terrain.maxVertexToEdge>=0&&record.terrain.maxVertexToEdge<.0005);
    assert.deepEqual(record.terrain.original,record.terrain.restored);
    assert.notDeepEqual(record.terrain.original,record.terrain.edited);
    return true;
}

function verifyReplays(rows,events){
    for(const row of rows){
        assert(Number.isSafeInteger(row.frames)&&row.frames>0);
        assert.equal(row.errors,0);
        assert.deepEqual(row.exceptions,[]);
        assert.deepEqual(row.phases,['MainMenu','Loader','House_Interior','Farm_Outdoor']);
        assert.equal(row.milestones.length,4);
        let prior=0;
        for(const [i,{frame,event}] of row.milestones.entries()){
            assert(Number.isSafeInteger(frame)&&frame>prior&&frame<=row.frames);
            if(typeof events[i]==='string')assert.equal(event,events[i]);
            else assert.match(event,events[i]);
            prior=frame;
        }
    }
}

// A delayed first farm frame and low clock rates stress the input driver.
// These replays refer to the same signed control and cannot replace it.
export function verifyStress(stress=proof('farm-stress'),control=proof('farm-assigned')){
    const {rows,terrain:edit,...header}=stress;
    assert.equal(edit,undefined);
    const {rows:baseline,terrain,...expected}=control;
    assert.deepEqual(header,expected);
    assert.equal(stress.errors,0);
    assert.deepEqual(stress.control.inputs,inputs());
    assert.deepEqual(rows.map(row=>row.hz),[30,3,4,5,6,7,8,10]);
    const events=baseline[0].milestones.map(x=>x.event);
    assert.equal(events.length,4);
    verifyReplays(rows,events);
    for(const row of rows){
        const stalled=row.hz===30;
        if(stalled)assert(Number.isSafeInteger(row.stallFrame)&&row.stallFrame>0&&row.stallFrame<row.milestones[0].frame);
        else assert.equal(row.stallFrame,0);
        assert.equal(row.stallSeconds,stalled?2.15:0);
        const seconds=(row.frames-Number(stalled))/row.hz+row.stallSeconds;
        assert(Number.isFinite(row.seconds)&&Math.abs(row.seconds-seconds)<1e-7);
        assert(row.seconds<=63+1/row.hz);
    }
    return true;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    verifyAssigned();
    verifyStress();
    console.log('Assigned house lights verified with identical game methods, two signed Lenses and twelve offline replays.');
}
