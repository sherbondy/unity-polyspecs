// Run only with trusted local exports. The default run is always the
// original game. A scene-wiring control has a separate ID and evidence.
import assert from 'node:assert/strict';
import {checkClips} from './track-check.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {fromProject,polyMath,polyScreenMapping} from './runtime.mjs';

const base=process.argv[2];
if(!base)throw Error('Usage: node tools/farm.mjs <private project> [--assigned-lights] [--write | --cold-start | --low-rate | --write-stress]');
const assigned=process.argv.includes('--assigned-lights');
const delay=process.argv.includes('--cold-start');
const stress=process.argv.includes('--write-stress');
const slow=process.argv.includes('--low-rate');
assert(!delay||!slow,'Run each stress case separately');
assert(!stress||(assigned&&!delay&&!slow),'Use --assigned-lights --write-stress on its own');
assert(!(delay||slow||stress)||!process.argv.includes('--write'),'Stress checks cannot replace the baseline');
assert(!slow||assigned,'Use the assigned lighting control for the low-rate stress test');
const folder=readFileSync(join(base,assigned?'Builds/latest-assigned.txt':'Builds/latest-full.txt'),'utf8').trim();
const report=JSON.parse(readFileSync(join(folder,'report.json'),'utf8'));
assert.equal(report.packageId,assigned?'dev.polyspecs.trial.houseassigned':'dev.polyspecs.trial.mainmenu');
assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25000000);
const clips=checkClips(folder,37,report);
assert(!report.issues.some(i=>i.code==='PS154'),'Bake visual effects after import');
assert.equal(report.issues.filter(i=>i.code==='PS155').length,30,'Complete set of baked planar effects');
assert.equal(createHash('sha256').update(readFileSync(join(folder,'PolySpecs.spk'))).digest('hex'),report.sha256);
const trace=readFileSync(new URL('../Validation/Interop/FarmTrace.js',import.meta.url),'utf8');
const rows=[],M=polyMath();
// After the input-only exercise, run a separate edit on the in-memory
// terrain. Neither the game code nor a saved Unity scene is changed.
function terrainCheck(s){
    const map=s.find('ElevationTiles').tilemap;
    const wall=s.component(map.$node,'Tilemaps.TilemapCollider2D');
    const collider=s.component(map.$node,'CompositeCollider2D').shape;
    const old=collider.paths;
    const cells=Array.from(map.cells.values()).filter(c=>c.entry.collider);
    const cell=cells[Math.floor(cells.length/2)];
    function change(tile){
        s.call(map.$type,'SetTile',map,[cell.p,tile]);
        assert(s.call(wall.$type,'get_hasTilemapChanges',wall,[]));
        s.call(wall.$type,'ProcessTilemapChanges',wall,[]);
        assert(!s.call(wall.$type,'get_hasTilemapChanges',wall,[]));
    }
    function distance(from,to){
        let maximum=0;
        for(const p of from)for(let i=0;i<p.length;i+=2){
            const x=p[i],y=p[i+1];let best=Infinity;
            for(const q of to)for(let k=q.length-2,j=0;j<q.length;k=j,j+=2){
                const a=q[k],b=q[k+1],dx=q[j]-a,dy=q[j+1]-b,len=dx*dx+dy*dy;
                const t=Math.max(0,Math.min(1,len?((x-a)*dx+(y-b)*dy)/len:0));
                best=Math.min(best,(x-a-t*dx)**2+(y-b-t*dy)**2);
            }
            maximum=Math.max(maximum,best);
        }
        return Math.sqrt(maximum);
    }
    function counts(paths){return paths.map(p=>p.length/2).sort((a,b)=>a-b)}
    change(null);
    const edited=collider.paths;
    assert.notDeepEqual(counts(edited),counts(old));
    change(cell.tile);
    const restored=collider.paths;
    assert.deepEqual(counts(restored),counts(old));
    const maxVertexToEdge=Math.max(distance(old,restored),distance(restored,old));
    assert(maxVertexToEdge<.0005);
    return {collidingCells:cells.length,original:counts(old),edited:counts(edited),restored:counts(restored),maxVertexToEdge};
}
let terrain;
const lowRates=[3,4,5,6,7,8,10];
for(const hz of (stress?[30,...lowRates]:slow?lowRates:delay?[30]:[60,30,10,'variable'])){
    const cold=delay||stress&&hz===30;
    const errors=new Map();
    const {state:s,tick,logs,audio,storage}=fromProject(join(folder,'Project'),{
        unhandled:({phase,type,frame})=>{
            // No method names, game data or exception messages in public files.
            const kind=typeof type==='string'&&/^System\.\w*Exception$/.test(type)?type:'ManagedException';
            const marker=phase+' '+kind;
            if(!errors.has(marker))errors.set(marker,{phase,kind,firstFrame:frame,count:0});
            const issue=errors.get(marker);
            issue.lastFrame=frame;issue.count++;
        }
    });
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
    let stallFrame=0,seconds=0;
    while(milestones.length<4&&s.time.unscaledTime<63){
        phases.add(s.doc.name);
        run(s,submit);
        // A slow scene load can consume a whole swipe before the
        // first frame with active input actions. Delay only the clock.
        const stall=cold&&!stallFrame&&s.doc.name==='Farm_Outdoor';
        const dt=stall?2.15:hz==='variable'?frameTimes[frames%frameTimes.length]:1/hz;
        if(stall)stallFrame=frames+1;
        seconds+=dt;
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
    if(cold)assert(stallFrame>0);
    const result={hz,frames,phases:[...phases],peakNodes,peakBlocks,peakSprites,peakLights,milestones,errors:s.exceptionCount,exceptions:[...errors.values()]};
    if(stress)Object.assign(result,{seconds,stallFrame,stallSeconds:stallFrame?2.15:0});
    assert.equal(result.errors,result.exceptions.reduce((n,item)=>n+item.count,0));
    console.log(JSON.stringify(result));
    assert.equal(milestones.length,4);
    assert.match(milestones[2].event,/Harvested [1-9]/);
    assert.match(milestones[3].event,/Reload and inventory/);
    if(slow||stress)assert.match(milestones[2].event,/^Harvested 2 items through dual-hand input PASS$/);
    assert(storage.has('PolySpecs.File/save.sav'));
    assert.equal(logs.length,0);
    result.playback=clips.playback(audio);
    assert.equal(M.len(s.panel.axis),0);
    if(hz===30&&!stress)terrain=terrainCheck(s);
    rows.push(result);
}
const summary={sample:'Happy Harvest',runner:'Generated Bridge.js, offline hand input, in-memory store',unity:report.unity,
    methods:report.methods,packageBytes:report.packageBytes,sha256:report.sha256,textureLimit:report.textureLimit,
    audio:true,soundtrack:clips.metadata,signatureVerified:report.signatureVerified,terrain,errors:rows.reduce((n,row)=>n+row.errors,0),rows};
if(assigned&&!delay){
    const {captureAssigned}=await import('./assigned-lights.mjs');
    summary.control=captureAssigned(base,folder);
}
if(stress){
    const {verifyStress}=await import('./assigned-lights.mjs');
    verifyStress(summary);
    writeFileSync('Validation/farm-stress.json',JSON.stringify(summary,null,2)+'\n');
}
if(process.argv.includes('--write'))writeFileSync(assigned?'Validation/farm-assigned.json':'Validation/farm.json',JSON.stringify(summary,null,2)+'\n');
assert.equal(summary.errors,0,'Unhandled managed exceptions in the player. The replay is diagnostic only.');
