// Compare the actual exported C# Pose method with Unity Play Mode observations.
// Capture inputs independently of event timing. The interactive trace checks
// the rest of the loop including the input pipeline, game logic and restart.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {play} from './runtime.mjs';

const path='Validation/Fixtures/rail/reference.json';
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const source='Playground/Assets/BridgeChecks/PlayMode/PocketRailChecks.cs';
const game='Playground/Packages/com.polyspecs.samples/Runtime/PocketRail.cs';
const animation='Playground/Packages/com.polyspecs.samples/Editor/PocketRailBuilder.cs';
function hashes(){return {test:sha(source),game:sha(game),animation:sha(animation)}}

export function compareRail(write=false){
    let entry;
    if(write){
        const {data}=JSON.parse(readFileSync('Playground/Builds/Tests/rail-unity.json'));
        entry={source:'Unity Play Mode, PocketRailChecks.SwitchLinesAndDeliverFiveParcels at 60 Hz',
            fields:['progress','blend','x','y'],hashes:hashes(),data};
    }else entry=JSON.parse(readFileSync(path));
    assert.deepEqual(entry.hashes,hashes(),'Run PocketRailChecks and refresh its reference');
    assert.deepEqual(entry.fields,['progress','blend','x','y']);
    const {data}=entry;
    assert(data.length%4===0&&data.length>=320*4);
    const {state,doc,tick,script}=play('pocket-rail');
    tick(3);
    const g=script('PocketRail');
    const pose=doc.symbols.indexOf(g.$type+'.Pose');
    assert(pose>=0&&g.sunLine.name==='Sun'&&g.moonLine.name==='Moon');
    let peak=0,total=0,prev=-1,transitions=0;
    for(let i=0;i<data.length;i+=4){
        const [progress,blend,x,y]=data.slice(i,i+4);
        assert(progress>prev&&progress<=1&&blend>=0&&blend<=1&&Number.isFinite(x)&&Number.isFinite(y));
        if(blend>0&&blend<1)transitions++;
        g.progress=progress;
        g.blend=blend;
        state.run(pose,[g]);
        const p=g.train.$node.p;
        const error=Math.hypot(x-p.x,y-p.y);
        assert(error<.00061,'Train displaced by '+error*1000+' mm at '+progress);
        peak=Math.max(peak,error);total+=error;prev=progress;
    }
    assert(prev>.77&&transitions>=10);
    if(write){
        mkdirSync('Validation/Fixtures/rail',{recursive:true});
        writeFileSync(path,JSON.stringify(entry)+'\n');
    }
    return {frames:data.length/4,transitions,peakMm:peak*1000,meanMm:total*4000/data.length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
    console.log(compareRail(process.argv.includes('--write')));
