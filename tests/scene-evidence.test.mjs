import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,utimesSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {verifyRendering} from '../tools/scene-evidence.mjs';

const proof=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
for(const [name,expected,pixels=0,limit=0] of [
    ['handpad',12],['gate',99],['rootstep',9000],['capacity',42],['discovery',24],['mediapages',13],['packedgrid',30],['rayfield',212],['channels',144],['wake',14],['steps',1912],['signals',237],
    ['crosswind',0,16384,1],['vista',0,16384,0],
    ['arithmetic',773],['extent',26],['libraryapi',31],['highvolume',30],['probebox',110],
    ['residentcopy',40],['scalescreen',37],['scenecopies',25],['spritegrid',120],
    ['streamdata',43],['cubecapture',9,65,2],['mirrorview',0,30,4],['waterview',0,30,4]
]){
    test('signed Simulator matches the Unity experiment for '+name,()=>{
        const {channels,peak,checks,total}=verifyRendering(proof(name),name);
        assert.equal(channels,pixels*3);
        assert.equal(checks,expected);
        assert(peak<=limit&&total<=channels);
    });
}

test('a stale or incomplete experiment cannot replace a Unity comparison',()=>{
    function rejects(name,mutate){
        const p=proof(name);
        mutate(p.comparison,p);
        assert.throws(()=>verifyRendering(p,name),{name:'AssertionError'});
    }
    rejects('handpad',c=>c.reference.checks=56);
    rejects('handpad',c=>c.profile.axes[0].snap=false);
    rejects('handpad',c=>c.profile.axes=c.profile.axes.filter(d=>d.type!==2));
    rejects('gate',c=>c.reference.test='Other');
    rejects('gate',c=>c.sources['PlayMode/Gate38.cs']='old');
    rejects('rootstep',c=>c.samples.splice(30,1));
    rejects('rootstep',c=>c.reference.samples[30][7]+=.001);
    rejects('rootstep',c=>c.samples[109][48]*=-1);
    rejects('rootstep',c=>c.samples[149][57]=c.reference.samples[149][57]=0);
    rejects('rootstep',c=>c.samples[40][58]=null);
    rejects('capacity',c=>c.loadSteps.pop());
    rejects('capacity',c=>c.reference.test='SceneCopies37.Loads');
    rejects('discovery',c=>c.reference.checks=0);
    rejects('mediapages',c=>c.media.entries[3][2]--);
    rejects('mediapages',c=>c.media.pages[0]=c.media.pages[1]);
    rejects('packedgrid',c=>c.sources['Editor/PackedGridTrials.cs']='unknown');
    rejects('rayfield',(c,p)=>p.scripts=0);
    rejects('channels',(c,p)=>p.scripts=0);
    rejects('wake',(c,p)=>p.scripts=0);
    rejects('steps',(c,p)=>p.scripts=0);
    rejects('signals',(c,p)=>p.scripts=0);
    rejects('crosswind',c=>c.samples[1].state[2]=1);
    rejects('crosswind',c=>c.renderer.RecordRenderGraph=c.renderer.Create);
    rejects('vista',c=>c.samples[2].maximum++);
    rejects('vista',c=>c.samples[3].pixels=c.samples[2].pixels);
    rejects('vista',c=>c.reference.images[3]=c.reference.images[0]);
    rejects('arithmetic',c=>c.kernels--);
    rejects('arithmetic',c=>c.reference.sum++);
    rejects('extent',c=>c.sources['Runtime/ExtentTrial.cs']='1'.repeat(64));
    rejects('libraryapi',c=>c.reference.checks--);
    rejects('highvolume',c=>c.reference.summary='Bloom PASS');
    rejects('probebox',(c,p)=>p.signatureVerified=false);
    rejects('residentcopy',c=>c.player.cubeCPU=c.reference.cubeCPU);
    rejects('residentcopy',c=>c.player.assembly='missing');
    rejects('scalescreen',(c,p)=>p.checkpoints.pop());
    rejects('scenecopies',c=>c.reference.test='Other');
    rejects('spritegrid',(c,p)=>p.errors++);
    rejects('streamdata',(c,p)=>p.warningCount++);
    rejects('cubecapture',c=>c.samples.pop());
    rejects('cubecapture',c=>{
        c.samples[6].sample=c.samples[0].sample;
        c.reference.mask0=c.reference.base0;
    });
    rejects('cubecapture',c=>c.samples[12].sample[0]^=128);
    rejects('mirrorview',c=>c.samples[2]=c.samples[1]);
    rejects('waterview',c=>c.samples[4].peak++);
});

function capture(t,label){
    const root=mkdtempSync(join(tmpdir(),'scene-evidence-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const report=join(root,'report.json'),unity='6000.3.0f1';
    const configure=overrides=>writeFileSync(report,JSON.stringify({
        packageId:'dev.polyspecs.tests.'+label,accepted:true,signatureVerified:true,unity,...overrides
    }));
    configure();
    const run=(option,source)=>execFileSync('python3',['-B','tools/scene-reference.py',root,option,source],{stdio:'pipe'});
    return {root,configure,run,unity};
}

test('a large-scene reference must include every scene change and initialization check in Unity Play Mode',t=>{
    const {root,run}=capture(t,'capacity');
    const xml=join(root,'play.xml');
    const save=count=>writeFileSync(xml,'<test-run result="Passed"><test-case fullname="Capacity38.Loads" result="Passed">'+
        '<output>MEASURE: Capacity PASS '+count+'</output></test-case></test-run>');
    save(41);
    assert.throws(()=>run('--play',xml),/inconsistent Play Mode/);
    save(42);run('--play',xml);
    assert.deepEqual(JSON.parse(readFileSync(join(root,'reference.json'))),{test:'Capacity38.Loads',checks:42,summary:'Capacity PASS'});
});

test('only a passing, isolated and current Unity run can supply a scene reference',t=>{
    const {root,configure,run}=capture(t,'scenecopies');
    const xml=join(root,'play.xml'), read=()=>run('--play',xml);
    const one='<test-case fullname="SceneCopies37.Loads" result="Passed"><output><![CDATA[MEASURE: SceneCopies PASS 25\n]]></output></test-case>';
    const save=(body=one,result='Passed')=>writeFileSync(xml,'<test-run result="'+result+'">'+body+'</test-run>');
    save(one+one);
    assert.throws(read,/alone in Play Mode/);
    save(one,'Failed');
    assert.throws(read,/alone in Play Mode/);
    save(one.replace('25','24'));
    assert.throws(read,/inconsistent Play Mode/);
    save();utimesSync(xml,1,1);
    assert.throws(read,/Rerun Play Mode/);
    configure({signatureVerified:false});save();
    assert.throws(read,/Wrong or unsigned/);
    configure();save();read();read();
    assert.deepEqual(JSON.parse(readFileSync(join(root,'reference.json'))),proof('scenecopies').comparison.reference);
});

test('the Metal measurement belongs to the current binary and cannot replace another reference',t=>{
    const {root,unity,run}=capture(t,'residentcopy');
    const dir=join(root,'Check.app/Contents/Resources/Data/Managed');
    mkdirSync(dir,{recursive:true});
    const dll=join(dir,'Assembly-CSharp.dll'),log=join(root,'device.log');
    const line='ResidentCopy Player | '+unity+' | Metal | 40 | 7 | 3 | ResidentCopy PASS\n';
    const save=(s=line)=>writeFileSync(log,s), read=()=>run('--player',root);
    writeFileSync(dll,'build');save();utimesSync(log,1,1);
    assert.throws(read,/Rerun the current player/);
    for(const s of [line+line,'Exception\n'+line,line.replace('Metal','Vulkan'),line.replace(unity,'2022'),line.replace('7 | 3','4 | 2')]){
        save(s);
        assert.throws(read,/failed player measurement|measured values/);
    }
    save();read();read();
    const result=JSON.parse(readFileSync(join(root,'player.json')));
    assert.deepEqual(result,{unity,api:'Metal',checks:40,textureCPU:7,cubeCPU:3,assembly:createHash('sha256').update('build').digest('hex')});
    writeFileSync(dll,'rebuild');save();
    assert.throws(read,/Measurement changed/);
    assert.deepEqual(JSON.parse(readFileSync(join(root,'player.json'))),result);
});
