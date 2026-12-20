// Compare every stage of a signed Lens with independent measurements
// written by the Unity macOS player from the same client and input assets.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const base='Validation';
const steps=[
    ["QueuedLanguage",1,5],
    ["StartLanguage",0,6],
    ["ReadLanguage",3,6],
    ["Properties",24,24],
    ["Listeners",9,7],
    ["Templates",13,26],
    ["Cloning",6,9],
    ["Attached",4,30],
    ["Posted",1,8],
    ["Overrides",3,36],
    ["Components",4,6],
    ["ComponentEdits",1,6],
    ["ReplaceComponent",6,3],
    ["RemoveComponent",4,5],
    ["Definitions",5,26],
    ["Arguments",9,20],
    ["Computed",15,23],
    ["DynamicBlocks",4,29],
    ["FixedBlocks",4,29],
    ["Gzip",4,7],
    ["Deflate",4,5],
    ["CreateArchive",1,27],
    ["Entries",8,65],
    ["EditArchive",5,2],
    ["MeshSetup",0,0],
    ["MeshRead",4,17],
    ["MeshClear",1,5],
    ["MeshFinish",1,2],
    ["TableKeys",18,321],
    ["Stores",10,8],
    ["Pooling",3,1],
    ["Visit",5,4],
    ["FormatCalls",9,36],
    ["Strings",2,27],
    ["MathFamilies",19,23],
    ["Locales",11,15],
    ["LocaleFlip",7,42],
    ["LocaleFallback",7,25],
    ["LocaleStop",3,3],
    ["Variables",4,7],
    ["VariableSwap",1,6],
    ["VariableRead",1,7],
    ["Channels",23,5],
    ["AudioMessages",786,1550],
    ["TimerSetup",3,0],
    ["TimerPending",1,0],
    ["TimerRepeat",1,0],
    ["TimerDone",3,4],
    ["TimerDetach",1,0],
    ["TimerAttach",1,0],
    ["TimerWait",1,0],
    ["TimerEnd",1,4],
    ["GradientValues",9,119],
    ["SurfaceStyles",6,224],
    ["SurfaceReset",3,3],
    ["SurfaceDefault",2,1],
    ["GridSetup",8,201],
    ["GridLayout",4,33],
    ["GridReplacement",2,33],
    ["StyleSheetSetup",0,0],
    ["StyleSheetFirst",1,137],
    ["StyleSheetSecond",1,135],
    ["StyleSheetClear",4,0],
    ["FixedRecords",100,107],
    ["Ranges",1,105],
    ["EditableRanges",2,46],
    ["CollectionControls",0,17],
    ["CollectionEdits",2,97],
    ["CollectionArrays",2,71],
    ["CollectionClose",1,13],
    ["PanelSize",0,0],
    ["PanelCamera",12,12],
    ["WeatherChoices",2,110],
    ["CustomField",4,68],
    ["FieldRules",0,26],
    ["AuthoredFields",4,46],
    ["PrepareCard",3,27],
    ["MeasureCard",4,21],
    ["ResizeCard",3,14]
];
const key='Accessor',label='accessor';
const checks=steps.reduce((n,p)=>n+p[1],0),values=steps.reduce((n,p)=>n+p[2],0);
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const title=key+' | '+checks+' checks, '+values+' measurements PASS';
function assets(){
    const files=['Editor/AccessorExport.cs','Runtime/AccessorCapture.cs','Runtime/AccessorTrial.cs','Runtime/ToneGenerator.cs','Runtime/BranchTrial.cs',
        'Interop/AccessorTrace.js',...['Dial.cs','Counter.cs','Board.uxml','Control.uxml','Needle.uxml','Card.uxml','Gallery.uss'].map(x=>'Panels/'+x)];
    return Object.fromEntries(files.map(x=>[x,hash(join(base,x))]));
}
function samples(bytes){
    assert.equal(typeof bytes,'string');
    assert.equal(bytes.length,Math.ceil(4*values/3)*4);
    const data=Buffer.from(bytes,'base64');
    assert.equal(data.toString('base64'),bytes);
    assert.equal(data.length,4*values);
    return data;
}
export function verifyAccessor(proof){
    requireComparison(proof,label,label);
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.checkpoints.filter(x=>x===title).length,1);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
    assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    const q=proof.comparison;
    assert.equal(q.player,'StandaloneOSX');
    assert.deepEqual(q.sources,assets());
    assert.deepEqual(q.phases,steps);
    const a=samples(q.reference),b=samples(q.simulator);
    let cursor=0;
    for(const [name,,count] of steps){
        for(let i=0;i<count;i++,cursor+=4){
            const expected=a.readFloatLE(cursor);
            assert(Number.isFinite(expected)&&expected===b.readFloatLE(cursor),name+' difference at '+i);
        }
    }
    assert.equal(cursor,a.length);
    assert(a.some(x=>x!==0));
    return {phases:steps.length,checks,values};
}
export function captureAccessor(lines,proof,folder){
    const dir=resolve(folder,'..'),lab=resolve(dir,'../..');
    assert.match(basename(dir),/^AccessorCase-[a-f0-9]{32}$/);
    const sources=assets();
    for(const [name,id] of Object.entries(sources)){
        if(name.startsWith('Interop/'))continue;
        const target=name.startsWith('Editor/')?'AgentScripts':'Assets/AccessorCases';
        assert.equal(hash(join(lab,target,basename(name))),id,name);
    }
    const code=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    const trace=readFileSync(join(base,'Interop/AccessorTrace.js'),'utf8').trim();
    assert(code.includes(trace),'The captured probe differs from the checked-in driver');
    const log=readFileSync(join(dir,'capture.log'),'utf8').split(/\r?\n/);
    assert(log.some(x=>x.trim()==='Accessor measurements '+checks+' '+values+' True'));
    const raw=readFileSync(join(dir,label+'.values'));
    assert.equal(raw.length,4*values+4);
    assert.equal(raw.readInt32LE(0),checks);
    const rows=lines.filter(l=>l.startsWith(key+' phase '));
    const ends=readFileSync(join(dir,label+'.phases'));
    assert.equal(ends.length,steps.length*8);
    assert.equal(rows.length,steps.length);
    let n=0,m=0;
    const phases=steps.map(([name],i)=>{
        const a=ends.readInt32LE(i*8),b=ends.readInt32LE(i*8+4);
        assert.equal(rows[i],key+' phase '+i+' '+a+' '+b);
        const item=[name,a-n,b-m];n=a;m=b;
        return item;
    });
    proof.comparison={player:'StandaloneOSX',sources,phases,reference:raw.subarray(4).toString('base64'),
        simulator:readTrace(lines,key,4*values).toString('base64')};
    verifyAccessor(proof);
}
