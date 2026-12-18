// Compare two independent Unity builds with and without scripted input.
// Private scene bytes stay in the local import. Only hashes leave this tool.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Script} from 'node:vm';
import {checkClips} from './track-check.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const path=join(root,'Validation','sample-pairs.json');
const read=file=>readFileSync(file,'utf8');
const hash=data=>createHash('sha256').update(data).digest('hex');
const empty=read(join(root,'Playground/Packages/com.polyspecs.bridge/Runtime~/extension.js'));
const xr={start:'XRStarter',ui:'XRWorldUI',keys:'XRKeys',hands:'XRHandsDemo',
    visualizer:'HandRigTrace',gestures:'HandRigTrace'};
const puzzles={gem:'GemTrace',farm:'FarmTrace'};
const keys=Object.keys({...xr,...puzzles});
// Counts in the source samples, independent of the exporter. The two rig
// clients contain no clips and must strip both sound libraries.
const clips={start:1,ui:1,keys:2,hands:5,visualizer:0,gestures:0,gem:11,farm:37};
const streams=new Set(['keys','hands','gem','farm']);

export function sampleObserver(key){
    assert(keys.includes(key),'Unknown sample');
    const interop=name=>read(join(root,'Validation/Interop',name+'.js'));
    const name=xr[key]||puzzles[key];
    const common=xr[key]&&name!=='HandRigTrace'?
        read(join(root,'tools/hands.mjs')).replace('export function','function')+interop('XRInput'):'';
    const observer=common+interop(name);
    new Script(observer,{filename:name+'.js'});
    return observer;
}

export function comparePrograms(launch,replay,observer){
    const i=replay.indexOf(observer);
    assert(i>=0&&i===replay.lastIndexOf(observer),'Expected exactly one current input observer');
    assert(!launch.includes(observer),'Launch contains a test observer');
    // A string replacement would interpret $& and similar sequences.
    const rebuilt=replay.slice(0,i)+empty+replay.slice(i+observer.length);
    assert(rebuilt===launch,'Runtime, configuration or program differs outside the observer');
    return {launch:hash(launch),replay:hash(replay),observer:hash(observer),extension:hash(empty)};
}

function labels(key){
    if(key==='gem')return ['gem-scenes','gem-swipe'];
    if(key==='farm')return ['harvest-scenes','harvest-walk'];
    const replay={visualizer:'xr-hand-visualizer',gestures:'xr-gestures-poses'}[key];
    return ['xr-'+key,replay||'xr-'+key+'-input'];
}
function results(key){
    return labels(key).map(label=>{
        const result=JSON.parse(read(join(root,'Validation/simulator',label+'.json')));
        assert.equal(result.label,label);
        assert.equal(result.runner,'Lens Studio Simulator');
        assert.equal(result.mode,'Standalone');
        assert.equal(result.packageId,'dev.polyspecs.trial.'+({gem:'init',farm:'mainmenu'}[key]||key));
        assert(result.signatureVerified&&result.packageBytes>0&&result.packageBytes<=25000000);
        assert(result.checkpoints.some(x=>x.startsWith('60 frames |')));
        return result;
    });
}

// A texture ID models a Unity object. The exporter stores one PNG per
// image, so identical sheets can also be referenced via textureInfo.image.
export function verifyBakedEffects(scene,expected,flowCount){
    const sheets=Object.values(scene.graphs).map(entry=>entry.clip);
    assert.equal(sheets.length,expected);
    let flows=0;
    function check(id){
        assert.equal(typeof id,'string');
        const info=scene.textureInfo[id];
        assert(info&&Number.isSafeInteger(info.width)&&info.width>0&&Number.isSafeInteger(info.height)&&info.height>0);
        const png=scene.textures[info.image??id];
        assert(typeof png==='string','Missing texture image');
        const data=Buffer.from(png,'base64');
        assert(data.length>=33&&data.toString('hex',0,16)==='89504e470d0a1a0a0000000d49484452','Invalid effect PNG');
        assert.equal(data.readUInt32BE(16),info.width);
        assert.equal(data.readUInt32BE(20),info.height);
        return info;
    }
    for(const clip of sheets){
        assert(clip&&Array.isArray(clip.frames)&&clip.frames.length>0,'Missing effect frames');
        const color=check(clip.texture);
        if(clip.flow!=null&&clip.flow!==false){
            const field=check(clip.flow);
            assert.equal(field.width,color.width);
            assert.equal(field.height,color.height);
            flows++;
        }
    }
    assert.equal(flows,flowCount,'Unexpected number of refraction maps');
}

function snapshot(project,key){
    const inputs=xr[key]?['xr-'+key,'xr-'+key+'+']:['full','trace'];
    const builds=realpathSync(join(project,'Builds'));
    const dirs=inputs.map(k=>{
        const d=realpathSync(read(join(builds,'latest-'+k+'.txt')).trim());
        assert.equal(dirname(d),builds,'Expected an export in the local Builds directory');
        return d;
    });
    assert.notEqual(dirs[0],dirs[1]);
    const records=results(key);
    if(puzzles[key])verifyBakedEffects(JSON.parse(read(join(dirs[0],'scene.json'))),
        key==='gem'?23:31,key==='gem'?11:0);
    const audio=[];
    const scripts=dirs.map((dir,i)=>{
        const report=JSON.parse(read(join(dir,'report.json')));
        const expected=records[i];
        const file=readFileSync(join(dir,'PolySpecs.spk'));
        assert(report.accepted&&report.signatureVerified);
        assert.equal(report.packageId,expected.packageId);
        assert.equal(report.packageBytes,file.length);
        assert.equal(file.length,expected.packageBytes);
        assert.equal(report.sha256,hash(file));
        assert.equal(report.sha256,expected.packageSha256);
        const {metadata,content,streams}=checkClips(dir,clips[key],report,{requireVorbis:['gem','farm','hands'].includes(key)});
        audio.push({...metadata,content,streams});
        const script=read(join(dir,'Project/Assets/Bridge.js'));
        assert.equal(hash(script),expected.scriptSha256);
        return script;
    });
    function common(name){
        const files=dirs.map(d=>readFileSync(join(d,name)));
        assert(files[0].length>0&&files[0].equals(files[1]),key+' differs in '+name);
        return hash(files[0]);
    }
    assert.deepEqual(audio[0],audio[1],key+' audio differs');
    return {key,scene:common('scene.json'),methods:common('methods.js'),audio:audio[0],
        ...comparePrograms(...scripts,sampleObserver(key))};
}

export function verifyPairs(entries=JSON.parse(read(path))){
    assert.deepEqual(entries.map(pair=>pair.key),keys);
    const failures=[];
    for(const item of entries){
        const [launch,replay]=results(item.key);
        assert.notEqual(launch.packageSha256,replay.packageSha256);
        assert.equal(item.launch,launch.scriptSha256);
        assert.equal(item.replay,replay.scriptSha256);
        assert.equal(item.observer,hash(sampleObserver(item.key)));
        assert.equal(item.extension,hash(empty));
        const a=item.audio;
        assert.equal(a.clips,clips[item.key]);
        assert.equal(a.streams,streams.has(item.key));
        assert.match(a.content,/^[a-f0-9]{64}$/);
        for(const k of ['stereo','pcm','vorbis','bytes','rate'])assert(Number.isSafeInteger(a[k])&&a[k]>=0);
        assert.equal(a.pcm+a.vorbis,a.clips);
        assert(a.stereo<=a.clips);
        assert.equal(a.clips>0,a.bytes>0);
        assert.equal(a.clips>0,a.rate>0);
        assert.equal(a.clips===0,a.content===hash(''));
        if(puzzles[item.key]||item.key==='hands')assert(a.vorbis>0);
        for(const field of ['scene','methods','launch','replay'])assert.match(item[field],/^[a-f0-9]{64}$/);
        for(const field of ['unity','objects','scripts','methods','triangles','textures','meshCount'])
            assert.equal(launch[field],replay[field],item.key+' '+field);
        // Program identity and a passing gameplay result are independent.
        for(const r of [launch,replay])if(r.errors||r.status==='failed')failures.push(r.label);
    }
    return failures;
}

function stage(project,items){
    const dir=join(realpathSync(project),'AgentScripts');
    assert(existsSync(join(project,'ProjectSettings','ProjectVersion.txt')),'Expected a Unity project');
    mkdirSync(dir,{recursive:true});
    assert.equal(realpathSync(dir),dir);
    for(const key of items){
        const file=join(dir,xr[key]?'Trace-'+key+'.js':puzzles[key]+'.js');
        const text=sampleObserver(key);
        if(existsSync(file))assert(realpathSync(file)===file&&read(file)===text,
            'Keep your local changes or move the old observer before staging '+key);
        else writeFileSync(file,text,{flag:'wx'});
    }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [mode,xrProject,gem,farm]=process.argv.slice(2);
    if(mode==='--record-pair'){
        const [,key,project,...extra]=process.argv.slice(2);
        assert(keys.includes(key)&&project&&extra.length===0,'Supply a known pair key and its local Unity project');
        // Other projects can have independent release schedules. Preserve
        // their proofs and recheck the entire manifest before writing it.
        const entries=JSON.parse(read(path));
        assert.deepEqual(entries.map(row=>row.key),keys);
        entries[keys.indexOf(key)]=snapshot(project,key);
        verifyPairs(entries);
        writeFileSync(path,JSON.stringify(entries,null,2)+'\n');
    }else if(mode==='--stage'||mode==='--record'){
        assert(xrProject&&gem&&farm,'Supply local XR, Gem and Harvest Unity project paths, in order');
        if(mode==='--stage'){
            stage(xrProject,Object.keys(xr));stage(gem,['gem']);stage(farm,['farm']);
        }else{
            const entries=keys.map(key=>snapshot(key==='gem'?gem:key==='farm'?farm:xrProject,key));
            verifyPairs(entries);
            writeFileSync(path,JSON.stringify(entries,null,2)+'\n');
        }
    }else assert(!mode||mode==='--verify','Expected --stage, --record, --record-pair or --verify');
    if(mode!=='--stage'){
        const failed=verifyPairs();
        console.log(keys.length+' matching program pairs. Failed Simulator runs: '+(failed.join(', ')||'none'));
    }
}
