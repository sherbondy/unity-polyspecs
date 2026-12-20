// Whole-player Cinemachine comparison. A neutral input stream, opening
// clock and load frames are the entire stimulus. The reference camera
// samples stay on the host and are joined only after the Simulator runs.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {compareCamera,pinCameraProject} from './rig-evidence.mjs';
import {requireComparison} from './simulator-receipt.mjs';

const read=f=>readFileSync(f,'utf8');
const json=f=>JSON.parse(read(f));
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const index='camera-projects.json';
const inventory=json('Validation/'+index);
const scenes=Object.keys(inventory.files).filter(f=>f.endsWith('.unity')).sort();
const observer='Interop/CameraSeriesTrace.js';
const files=['Runtime/ViewCapture.cs','Editor/PlayerViews.cs','Editor/RelayTrials.cs',observer,index];
const sources=()=>Object.fromEntries(files.map(f=>[f,hash('Validation/'+f)]));
const frames=[2,30,60];
const end='Views | 20 levels, 69 camera samples PASS';
const range=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const peak=(o,key,x)=>{assert(Number.isFinite(x));o[key]=Math.max(o[key]??0,x)};

function schedule(reference){
    const t=reference[0].load;
    const initial={time:t.time,unscaledTime:t.unscaled,deltaTime:t.dt,unscaledDeltaTime:t.unscaledDt,
        fixedTime:t.fixedTime,fixedUnscaledTime:t.fixedUnscaled,frameCount:t.rendered,smoothDeltaTime:t.smooth,
        realtimeSinceStartup:t.realtime,fixedUnscaledDeltaTime:t.priorFixed};
    assert(Object.values(initial).every(x=>Number.isFinite(x)&&x>=0));
    assert.equal(initial.deltaTime,Math.fround(1/30));
    const frames=reference.map(r=>r.load.rendered);
    assert.equal(frames.length,20);
    assert(frames.every((f,i)=>Number.isSafeInteger(f)&&f>0&&(!i||f>frames[i-1]+62)));
    return {initial,frames};
}

function sceneShots(folder){
    return scenes.map((file,index)=>{
        const s=json(join(folder,String(index).padStart(2,'0')+'.json'));
        assert.equal(s.file,file);
        const load=s.clocks[0];
        assert.equal(load.stage,'load');
        const timeline=s.clocks.filter(c=>c.stage==='late');
        assert.equal(timeline.length,60);
        for(const [i,x] of timeline.entries()){
            assert.equal(x.sequence,i+1);assert.equal(x.rendered,load.rendered+i);
        }
        const rows=s.rows.map(r=>{
            const {time,fixedTime,rendered}=timeline[r.frame-1];
            return {...r,time,fixed:fixedTime,tick:rendered};
        });
        // Keep a second, independent comparison with hierarchy traversal
        // order. Camera.allCameras is the live display selection order.
        return {file,load,rows};
    });
}

function extension(reference){
    return 'const polySchedule='+JSON.stringify(schedule(reference))+';\n'+read('Validation/'+observer).trim();
}

function assess(reference,rows){
    assert.equal(scenes.length,20);
    assert.equal(rows.length,60);
    assert.equal(reference.length,20);
    const expected=schedule(reference);
    const summary={views:0,selection:0,matched:0,complete:0,hierarchy:0,images:0,
        maxClockError:0,peaks:{},misses:[]};
    for(const [i,shot] of reference.entries()){
        assert.equal(shot.file,scenes[i]);
        assert.equal(shot.load.stage,'load');
        assert.equal(shot.load.sequence,0);
        assert.deepEqual(shot.rows.map(r=>r.frame),frames);
        let all=true;
        for(const [j,player] of shot.rows.entries()){
            const row=rows[i*3+j];
            assert.equal(row.index,i);
            assert.equal(row.name,basename(shot.file,'.unity'));
            assert.equal(row.frame,frames[j]);
            assert.equal(row.tick,expected.frames[i]+row.frame-1);
            assert.equal(player.tick,row.tick);
            assert(Math.abs(player.time-shot.load.time-(row.frame-1)/30)<1e-6);
            for(const k of ['time','fixed']){
                assert([row[k],player[k]].every(x=>Number.isFinite(x)&&x>=0));
                peak(summary,'maxClockError',Math.abs(row[k]-player[k]));
            }
            assert.deepEqual([...player.enabled].sort(),player.views.map(v=>v.name).sort());
            assert.equal(new Set(player.enabled).size,player.views.length);
            assert(row.views.length&&row.views.length===player.views.length);
            for(const [k,value] of row.views.entries()){
                const camera=player.views.find(v=>v.name===player.enabled[k]);
                const result=compareCamera(camera,value);
                summary.views++;
                summary.selection+=Number(result.chosen);
                summary.matched+=Number(result.matched);
                summary.hierarchy+=Number(compareCamera(player.views[k],value).matched);
                for(const [field,x] of Object.entries(result.errors))peak(summary.peaks,field,x);
                if(!result.matched){
                    all=false;
                    summary.misses.push({scene:row.name,view:camera.name,frame:row.frame,...result});
                }
            }
            const {width,height,min,max,light,opaque}=row.image;
            assert(range(width,32,1024)&&range(height,32,1024)&&range(opaque,1,144));
            assert([min,max,light].every(Number.isFinite)&&min>=0&&min<max&&max<=255&&light>=0&&light<=255*144);
            summary.images++;
        }
        if(all)summary.complete++;
    }
    assert.equal(summary.views,69);
    assert(summary.maxClockError<.00001,'A different frame schedule reached the observer');
    return summary;
}

export function verifyViews(proof){
    requireComparison(proof,'relay','relay');
    const q=proof.comparison;
    assert.equal(proof.unity,inventory.unity);
    assert.equal(proof.checkpoints.filter(line=>line===end).length,1);
    assert.equal(proof.usage.emittedMethods,proof.methods);
    assert(range(proof.usage.entered,1,proof.methods));
    assert(range(proof.usage.reached,1,proof.usage.slots));
    assert.deepEqual(q.sources,sources());
    assert.equal(q.player,'StandaloneOSX');
    assert.deepEqual(q.input,schedule(q.reference));
    const summary=assess(q.reference,q.rows);
    assert.deepEqual(q.summary,summary);
    return summary;
}

function captureFolder(lab,id){
    assert.match(id,/^ViewPlayer-[a-f0-9]{32}\/ShotSeries-[a-f0-9]{32}$/);
    const folder=join(lab,'Builds',id);
    assert.equal(realpathSync(folder),folder);
    return folder;
}

export function captureViews(lines,proof,folder){
    const lab=resolve(folder,'../../..');
    pinCameraProject(lab);
    for(const f of files.slice(0,3)){
        const name=basename(f);
        const roots=f.startsWith('Runtime/')?['Assets/CrewTests','AgentScripts/Reference']:['AgentScripts'];
        const found=roots.map(root=>join(lab,root,name)).filter(existsSync);
        assert.equal(found.length,1,f);
        assert.equal(hash(found[0]),hash('Validation/'+f),name);
    }
    const player=captureFolder(lab,read(join(lab,'Inputs/view-source.txt')).trim());
    const reference=sceneShots(player);
    const source=extension(reference);
    assert.equal(read(join(lab,'Inputs/ViewTrace.js')).trim(),source);
    assert(read(join(folder,'Assets/Bridge.js')).includes(source),'Different clock or observer in signed Lens');
    const rows=lines.filter(v=>v.startsWith('View data ')).map(v=>JSON.parse(v.slice(10)));
    proof.comparison={sources:sources(),input:schedule(reference),player:'StandaloneOSX',reference,rows,summary:assess(reference,rows)};
    verifyViews(proof);
}

// Run between the native player capture and the Lens export in the private lab.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const lab=realpathSync('.work/Unity67/Rigs');
    const id=process.argv[2]??'';
    const reference=sceneShots(captureFolder(lab,id));
    pinCameraProject(lab);
    const dir=join(lab,'Inputs');
    assert.equal(dir,realpathSync(dir));
    writeFileSync(join(dir,'ViewTrace.js'),extension(reference)+'\n');
    writeFileSync(join(dir,'view-source.txt'),id+'\n');
}
