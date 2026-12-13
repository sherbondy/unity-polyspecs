// Play the unmodified private farm build through ordinary hand rays. Run
// only with trusted local exports. No Unity assets or save data are copied.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {fromProject,polyMath,polyScreenMapping} from './runtime.mjs';

const base=process.argv[2];
if(!base)throw Error('Usage: node tools/farm.mjs <private project> [--write]');
const folder=readFileSync(join(base,'Builds/latest-full.txt'),'utf8').trim();
const report=JSON.parse(readFileSync(join(folder,'report.json'),'utf8'));
assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25000000);
assert.equal(createHash('sha256').update(readFileSync(join(folder,'PolySpecs.spk'))).digest('hex'),report.sha256);
const trace=readFileSync(new URL('../Validation/Interop/FarmTrace.js',import.meta.url),'utf8');
const rows=[],M=polyMath();
for(const hz of [60,30,10,'variable']){
    const {state:s,tick,logs,audio,storage}=fromProject(join(folder,'Project'));
    const milestones=[],phases=new Set();
    let peakNodes=0,peakBlocks=0,peakSprites=0,peakLights=0,frames=0,panel,last=0;
    const print=message=>{
        if(!message.endsWith(' PASS'))return;
        milestones.push({frame:frames,event:message.substring(12)});
    };
    const run=runInNewContext(trace+';polyExtension.testStore=true;polyExtension.beforeTick',{print,polyMath,polyScreenMapping});
    function submit(data){
        if(s.doc.display&&!data.cancel){
            if(last!==s.doc.aspect){last=s.doc.aspect;panel=polyScreenMapping(last)}
            const hit=panel.map(data.ray,!!s.panel?.enabled);
            if(!hit){s.spatial.update({slot:data.slot,cancel:true});return}
            data={slot:data.slot,mode:data.mode,held:data.held,...hit};
        }
        s.spatial.update(data);
    }
    const frameTimes=[.024,.047,.016,.083,.042,.06,.025];
    while(milestones.length<4&&s.time.unscaledTime<63){
        phases.add(s.doc.name);
        run(s,submit);
        const dt=hz==='variable'?frameTimes[frames%frameTimes.length]:1/hz;
        tick(1,dt);frames++;
        if(frames%15===0){
            s.sorting.update();
            let sprites=0;
            for(const n of s.visible)if(n.sprite&&n.visible)sprites++;
            peakSprites=Math.max(peakSprites,sprites);
        }
        peakLights=Math.max(peakLights,s.light2D.entries.size);
        peakNodes=Math.max(peakNodes,s.nodes.length);peakBlocks=Math.max(peakBlocks,s.lastWork);
    }
    const result={hz,frames,phases:[...phases],peakNodes,peakBlocks,peakSprites,peakLights,milestones};
    console.log(JSON.stringify(result));
    assert.equal(milestones.length,4);
    assert.match(milestones[2].event,/Harvested [1-9]/);
    assert.match(milestones[3].event,/Reload and inventory/);
    assert(storage.has('PolySpecs.File/save.sav'));
    assert.equal(logs.length,0);
    assert(audio.every(([,clip])=>clip==null));
    assert.equal(M.len(s.panel.axis),0);
    rows.push(result);
}
const summary={sample:'Happy Harvest',runner:'Generated Bridge.js, offline hand input, in-memory store',unity:report.unity,
    methods:report.methods,packageBytes:report.packageBytes,sha256:report.sha256,textureLimit:report.textureLimit,
    audio:false,signatureVerified:report.signatureVerified,rows};
if(process.argv.includes('--write'))writeFileSync('Validation/farm.json',JSON.stringify(summary,null,2)+'\n');
