// Reproducible XR Hands CPU comparison. Read local Unity exports and
// Simulator logs only with --capture. The committed report contains no
// project source, model, camera, tracking data, filesystem path or device ID.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const schema={gestures:['HandGestures',4224,67,690,219,50,68],visualizer:['HandVisualizer',136,33,219,104,50,0]};
const file='Validation/hand-frames.json';
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const hash=data=>createHash('sha256').update(data).digest('hex');
const trace=readFileSync('Validation/Interop/HandFrameTrace.js','utf8').trim();
const median=rows=>[...rows].sort((a,b)=>a-b)[Math.floor(rows.length/2)];
const round=x=>Math.round(x*1000)/1000;

function parseLog(path,key){
    const log=json(path);
    assert.equal(log.previewName,'Simulator');
    assert.equal(log.status,'success');
    assert(log.untilTextSeen&&!log.errorsCapped&&!log.printsCapped&&!log.truncated);
    assert(!log.errors.some(line=>!line.startsWith('W ')));
    const lines=log.prints.filter(x=>x.includes('[PolySpecs] ')).map(x=>x.split('[PolySpecs] ')[1]);
    const [name,objects,methods,...population]=schema[key];
    assert(lines.some(x=>x.startsWith(name+' ready | '+objects+' objects')&&x.endsWith(methods+' methods | NDK')));
    assert(lines.includes('Two-hand timing 120 frames PASS'));
    const records=lines.filter(x=>x.startsWith('Frame costs '));
    assert.equal(records.length,1,'one timing sample per preview run');
    const {active,meshes,lines:links,text,results}=JSON.parse(records[0].slice('Frame costs '.length));
    assert.deepEqual([active,meshes,links,text],population);
    const out={};
    for(const k of ['game','draw','hands',...(key==='gestures'?['ui','pointer']:[])]){
        const [count,mid,p95,mean]=results[k];
        out[k]={count,medianMs:mid,p95Ms:p95,meanMs:mean};
    }
    return out;
}

function capture(spec,key){
    const {dir,logs}=spec;
    const report=json(join(dir,'report.json')),doc=json(join(dir,'scene.json'));
    const spk=readFileSync(join(dir,'PolySpecs.spk'));
    const bridge=readFileSync(join(dir,'Project/Assets/Bridge.js'),'utf8');
    assert(report.accepted&&report.signatureVerified&&report.mode==='Standalone');
    assert.equal(report.packageBytes,spk.length);assert.equal(report.sha256,hash(spk));
    assert.equal(report.scene,schema[key][0]);
    assert(bridge.includes(trace),'Use the same checked-in timing hook for both builds');
    assert.equal(doc.nodes.length,report.objects);
    // 0.10 records bare CanvasRenderers even on objects without a Graphic.
    // This single added component flag is the only input difference allowed.
    let bareRenderers=0;
    for(const node of doc.nodes)if(node.ui?.renderer===true&&node.ui.ray===undefined){
        bareRenderers++;delete node.ui.renderer;
    }
    return {unity:report.unity,packageSha256:report.sha256,packageBytes:spk.length,
        sceneSha256:hash(JSON.stringify(doc)),programSha256:hash(readFileSync(join(dir,'methods.js'))),
        scriptSha256:hash(bridge),bareRenderers,runs:logs.map(log=>parseLog(log,key))};
}

export function frameStudy(source){
    const study={version:1,runner:'Lens Studio Simulator',traceSha256:hash(trace),
        baseline:source.baseline,candidate:source.candidate,scenes:{}};
    for(const [key,[scene,objects,methods,active,meshes,lines,text]] of Object.entries(schema)){
        const prefix={scene,objects,methods,active,meshes,lines,text};
        const {before,after}=source.scenes[key];
        assert.equal(new Set([...before.logs,...after.logs]).size,before.logs.length+after.logs.length);
        study.scenes[key]={...prefix,before:capture(before,key),after:capture(after,key)};
    }
    return study;
}

export function compareFrames(study=json(file)){
    assert.equal(study.traceSha256,hash(trace));
    assert.equal(study.runner,'Lens Studio Simulator');
    assert(study.baseline!==study.candidate);
    const result={};
    for(const [key,expected] of Object.entries(schema)){
        const {scene,objects,methods,active,meshes,lines,text,before,after}=study.scenes[key];
        assert.deepEqual([scene,objects,methods,active,meshes,lines,text],expected);
        assert.equal(before.sceneSha256,after.sceneSha256);
        assert.equal(before.unity,after.unity);
        assert.notEqual(before.scriptSha256,after.scriptSha256);
        const n=before.runs.length;
        assert(n>=3&&n%2===1&&after.runs.length===n);
        const metrics=['game','draw','hands',...(key==='gestures'?['ui','pointer']:[])];
        const summarize=version=>{
            assert(version.packageBytes>0&&version.packageBytes<=25000000);
            for(const k of ['scene','script','package','program'])assert.match(version[k+'Sha256'],/^[a-f0-9]{64}$/);
            const stats={};
            for(const name of metrics){
                const rows=version.runs.map(x=>x[name]);
                for(const {count,medianMs,p95Ms,meanMs} of rows){
                    assert.equal(count,name==='hands'?240:120);
                    assert(medianMs>0&&p95Ms>=medianMs&&meanMs>0);
                    assert(Number.isFinite(medianMs+p95Ms+meanMs));
                }
                stats[name]={median:median(rows.map(x=>x.medianMs)),p95:median(rows.map(x=>x.p95Ms)),
                    average:round(rows.reduce((s,r)=>s+r.meanMs,0)/n)};
            }
            return stats;
        };
        const a=summarize(before),b=summarize(after);
        result[key]={scene,frames:n*120,before:a,after:b,
            reduction:Math.round((1-b.game.median/a.game.median)*100)};
    }
    return result;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const captureIndex=process.argv.indexOf('--capture');
    const study=captureIndex>=0?frameStudy(json(process.argv[captureIndex+1])):json(file);
    const summary=compareFrames(study);
    if(captureIndex>=0&&process.argv.includes('--write'))writeFileSync(file,JSON.stringify(study,null,2)+'\n');
    for(const r of Object.values(summary))console.log(r.scene,r.frames+' ticks/build',r.before.game,r.after.game,r.reduction+'% less median CPU time');
}
