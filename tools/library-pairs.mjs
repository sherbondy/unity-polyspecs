// Repeat a live-clock comparison against the same original Unity scenes.
// Keep raw, signed-run receipts. No aggregation until every pair is checked.
import {strict as assert} from 'node:assert';
import {readFileSync,writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {paceScenes,verifyPace} from './library-pace.mjs';
import {compareFrameRuns} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const root=fileURLToPath(new URL('../Validation/',import.meta.url));
const read=path=>JSON.parse(readFileSync(path));
const archive=join(root,'library-pairs.json');
const window={skip:60,count:240,target:30};
const run=p=>({source:p.runner,clock:p.comparison.clock,entries:p.comparison.entries});
const series=['control','measure'];

export function verifyPairs(records,id,reference){
    assert(paceScenes.includes(id));
    assert.equal(records.length,3,'Expected three recorded pairs');
    const seen=new Set(),builds=new Map();
    const pivots=records.map(({control,measure})=>{
        for(const [key,proof] of Object.entries({control,measure})){
            verifyPace(proof,id,reference);
            const current=[proof.packageSha256,proof.scriptSha256,proof.packageBytes,proof.nativeBytes,
                proof.comparison.sceneSha256,proof.comparison.preparedSha256,proof.comparison.preparedSceneCount];
            if(!builds.has(key))builds.set(key,current);
            else assert.deepEqual(current,builds.get(key),'Rebuild between captures');
            const data=JSON.stringify(proof.comparison.entries);
            assert(!seen.has(data),'Repeated capture');
            seen.add(data);
        }
        assert.notEqual(control.packageSha256,measure.packageSha256);
        assert.notEqual(control.scriptSha256,measure.scriptSha256);
        assert.equal(control.nativeBytes,measure.nativeBytes);
        return [run(control),run(measure)];
    });
    const summary=compareFrameRuns(pivots.map(p=>p[0]),pivots.map(p=>p[1]),window);
    // Spawns and despawns may vary with wall time. Preserve this distinction
    // in the output instead of claiming each run did the same amount of work.
    summary.pairs.forEach((pair,i)=>{
        const {control,measure}=records[i];
        pair.matchingActivity=isDeepStrictEqual(control.comparison.sampled,measure.comparison.sampled);
    });
    return summary;
}

export function libraryPairs(data=read(archive)){
    assert.deepEqual(Object.keys(data),paceScenes);
    return paceScenes.map(id=>{
        const render=read(join(root,'unity67-library/simulator/render-'+id+'.json'));
        const recordings=data[id];
        const summary=verifyPairs(recordings,id,render);
        return {id,recordings,summary};
    });
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const folders=process.argv.slice(2);
    if(folders.length)assert.equal(folders.length,6,'Supply control and candidate folders for three consecutive pairs');
    const data=folders.length?Object.fromEntries(paceScenes.map(id=>[id,[0,2,4].map(offset=>
        Object.fromEntries(series.map((key,i)=>[key,read(join(folders[offset+i],'pace-'+id+'.json'))])))])):read(archive);
    const results=libraryPairs(data);
    if(folders.length){
        // No scene data or paths in the public results.
        const text=JSON.stringify(data,null,2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g,'[$1,$2]');
        assert(!/\/Users\/|\/home\/|Assets\/|\.work\/|Bearer |[a-zA-Z]:\\\\/.test(text));
        assert.deepEqual(JSON.parse(text),data);
        writeFileSync(archive,text+'\n');
        for(const {id,recordings} of results)
            writeFileSync(join(root,'simulator/pace-'+id+'.json'),JSON.stringify(recordings[0].measure,null,2)+'\n');
    }
    for(const {id,summary:{pairs,medianChange,meetsRate,meetsP95}} of results){
        const f=x=>x.toFixed(3);
        console.log(id,'frame Δ',f(medianChange.frameP95Ms),'ms, tick Δ',f(medianChange.tickP95Ms),
            'ms, after fps',pairs.map(p=>f(p.after.fps)).join(', '),'activity matches',pairs.filter(p=>p.matchingActivity).length,'all rates',meetsRate,'all p95',meetsP95);
    }
}
