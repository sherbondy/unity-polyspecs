import test from 'node:test';
import {createHash} from 'node:crypto';
import {requireComparison} from '../tools/simulator-receipt.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyMath} from '../tools/runtime.mjs';

const path=slug=>'../Validation/Fixtures/'+slug;
const reference=slug=>JSON.parse(readFileSync('Validation/Fixtures/'+slug+'/reference.json','utf8'));
const {v,q}=polyMath();
const host=(name,storage=new Map(),adapter={})=>play(path(name),storage,adapter);
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00002,a+' vs '+b);

test('Signed profile uses the Unity 6.7 active URP level and the exact host fixture',()=>{
    const record=JSON.parse(readFileSync('Validation/simulator/profile.json','utf8'));
    requireComparison(record,'profile','profile');
    const q=JSON.parse(readFileSync('Validation/Fixtures/profile/scene.json','utf8')).host;
    assert.match(record.unity,/^6000\.7\./);
    assert.equal(q.unityVersion,record.unity);
    const level=q.quality.levels[q.quality.index],asset=q.quality.pipelines[level.pipeline]??q.quality.pipelines[q.quality.defaultPipeline];
    assert.equal(typeof asset.useSRPBatcher,'boolean');
    assert.equal(q.quality.batch,asset.useSRPBatcher);
    const expected=reference('profile');
    assert.equal(expected[7],+asset.useSRPBatcher);
    assert.equal(record.comparison.count,expected.length);
    assert.equal(record.comparison.checks,28);
    const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
    for(const k of ['Runtime/ProfileProbe.cs','Editor/ProfileTrials.cs','Interop/ProfileTrace.js'])
        assert.equal(record.comparison.sources[k],hash('Validation/'+k));
    for(const k of ['scene.json','methods.js','reference.json'])
        assert.equal(record.comparison.fixture[k],hash('Validation/Fixtures/profile/'+k));
});

test('Unity quality levels, URP assets, log recursion and measured frames survive variable tick rates',()=>{
    const expected=reference('profile');
    assert.equal(expected.length,61);
    const src=readFileSync('Validation/Interop/ProfileTrace.js','utf8');
    for(const rate of [24,60,90]){
        let t=0;
        const reports=[],messages=[];
        const app=host('profile',new Map(),{nanos:()=>t+=500000,report:r=>reports.push(r)});
        const s=app.state,p=app.script('ProfileProbe');
        const before=runInNewContext(src+'\npolyExtension.beforeTick',{profileReference:expected,print:s=>messages.push(s)});
        for(let i=0;i<rate*3;i++){
            t=Math.round(i*1e9/rate); // host clock includes time between updates
            before(s);app.tick(1,1/rate);
        }
        assert.equal(messages.length,1);assert.match(messages[0],/28 checks.*PASS/);
        assert.equal(p.logs,1);
        assert.equal(p.quits??0,0);assert.equal(p.focused,11);
        assert.equal(p.rendered,5);
        assert.equal(app.logs.filter(x=>x==='Inside handler').length,1);
        assert.deepEqual(app.messages,[]);
        assert.ok(reports.length>=2);
        near(reports[0].fps,rate);
        near(reports[0].p95,1000/rate);
        assert.equal(reports[0].count,rate);
        near(reports[0].ms,2.5);
        assert.equal(reports[0].samples.length,2);
        const outer=reports[0].samples.find(m=>m.name==='Probe.Tick');
        const inner=reports[0].samples.find(m=>m.name==='Probe.Capture');
        assert.equal(outer.calls,inner.calls);
        assert.equal(outer.peak,1500000);assert.equal(inner.peak,500000);
        near(p.frames[0].cpuFrameTime,1000/rate);
        near(p.frames[0].cpuMainThreadFrameTime,2.5);
        near(s.time.realtimeSinceStartup,3);
        near(s.time.unscaledTime,3);
        assert.notEqual(s.time.time,s.time.unscaledTime);
        assert.equal(s.call('Application','get_internetReachability',null,[]),0);
        s.adapter.online=()=>true;
        assert.equal(s.call('Application','get_internetReachability',null,[]),2);
        const count=s.time.frameCount;
        s.call('Application','Quit',null,[9]);s.host.close();app.tick(3);
        assert.equal(s.time.frameCount,count);
        assert.equal(p.asks,2);assert.equal(p.quits,2);
        assert.deepEqual(app.messages,[['polyspecs.quit','9']]);
    }
});

test('Frame timing requests coalesce, preserve order and return at most 32 independent samples',()=>{
    let t=0;
    const {state:s,tick}=host('profile',new Map(),{nanos:()=>t+=200000});
    const call=(name,...args)=>s.call('FrameTimingManager',name,null,args);
    const buffer=new Array(40);
    assert.equal(call('GetLatestTimings',40,buffer),0);
    for(let i=0;i<41;i++){
        call('CaptureFrameTimings');call('CaptureFrameTimings');
        tick(1,(1+i)/1000);
    }
    assert.equal(call('GetLatestTimings',40,buffer),32);
    for(let i=0;i<32;i++)near(buffer[i].cpuFrameTime,41-i);
    buffer[0].cpuFrameTime=10;
    assert.equal(call('GetLatestTimings',90,buffer.slice(0,4)),4);
    assert.equal(call('GetLatestTimings',2,buffer),2);
    near(buffer[0].cpuFrameTime,41);
    assert.equal(buffer[0].gpuFrameTime,0);
    assert.equal(call('GetCpuTimerFrequency'),1e9);
    assert.equal(call('GetGpuTimerFrequency'),0);
});

test('Cache entries are session-local and cannot collide with saves or escape the two roots',()=>{
    const storage=new Map();
    const file=(s,name,...args)=>s.call('System.IO.File',name,null,args);
    const {state:s}=host('profile',storage);
    const cache='/cache/game',save='/persistent/game';
    file(s,'WriteAllText',cache,'cache');
    assert.equal(storage.size,0);file(s,'WriteAllText',save,'keep');
    assert.throws(()=>file(s,'Copy',save,cache,0));
    file(s,'Move',cache,'/persistent/snapshot');
    assert.equal(file(s,'Exists',cache),0);
    file(s,'Copy',save,cache);
    file(s,'AppendAllText',cache,'!');
    assert.equal(file(s,'ReadAllText',cache),'keep!');
    for(const path of ['/cache/../save','/cachex/game','/cache/a/..','/data/game','/cache/','/cache/./.']){
        assert.throws(()=>file(s,'WriteAllText',path,'bad'));
        assert.equal(file(s,'Exists',path),0);
    }
    const reloaded=host('profile',storage).state;
    assert.equal(file(reloaded,'Exists',cache),0);
    assert.equal(file(reloaded,'ReadAllText',save),'keep');
    assert.equal(file(reloaded,'ReadAllText','/persistent/snapshot'),'cache');
});

test('LOD masks agree with the 12 Unity render samples and URP quality transitions',()=>{
    const expected=reference('detail').concat('G','B','R');
    assert.equal(expected.length,15);
    const {state:s,script,tick}=host('detail');
    const p=script('DetailProbe'),camera=s.map[s.doc.camera];
    for(let i=0;i<expected.length;i++){
        tick(i?10:4);
        const pose=s.cameras.motion(camera),image=s.cameras.output(camera.projection,pose);
        s.levels.prepare(null,[{used:true,pose,image}]);
        const members=[p.high,p.medium,p.low].map(r=>r.$node);
        assert.equal(members.map((n,j)=>n.levelMask&1?'':'RGB'[j]).join('')||'-',expected[i]);
        assert.equal(members.map((n,j)=>s.levels.accepts(n,camera)?'RGB'[j]:'').join('')||'-',expected[i]);
        assert.ok(members.every(n=>n.visible));
        const ratio=(i===12||i===13)? .625:1;
        near(s.host.scale(),ratio);
        const get=name=>s.call('Camera','get_'+name,camera.components.Camera,[]);
        assert.equal(get('scaledPixelWidth'),Math.round(get('pixelWidth')*ratio));
    }
    assert.equal(p.checks,9);
});

test('The physical eye and two independent cameras may see different LODs in one tick',()=>{
    const {state:s,tick,script}=host('detail');
    tick(3);
    const p=script('DetailProbe'),g=p.group;
    const op=(name,...args)=>s.call('LODGroup',name,g,args);
    const refs=[p.high,p.medium,p.low].map(r=>r.$node);
    const masks=()=>refs.map(n=>n.levelMask);
    const eye={eye:v(0,0,-1),image:{ortho:false,fov:Math.PI/3}};
    const bias=s.host.level.lodBias;
    const views=[1.25,3].map(h=>({used:true,image:{ortho:true,size:2*h*bias},pose:{p:v(0,0,-4),q:q()}}));
    const prepare=()=>s.levels.prepare(eye,views);
    prepare();assert.deepEqual(masks(),[3,514,513]);
    op('ForceLOD',1);prepare();assert.deepEqual(masks(),[515,0,515]);
    op('set_enabled',0);prepare();assert.deepEqual(masks(),[0,0,0]);
    op('set_enabled',1);op('ForceLOD',-1);
    const rows=op('GetLODs');
    rows[1].screenRelativeTransitionHeight=.9;
    assert.throws(()=>op('SetLODs',rows));
    prepare();assert.deepEqual(masks(),[3,514,513]);
    const next=op('GetLODs');
    next[1].renderers.push(p.high);op('SetLODs',next);
    prepare();assert.deepEqual(masks(),[2,514,513]);
    refs[0].p.x=2;op('RecalculateBounds');
    near(op('get_size'),3);near(op('get_localReferencePoint').x,1);
    s.destroyObject(g,true);
    assert.equal(s.component(g.$node,'LODGroup'),null);
    assert.deepEqual(masks(),[0,0,0]);
});

test('Span views alias array elements and memmove preserves an overlapping range in both directions',()=>{
    const {state:s,tick,script}=host('sketch');
    tick(2);
    assert.deepEqual([...script('SketchProbe').results],reference('sketch'));
    const op=(name,x,...args)=>s.spans('System.Span`1',name,x,args,'System.Int32',0);
    const backing=[1,2,3,4,5],span=op('op_Implicit',null,backing);
    const tail=op('Slice',span,1);
    op('CopyTo',tail,span);
    assert.deepEqual(backing,[2,3,4,5,5]);
    op('CopyTo',op('Slice',span,0,4),tail);
    assert.deepEqual(backing,[2,2,3,4,5]);
    assert.throws(()=>op('CopyTo',span,tail));
    assert.equal(op('TryCopyTo',span,tail),0);
    assert.throws(()=>op('Slice',span,-1));
    assert.throws(()=>op('get_Item',tail,4));
    s.write(op('get_Item',tail,0),91);
    assert.equal(backing[1],91);
    assert.equal(op('get_Length',op('get_Empty',null)),0);
});

test('Each debug batch has its own transform, depth flag, selection and expiration',()=>{
    const seen=[];
    const app=host('sketch',new Map(),{gizmos(s,faces,lines,timed){
        seen.push([faces.length,lines.length,timed.length,lines[0].depth,lines[1].depth,faces[0].a.x]);
    }});
    app.tick(4,.25);app.tick(1,.25);
    const p=app.script('SketchProbe');
    assert.equal(p.drawn,5);assert.equal(p.selected,5);
    for(let i=0;i<seen.length;i++){
        assert.deepEqual(seen[i].slice(0,5),[204,140,i<4?1:0,true,false]);
        near(seen[i][5],-1.35);
    }
    p.$node.raw.selected=false;app.tick();
    assert.equal(p.drawn,6);assert.equal(p.selected,5);assert.equal(seen[5][0],192);
});

test('Very deep profiling and reused AutoScope values do not unwind a different sample',()=>{
    let t=0;
    const reports=[];
    const {state:s}=host('profile',new Map(),{nanos:()=>t+=1000,report:r=>reports.push(r)});
    const call=(name,...args)=>s.host.profile('Profiling.Profiler',name,null,args);
    const auto=name=>s.host.profile('Unity.Profiling.ProfilerMarker','Auto',{label:name},[]);
    const dispose=x=>s.host.profile('Unity.Profiling.ProfilerMarker+AutoScope','Dispose',x,[]);
    s.host.begin(1/60);s.host.finish();
    t+=1100000000;
    s.host.begin(1.1);
    const scope=auto('first');
    dispose(scope);
    const outer=auto('outer');
    dispose(scope);
    for(let i=0;i<100;i++)call('BeginSample','inner');
    dispose(auto('one too many'));
    for(let i=0;i<100;i++)call('EndSample');
    dispose(outer);
    s.host.finish();
    assert.deepEqual(Array.from(reports[0].samples,x=>[x.name,x.calls]),[['first',1],['inner',63],['outer',1]]);
    assert.equal(reports[0].samples[2].ns,127000);
});

test('Application forwards web links to SnapOS and delivers incoming links on the game clock',async()=>{
    const messages=[],opened=[];
    let listener;
    const api={onUriReceived:{add(fn){listener=fn;return 12},remove(id){assert.equal(id,12);listener=null}},
        openUri(url){opened.push(url);return Promise.reject(Error('sensitive login parameter'))}};
    const links=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/deepLinks.js','utf8')+
        '\npolyDeepLinks(log)',{require:name=>{assert.equal(name,'LensStudio:DeepLinkModule');return api},log:m=>messages.push(m)});
    const {state:s,logs}=host('profile',new Map(),{links});
    const call=(key,...args)=>s.call('Application',key,null,args);
    const url='https://example.org/login?value=a%20b#done';
    call('OpenURL',url);
    for(const bad of ['file:///private','javascript:alert(0)','https://id:password@host/private','about:blank','http://','https://a\n/b'])
        call('OpenURL',bad);
    assert.deepEqual(opened,[url]);
    await Promise.resolve();
    assert.equal(messages.length,1);
    assert(![...messages,...logs].some(x=>/sensitive|password|value=/.test(x)));
    const fired=[];
    s.broadcast=(fn,args)=>fired.push(...args);
    const callback={id:11};
    call('add_deepLinkActivated',callback);
    listener({uri:'sample://return?code=one'});
    assert.equal(call('get_absoluteURL'),'');
    s.host.begin(1/60);
    assert.equal(call('get_absoluteURL'),'sample://return?code=one');
    assert.deepEqual(fired,['sample://return?code=one']);
    call('remove_deepLinkActivated',callback);
    listener({uri:'sample://return?code=two'});
    s.host.begin(1/60);
    assert.equal(call('get_absoluteURL'),'sample://return?code=two');
    assert.equal(fired.length,1);
    links.close();links.close();
    assert.equal(listener,null);
});
