import {readFileSync,realpathSync,mkdtempSync,writeFileSync,readdirSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySamples} from '../tools/player-measures.mjs';
import {verifyStation,stationInputs,stationCallbacks} from '../tools/station-measures.mjs';

test('live XR exports require all six generated replay scripts to be absent',t=>{
    const lab=mkdtempSync(join(realpathSync(tmpdir()),'ps-stations-'));
    t.after(()=>rmSync(lab,{recursive:true,force:true}));
    const folder=join(lab,'Inputs'),list=()=>readdirSync(folder).sort();
    stationInputs(lab,'--prepare');
    const prepared=list();
    assert.equal(prepared.length,7);
    assert.throws(()=>stationInputs(lab,'--live'),/Replay installed/);
    assert.deepEqual(list(),prepared);
    stationInputs(lab,'--clear-inputs');
    stationInputs(lab,'--live');
    assert.deepEqual(list(),['Stations.txt']);
    assert.equal(readFileSync(join(folder,'Stations.txt'),'utf8'),'01 02 03 04 08 09\n');
    const trace=join(folder,'Station09.js');
    symlinkSync('missing-input',trace);
    assert.throws(()=>stationInputs(lab,'--live'),/Unrelated file/);
    rmSync(trace);
    writeFileSync(trace,'private capture');
    for(const mode of ['--prepare','--clear-inputs','--live']){
        assert.throws(()=>stationInputs(lab,mode),/Unrelated file/);
        assert.deepEqual(list(),['Station09.js','Stations.txt']);
        assert.equal(readFileSync(trace,'utf8'),'private capture');
    }
});

const read=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
function refuse(proof,verify,edits){
    for(const edit of edits){
        const item=structuredClone(proof);
        edit(item,item.comparison);
        assert.throws(()=>verify(item),String(edit));
    }
}

test('XRI selects on a Unity player and in a signed Lens with identical inputs',()=>{
    const r=read('xr-selection');
    const {checks,count,peak}=verifySamples(r);
    assert.deepEqual([checks,count],[145,1382]);
    assert(peak<=.00005);
    function alter(c,name,i,value){
        const bytes=Buffer.from(c[name],'base64');
        bytes.writeFloatLE(value,i*4);
        c[name]=bytes.toString('base64');
    }
    refuse(r,verifySamples,[
        p=>p.signatureVerified=false,p=>p.methods--,p=>p.usage.entered=0,p=>p.packageId='dev.polyspecs.tests.deformation',
        (_,q)=>q.count--,(_,q)=>q.sources={},(_,q)=>q.reference=q.reference.slice(4),
        (_,q)=>q.player='Editor',(_,q)=>alter(q,'reference',1018,Infinity),(_,q)=>alter(q,'simulator',1381,2),
        (_,q)=>{for(const k of ['reference','simulator'])alter(q,k,1268,1)},
        (_,q)=>{for(const k of ['reference','simulator'])alter(q,k,1334,.26)}
    ]);
});

test('XR station callback verification rejects stripped or misdirected movement',()=>{
    const type='XR.Interaction.Toolkit.Samples.StarterAssets.DynamicMoveProvider';
    const key=type+'.ComputeDesiredMove',scene={types:{[type]:{}},symbols:[key]};
    assert.throws(()=>stationCallbacks(scene,'02'),/Missing station callback .*ComputeDesiredMove/);
    scene.types[type].$ComputeDesiredMove=0;
    scene.symbols[0]='Wrong.Method';
    assert.throws(()=>stationCallbacks(scene,'02'),/Unexpected implementation .*ComputeDesiredMove/);
});

const sessions=[
    ['01',12,v=>v[2][4]=0],
    ['02',16,v=>v[2][4]=v[1][4]],
    ['03',9,v=>v[3][4]=1],
    ['04',10,v=>v[8][4]=v[3][4]],
    ['08',8,v=>v[5][4][1]=2],
    ['09',10,v=>v[5][4]=1]
];
for(const [id,n,wrongOutcome] of sessions){
    test('XR Examples '+id+' verifies every step, input source and time interval',()=>{
        const r=read('station'+id);
        const q=verifyStation(r);
        assert.equal(q.checks,n);
        if(id==='03')refuse(r,verifyStation,[
            (_,c)=>c.checks[1][4]=0,(_,c)=>c.checks[4][4]=2,(_,c)=>c.checks[8][4]=1
        ]);
        assert(q.frames>=60&&q.fps>0&&q.p95Ms>0);
        refuse(r,verifyStation,[
            p=>p.packageId='dev.polyspecs.stations.s00',p=>p.unity='6000.2.1f1',p=>p.warningCount++,
            p=>p.signatureVerified=false,p=>p.nativeBytes=0,p=>p.usage.reached=0,
            p=>p.checkpoints=p.checkpoints.filter(s=>!s.endsWith(' PASS')),
            (_,c)=>c.sources={},(_,c)=>c.rate=60,(_,c)=>c.microseconds.length=59,
            (_,c)=>c.microseconds[1]=0,(_,c)=>c.microseconds[0]=Infinity,(_,c)=>c.microseconds[20]=.41,
            (_,c)=>c.input=[],(_,c)=>c.input[0][1]=3,(_,c)=>c.input.splice(1,0,c.input[0]),
            (_,c)=>c.input[0][6]=NaN,(_,c)=>c.input[0][2]=1e6,(_,c)=>c.input[1][5]=4,
            (_,c)=>delete c.callbacks,(_,c)=>delete c.callbacks[Object.keys(c.callbacks)[0]],
            (_,c)=>c.callbacks[Object.keys(c.callbacks)[0]]=-1,
            (p,c)=>c.callbacks[Object.keys(c.callbacks)[0]]=p.methods,
            (_,c)=>c.callbacks[Object.keys(c.callbacks)[1]]=Object.values(c.callbacks)[0],
            (_,c)=>c.checks.pop(),(_,c)=>c.checks[0][0]='00',(_,c)=>c.checks[1][1]=1,
            (_,c)=>c.checks[1][2]=-1,(_,c)=>c.checks[1][2]=c.microseconds.length,
            (_,c)=>c.checks[2][3]=c.checks[0][3],(_,c)=>wrongOutcome(c.checks)
        ]);
    });
}
