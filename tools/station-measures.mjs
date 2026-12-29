// Original Unity XR Interaction Toolkit Examples. Observers send tracked
// hand poses. These checks cover game outcomes, not visual equivalence or
// headset performance.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,mkdirSync,lstatSync,realpathSync,unlinkSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {requireSimulation} from './simulator-receipt.mjs';

const text=file=>readFileSync(file,'utf8');
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const read=file=>JSON.parse(text(file));
const lock='Validation/stations.lock.json';
const samples={
    '01':['Lever','Slider','PushButton'].flatMap(name=>['input','value 1','value 2','release'].map(k=>name+' '+k)),
    '02':['InstantTracking','KinematicCube','VelocityTrackedCube','RibbonStick']
        .flatMap(name=>['mode','hold','lift','gravity'].map(k=>name+' '+k)),
    '03':['first grip','first activation reader','lift','two grips','second activation reader',
        'aim','single grip restored','release','activation released'],
    '04':['Red','Violet'].flatMap(color=>['grasp','refill','over cell','socket','alignment'].map(k=>color+' '+k)),
    '08':['physical button','lifted prize','left grip','over chute','released','tray','retrieve','outside cabinet'],
    '09':['locked','key grasp','key seated','held hinge','turnable key','unlocked','latch grasp','unlatched','pull','released handle']
};
const timings={'01':154,'02':204,'03':67,'04':80,'09':159};
const source=id=>'Validation/Interop/Station'+id+'.js';
const combined='Validation/Interop/StationTrace.js';
const builder='Validation/Editor/StationsBuild.cs';
function content(id){
    assert(Object.hasOwn(samples,id));
    return 'const station='+JSON.stringify(id)+';\n'+text(combined).replace('        // ACTIONS',text(source(id)).trimEnd().replace(/^(.+)$/gm,'        $1'));
}
const sources=id=>Object.fromEntries([lock,builder,combined,source(id)].map(f=>[f,hash(f)]));
function project(lab){
    const p=read(lock);
    assert.equal(p.repository,'Unity-Technologies/XR-Interaction-Toolkit-Examples');
    assert.equal(p.commit,'881f7e197c7b0958621ebd1a05f249bbe254d36f');
    assert.equal(p.unity,'6000.7.1f1');
    assert.equal(Object.keys(p.files).length,547);
    for(const [file,digest] of Object.entries(p.files)){
        const target=resolve(lab,file);
        assert(target.startsWith(resolve(lab,'Assets')+'/')&&realpathSync(target)===target);
        assert.equal(hash(target),p.migrations[file]||digest,file);
    }
    assert.equal(hash(join(lab,'AgentScripts/StationsBuild.cs')),hash(builder));
}
function positions(p){
    assert(Array.isArray(p)&&p.length===3&&p.every(Number.isFinite));
    return p;
}
const distance=(a,b)=>Math.hypot(...positions(a).map((x,i)=>x-positions(b)[i]));
function validateOutcomes(id,v){
    switch(id){
        case '01':
            for(const i of [0,4,8]){
                // Hover is measured before the pinch. During a near selection
                // XR's NearFarInteractor no longer casts against the held control.
                assert.deepEqual(v[i],i===8?[[2],[],[2],[]]:[[2],[],[],[2]]);
                assert.deepEqual(v.slice(i+1,i+3),i===0?[0,1]:[1,0]);
                assert.deepEqual(v[i+3],[[2],[],0]);
            }
            break;
        case '02':
            for(const [k,mode] of [2,1,0,1].entries()){
                const [m,a,b,c]=v.slice(4*k,4*k+4);
                assert.equal(m,mode);
                assert(distance(positions(a).map((x,i)=>x+[.06,.25,.04][i]),b)<.04);
                assert(positions(c)[1]<b[1]-.15&&Math.abs(c[1]-a[1])<.15);
            }
            break;
        case '03':
            assert.equal(v[1],2);
            assert(positions(v[2])[1]>positions(v[0])[1]+.2);
            assert.equal(v[3],2);
            assert.equal(v[4],1);
            assert(distance(v[5],[.62134,.10356,.77667])<.03);
            assert(distance(v[6],v[2])<.04);
            positions(v[7]);
            assert.equal(v[8],0);
            break;
        case '04':
            for(const [k,c] of ['Red','Violet'].entries()){
                const [peg,refill,at,cell,error]=v.slice(5*k,5*k+5);
                assert.equal(peg,'Peg'+c+'(Clone)');assert.equal(refill,peg);
                positions(at);
                assert.equal(cell,'[PerlerMachine] Attach '+(k?'(10,9)':'(7,8)'));
                assert(Number.isFinite(error)&&error>=0&&error<.005);
            }
            assert(distance(v[2],v[7])>.1);
            break;
        case '08':
            assert.deepEqual(v.slice(0,3),[1,'CowPrize','Joystick']);
            assert(positions(v[3])[2]<.03&&v[3][1]>1.5);
            assert.equal(v[4],0);
            assert(positions(v[5])[1]>.64&&v[5][1]<.97&&v[5][2]<.05);
            assert.equal(v[6],v[1]);
            assert(positions(v[7])[0]>v[5][0]+.5);
            break;
        case '09':
            assert.equal(v[1],'DoorKey');
            positions(v[2]);positions(v[6]);
            assert(Number.isFinite(v[3])&&v[3]>=0&&v[3]<.01);
            assert(v[4]>.9&&v[5]<.1&&v[7]<.1);
            assert(distance(v[0],v[8])>.3);
            assert.equal(v[9],0);
            break;
    }
}
function verifyInput(id,rows,n){
    assert(Array.isArray(rows)&&rows.length>0&&rows.length<=2*n);
    const last=[-1,-1,-1],grabs=new Set();
    let previous=0;
    for(const row of rows){
        assert(Array.isArray(row)&&row.length===7&&row.every(Number.isSafeInteger));
        const [frame,slot,x,y,z,held,degrees]=row;
        assert(slot===1||slot===2);
        assert(frame>=4&&frame<n&&frame>=previous&&frame>last[slot]);
        previous=frame;
        last[slot]=frame;
        assert(Math.abs(x)<=5000&&Math.abs(y)<=5000&&Math.abs(z)<=5000);
        assert(held===0||held===1);
        assert(degrees===0||id==='09'&&degrees>=-180&&degrees<=0);
        if(held)grabs.add(slot);
    }
    const bimanual=id==='08'||id==='03';
    assert.equal(last[1]>=0,bimanual);
    assert(last[2]>=0);
    assert.equal(grabs.has(1),bimanual);
    assert(grabs.has(2));
    if(id==='08')assert(rows.some(v=>v[1]===1&&v[5]===1&&rows.some(w=>w[0]===v[0]&&w[1]===2&&w[5]===0)));
    if(id==='09')assert(rows.some(v=>v[6]===-180));
    // Each participating hand has an open pose and enters the forward half-space.
    for(const slot of [1,2]){
        const frames=rows.filter(v=>v[1]===slot);
        if(!frames.length)continue;
        assert(frames.some(v=>v[4]>0));
        assert(frames.some(v=>!v[5]));
    }
}
// Selection alone does not demonstrate that a component's callbacks
// survived player linking. Check the exported receiver, method slot and
// implementation. Grid sockets also inherit part of their implementation.
function contracts(id){
    assert(Object.hasOwn(samples,id));
    const slots={};
    function add(receiver,names,implementation=receiver){
        for(const name of names.split(' '))slots[receiver+'.'+name]=implementation+'.'+name;
    }
    const t='XR.Interaction.Toolkit.',x='XR.Content.Interaction.',a='XR.Content.Animation.';
    add(t+'Samples.StarterAssets.DynamicMoveProvider','ComputeDesiredMove');
    if(id==='01'||id==='08'){
        for(const k of ['XRLever','XRSlider','XRPushButton'])add(x+k,'ProcessInteractable');
        add(x+'XRPushButton','IsHoverableBy');
    }
    if(['01','08','09'].includes(id))add(x+'XRKnob','ProcessInteractable');
    if(id!=='01')add(t+'Transformers.XRGeneralGrabTransformer','get_registrationMode OnLink Process OnGrab OnGrabCountChanged');
    if(id==='02'||id==='03')add(a+'AnimationEventActionFinished','OnStateExit');
    if(id==='03'){
        add(t+'Transformers.XRDualGrabFreeTransformer','get_registrationMode OnGrabCountChanged Process');
        add(a+'AnimationEventActionBegin','OnStateEnter');
    }
    if(id==='04'||id==='09')add(x+'XRLockSocketInteractor','CanHover CanSelect');
    if(id==='04'){
        add(x+'XRLockGridSocketInteractor','CanHover CanSelect');
        add(x+'XRLockGridSocketInteractor','OnSelectEntering OnSelectExiting GetAttachTransform',x+'XRGridSocketInteractor');
    }
    if(id==='08')add(x+'XRJoystick','ProcessInteractable');
    return slots;
}

// ContinuousMoveProvider.Update is linked as managed code. Check both
// virtual calls on this receiver in their actual order. A retained method
// name alone cannot show whether the player will reach the override.
function movement(scene,type,program){
    const base='XR.Interaction.Toolkit.Locomotion.Movement.ContinuousMoveProvider';
    const receiver=scene.types[type],update=receiver?.Update;
    const message='Missing station callback '+type+'.ComputeDesiredMove';
    assert(Number.isSafeInteger(update)&&update>=0&&scene.symbols[update]===base+'.Update',message);
    assert(scene.types.$bases?.[type]?.includes(base),message);
    assert(scene.nodes?.some(n=>n.active&&n.scripts?.some(s=>s.enabled&&s.type===type)),message);
    assert(typeof program==='string'&&program.trim(),message);
    const lines=program.trim().split(/\r?\n/);
    assert.equal(lines.length,scene.symbols.length,'Incomplete station program');
    const body=lines[update];
    const calls=[...body.matchAll(/(?:(r\d+)=)?R\.run\(R\.method\((\d+),(r\d+)\),\[\3,(r\d+)\]\)/g)];
    assert.equal(calls.length,2,message);
    assert(calls[0][1]&&!calls[1][1],'Unexpected movement dispatch order');
    const [compute,move]=calls.map(m=>scene.types.$dispatch?.[Number(m[2])]?.[type]);
    for(const n of [compute,move]){
        assert(Number.isSafeInteger(n)&&n>=0&&n<lines.length,message);
        assert(lines[n].includes('function(R,a){'),'Missing station method body');
    }
    assert.equal(scene.symbols[move],base+'.MoveRig','Unexpected implementation for '+type+'.MoveRig');
    return compute;
}

export function stationProgram(dir,id){
    const scene=read(join(dir,'scene.json')),program=text(join(dir,'methods.js'));
    assert(text(join(dir,'Project/Assets/Bridge.js')).includes(program.trim()),'Station program differs from Lens source');
    return stationCallbacks(scene,id,program);
}

export function stationCallbacks(scene,id,program){
    const result={};
    for(const [slot,body] of Object.entries(contracts(id))){
        const index=slot.lastIndexOf('.');
        const type=slot.slice(0,index),member=slot.slice(index+1),receiver=scene.types[type];
        const n=member==='ComputeDesiredMove'&&(receiver?.$provider||receiver?.Update!==undefined)?
            movement(scene,type,program):receiver?.['$'+member];
        assert(Number.isSafeInteger(n)&&n>=0&&n<scene.symbols.length,'Missing station callback '+slot);
        assert.equal(scene.symbols[n],body,'Unexpected implementation for '+slot);
        result[slot]=n;
    }
    return result;
}

function verifyCallbacks(id,callbacks,count){
    const slots=Object.keys(contracts(id)).sort();
    assert.deepEqual(Object.keys(callbacks).sort(),slots);
    assert.equal(new Set(Object.values(callbacks)).size,slots.length);
    for(const n of Object.values(callbacks))assert(Number.isSafeInteger(n)&&n>=0&&n<count);
}

export function verifyStation(proof){
    const id=proof.label.slice(-2);
    assert(Object.hasOwn(samples,id));
    requireSimulation(proof,'station'+id,'dev.polyspecs.stations.s'+id);
    assert.equal(proof.unity,'6000.7.1f1');
    assert(proof.nativeBytes&&proof.checkpoints.some(v=>v.includes('ready |')&&v.includes('PhysX')));
    assert.equal(proof.usage.emittedMethods,proof.methods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods&&proof.usage.reached>0);
    verifyCallbacks(id,proof.comparison.callbacks,proof.methods);
    const {checks,microseconds,rate}=proof.comparison;
    assert.deepEqual(proof.comparison.sources,sources(id));
    const n=microseconds.length;
    assert.equal(rate,30);
    verifyInput(id,proof.comparison.input,n);
    if(id==='08')assert(n>=300&&n<=396);
    else assert.equal(n,timings[id]);
    assert(microseconds.every(x=>Number.isSafeInteger(x)&&x>0));
    assert.equal(checks.length,samples[id].length);
    let frame=0;
    const values=checks.map((row,i)=>{
        const [key,num,at,label,value]=row;
        assert.equal(row.length,5);
        assert.equal(id,key);assert.equal(i+1,num);
        assert.equal(label,samples[id][i]);
        assert(Number.isInteger(at)&&at>=frame&&at<n);
        frame=at;
        assert(value!=null);
        return value;
    });
    if(id==='01')assert.deepEqual(checks.map(row=>row[2]),
        [15,31,48,53,65,81,98,103,115,131,148,153]);
    validateOutcomes(id,values);
    const last='Station '+id+' | '+checks.length+' checks, '+n+' frames PASS';
    assert.equal(proof.checkpoints.filter(v=>v===last).length,1);
    return {checks:checks.length,frames:n,fps:n*1e6/microseconds.reduce((a,b)=>a+b,0),
        p95Ms:microseconds.slice().sort((a,b)=>a-b)[Math.ceil(n*.95)-1]/1000};
}
export function captureStation(lines,proof,folder){
    const id=proof.label.slice(-2);
    assert(Object.hasOwn(samples,id));
    const dir=resolve(folder,'..'),lab=resolve(dir,'../../..');
    assert.match(basename(resolve(dir,'..')),/^Stations-[a-f0-9]{32}$/);
    assert.equal(basename(dir),id);
    project(lab);
    const scene=read(join(dir,'scene.json')),code=text(join(folder,'Assets/Bridge.js'));
    assert.equal(scene.name.startsWith('Station_'+id+'_'),true);
    assert(code.includes(content(id).trim()));
    const checks=[],microseconds=[],input=[];
    for(const line of lines){
        if(line.startsWith('Station input ')){
            const [,start,body]=/^Station input (\d+) (\[.+\])$/.exec(line)||[];
            assert.equal(start,String(input.length));
            const rows=JSON.parse(body);
            assert(Array.isArray(rows)&&rows.length>0&&rows.length<=20);
            input.push(...rows);
            continue;
        }
        if(line.startsWith('Station check '))checks.push(JSON.parse(line.slice(14)));
        if(!line.startsWith('Station intervals '))continue;
        const [,offset,block]=/^Station intervals (\d+) (\[[\d,]+\])$/.exec(line)||[];
        assert.equal(offset,String(microseconds.length));
        const us=JSON.parse(block);
        assert(us.length>0&&us.length<=70);
        microseconds.push(...us);
    }
    proof.comparison={sources:sources(id),rate:30,checks,microseconds,input,callbacks:stationProgram(dir,id)};
    return verifyStation(proof);
}

export function stationInputs(lab,action){
    assert(['--prepare','--live','--clear-inputs'].includes(action),'Unknown input mode');
    const dest=join(lab,'Inputs');
    assert.equal(realpathSync(lab),lab);
    mkdirSync(dest,{recursive:true});
    assert.equal(realpathSync(dest),dest);
    const files=[['Stations.txt',Object.keys(samples).join(' ')+'\n']];
    for(const id of Object.keys(samples))files.push(['Station'+id+'.js',content(id)]);
    // Check all the paths before touching any files, including broken links.
    for(const [file,script] of files){
        const target=join(dest,file);
        const stat=lstatSync(target,{throwIfNoEntry:false});
        if(!stat)continue;
        assert(stat.isFile()&&text(target)===script,'Unrelated file '+target);
        assert(action!=='--live'||file==='Stations.txt','Replay installed. Run --clear-inputs before --live.');
    }
    for(const [file,script] of files){
        const target=join(dest,file);
        if(action==='--clear-inputs'){
            if(existsSync(target))unlinkSync(target);
        }else if((file==='Stations.txt'||action==='--prepare')&&!existsSync(target)){
            writeFileSync(target,script,{flag:'wx'});
        }
    }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const lab=resolve('.work/Unity67/Stations'),action=process.argv[2];
    if(action){
        assert.equal(process.argv.length,3);
        project(lab);
        stationInputs(lab,action);
    }else{
        assert(!action);
        for(const id of Object.keys(samples)){
            const result=verifyStation(read('Validation/simulator/station'+id+'.json'));
            console.log(id,result.checks+' checks',result.frames+' frames',result.fps.toFixed(2)+' fps',result.p95Ms+' ms p95');
        }
    }
}
