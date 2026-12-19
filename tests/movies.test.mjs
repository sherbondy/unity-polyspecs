import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/'+name+'.js','utf8');
const VideoStatus={Unloaded:0,Preparing:1,Stopped:2,Playing:3,Paused:4};
const load=runInNewContext(read('movieData')+'\n'+read('video')+'\n;({polyVideo,polyMovieData})',{VideoStatus});
function box(type,...data){
    const body=Buffer.concat(data);
    const header=Buffer.alloc(8);
    header.writeUInt32BE(body.length+8);
    header.write(type,4,'ascii');
    return Buffer.concat([header,body]);
}
function number(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function movie(){
    const head=Buffer.alloc(24),entry=Buffer.alloc(78);
    head.writeUInt32BE(30000,12);head.writeUInt32BE(60060,16);
    entry.writeUInt16BE(192,24);entry.writeUInt16BE(108,26);
    const video=box('avc1',entry,box('pasp',number(4),number(3)));
    const tables=box('stbl',box('stsd',number(0),number(1),video),box('stts',number(0),number(1),number(60),number(1001)));
    const track=box('trak',box('mdia',box('mdhd',head),box('hdlr',Buffer.alloc(8),Buffer.from('vide')),box('minf',tables)));
    return box('moov',track);
}
test('MP4 track time, pixel aspect and malformed lengths use the supplied byte view',()=>{
    const bytes=movie(),view=Buffer.concat([Buffer.alloc(11),bytes,Buffer.alloc(8)]).subarray(11,11+bytes.length);
    const meta=load.polyMovieData(view);
    assert.deepEqual([meta.width,meta.height,meta.length,meta.frameCount,meta.frameRate],[192,108,2.002,60,60/2.002]);
    assert.deepEqual([meta.pixelAspectRatioNumerator,meta.pixelAspectRatioDenominator],[4,3]);
    for(let i=0;i<bytes.length;i++)assert.equal(load.polyMovieData(bytes.subarray(0,i)),null);
    const invalid=(at,n)=>{const copy=Buffer.from(bytes);copy.writeUInt32BE(n,at);return load.polyMovieData(copy)};
    for(const n of [1,3,7,0xffffffff])assert.equal(invalid(8,n),null);
    assert.equal(invalid(bytes.indexOf('stts')+8,0xffffffff),null);
});

const raw={width:160,height:90,length:2,frameRate:30,frameCount:60,name:'Pattern'};
function host(){
    const launches=[];
    const S={doc:{movies:{movie0:raw,movie1:{...raw,name:'Alternate'}}},
        adapter:{openMovie(key,id,bytes,ok,error){
            const ctrl={status:0,isPlaybackReady:false,currentTime:0,operations:[],
                load(loop){this.operations.push(['load',this.playbackRate,loop]);this.status=1;this.isPlaybackReady=false},
                ready(){this.isPlaybackReady=true;this.status=2},
                play(n){this.operations.push(['play',n]);this.status=3},
                pause(){this.status=4},resume(){this.status=3},
                stop(){this.status=2;this.currentTime=0},
                unload(){this.status=0;this.currentTime=0;this.isPlaybackReady=false},
                seek(t){this.operations.push(['seek',t]);if(this.busy)return false;this.currentTime=t;return true}};
            const launch={key,id,ctrl,bytes,ok:()=>ok(ctrl),error,closed:false};
            launches.push(launch);
            return ()=>{launch.closed=true;ctrl.unload()};
        }},active:()=>true,time:{deltaTime:1/60,unscaledDeltaTime:1/60,timeScale:1},
        attach(n,t){return n.components[t]={$node:n,$type:t}},exception:s=>Error(s),
        combine:(_,listener,remove)=>remove?null:listener,broadcast:(cb,args)=>cb?.(...args)};
    const v=load.polyVideo({clamp:(x,a,b)=>Math.min(b,Math.max(a,x))},S);
    const make=()=>{
        const p=v.add({components:{}});
        const cmd=(name,...args)=>v.call(p.$type,name,p,args);
        cmd('set_clip',v.clips.get('movie0'));
        return {p,cmd};
    };
    return {v,S,launches,make,tick:(n=1)=>{for(let i=0;i<n;i++)v.tick()}};
}

test('A shared clip has independent providers. Rate and loop reload at the current time with one prepare notification',()=>{
    const {v,make,launches,tick}=host();
    const a=make(),b=make(),events=[];
    a.cmd('add_prepareCompleted',p=>events.push('ready '+p.texture.width));
    a.cmd('add_seekCompleted',p=>events.push('seek '+p.frame));
    a.cmd('set_targetTexture',{id:'out'});
    a.cmd('Play');b.cmd('Prepare');
    assert.equal(a.p.texture,null);
    assert.equal(a.p.clip,b.p.clip);
    for(const launch of launches){launch.ok();launch.ctrl.ready()}
    const [first,second]=launches;
    tick();
    assert.notEqual(a.p.texture,b.p.texture);
    assert.equal(v.outputs.get('out'),a.p.id);
    assert.equal(first.ctrl.status,3);
    assert.equal(second.ctrl.status,2);
    first.ctrl.currentTime=.5;tick();
    a.cmd('set_playbackSpeed',1.5);
    assert.deepEqual(first.ctrl.operations.at(-1),['load',1.5,false]);
    first.ctrl.ready();tick();
    assert.equal(first.ctrl.currentTime,.5);
    a.cmd('set_isLooping',true);tick();
    assert.deepEqual(first.ctrl.operations.at(-1),['load',1.5,true]);
    a.cmd('set_frame',35);first.ctrl.busy=true;first.ctrl.ready();tick(2);
    assert.deepEqual(events,['ready 160']);
    first.ctrl.busy=false;tick();
    assert.deepEqual(events,['ready 160','seek 15']);
    assert.equal(a.p.frame,35);
    assert.equal(second.ctrl.currentTime,0);
    a.cmd('Stop');
    assert.ok(first.closed&&!second.closed);
    assert.equal(a.p.frame,-1);assert.equal(a.p.texture,null);
    assert.equal(v.outputs.size,0);
    v.close();assert.equal(v.textures.size,0);
});

test('Late decoder callbacks cannot replace a different clip or revive a destroyed player',()=>{
    const {v,make,launches,tick}=host();
    const {cmd,p}=make(),events=[];
    cmd('add_errorReceived',(_,msg)=>events.push(msg));
    cmd('Play');cmd('set_clip',v.clips.get('movie1'));cmd('Play');
    launches[0].ok();launches[0].error();tick();
    assert.equal(p.control,null);assert.equal(p.isPrepared,false);
    launches[1].error();tick(3);
    assert.equal(events.length,1);assert.equal(p.isPlaying,false);
    cmd('Play');v.dispose(p);launches[2].ok();tick();
    assert.ok(p.$dead);assert.equal(p.texture,null);assert.equal(events.length,1);
});

test('URL playback cancels the request on Stop, retains the clip and rejects unusable video data',()=>{
    const {v,S,make,launches,tick}=host();
    const {p,cmd}=make(),requests=[],errors=[];
    S.requests={movie(url){const r={url};requests.push(r);return r},dispose(r){r.disposed=true}};
    const finish=bytes=>Object.assign(requests.at(-1),{isDone:true,result:1,responseCode:200,downloadHandler:{bytes}});
    cmd('add_errorReceived',(_,s)=>errors.push(s));
    cmd('set_url','https://media.example/video.mp4');
    assert.equal(p.source,1);assert.equal(p.width,0);assert.equal(p.clip,v.clips.get('movie0'));
    cmd('Play');cmd('Stop');finish(movie());tick();
    assert.equal(requests[0].disposed,true);assert.equal(launches.length,0);
    cmd('Prepare');finish(Buffer.alloc(8));tick();
    assert.equal(errors.length,1);
    cmd('Play');finish(movie());tick();
    assert.equal(requests[2].disposed,true);
    launches[0].ok();launches[0].ctrl.ready();tick();
    assert.equal(p.width,192);assert.equal(p.frameCount,60);
    cmd('Stop');assert.equal(p.width,0);
    cmd('set_clip',v.clips.get('movie0'));
    assert.equal(p.url,'');assert.equal(p.source,0);assert.equal(p.width,160);
});

test('Fit Inside preserves the image, Fit Outside crops centered UVs, and the aspect includes non-square pixels',()=>{
    const {v,make}=host();
    const {p,cmd}=make();
    const crop=mode=>{
        cmd('set_aspectRatio',mode);
        return Array.from(v.layout(p,160,180));
    };
    assert.deepEqual(crop(0),[1,.5,1,1]);
    assert.deepEqual(crop(1),[1,1,.5,1]);
    assert.deepEqual(crop(2),[1,.5,1,1]);
    assert.deepEqual(crop(3),[1,.5,1,1]);
    assert.deepEqual(crop(4),[1,1,.5,1]);
    assert.deepEqual(crop(5),[1,1,1,1]);
    p.pixelAspectRatioNumerator=1;p.pixelAspectRatioDenominator=2;
    assert.deepEqual(crop(3),[1,1,1,1]);
});

test('Playback callbacks can replace the source or stop without reviving the old stream',()=>{
    const {v,make,launches,tick}=host();
    const {p,cmd}=make();
    const events=[];
    cmd('add_prepareCompleted',c=>{
        events.push(c.clip.name);
        if(c.clip.name==='Pattern'){
            cmd('set_clip',v.clips.get('movie1'));
            cmd('Play');
        }
    });
    cmd('add_started',c=>{events.push(c.clip.name+' started');cmd('Stop')});
    cmd('add_frameReady',()=>events.push('stale frame'));
    cmd('set_sendFrameReadyEvents',true);
    cmd('Play');
    for(let i=0;i<2;i++){launches[i].ok();launches[i].ctrl.ready();tick()}
    tick(3);
    assert.deepEqual(events,['Pattern','Alternate','Alternate started']);
    assert.equal(p.texture,null);
    assert.equal(v.textures.size,0);assert.ok(launches.every(c=>c.closed));
});

test('Loop wrap, manual clock and independent direct audio settings follow the active provider',()=>{
    const {v,make,launches,tick}=host(),{p,cmd}=make();
    const marker=v.clips.get('movie1');
    marker.audio=[{rate:48000,channels:2,language:'eng'}];marker.embeddedAudio=true;
    cmd('set_clip',marker);cmd('SetDirectAudioVolume',0,.5);
    cmd('set_isLooping',true);cmd('set_sendFrameReadyEvents',true);
    const events=[];
    cmd('add_loopPointReached',()=>events.push('loop'));
    cmd('add_clockResyncOccurred',(_,t)=>events.push(t));
    cmd('add_frameReady',(_,i)=>events.push(i));
    cmd('Play');
    const first=launches[0];
    first.ok();first.ctrl.ready();tick();
    assert.equal(first.ctrl.volume,.5);
    first.ctrl.currentTime=1.95;tick();first.ctrl.currentTime=.05;tick();
    assert.deepEqual(events,[0,58,'loop',1]);
    cmd('SetDirectAudioMute',0,true);assert.equal(first.ctrl.volume,0);
    cmd('set_timeReference',2);cmd('set_externalReferenceTime',1);tick();
    assert.deepEqual(events.slice(-2),[1,30]);
    assert.equal(p.time,1);assert.equal(first.ctrl.currentTime,1);
    assert.throws(()=>cmd('SetDirectAudioVolume',2,1),/track index/);
    assert.throws(()=>cmd('set_controlledAudioTrackCount',65),/count/);
});

test('A stalled native seek reports one error and releases the output',()=>{
    const {make,launches,tick}=host(),{p,cmd}=make();
    const errors=[];
    cmd('add_errorReceived',(_,m)=>errors.push(m));
    cmd('Play');
    const f=launches[0];f.ok();f.ctrl.ready();tick();
    f.ctrl.busy=true;
    cmd('set_frame',37);tick(940);
    assert.equal(errors.length,1);assert.match(errors[0],/timed out/);
    assert.ok(f.closed&&!p.isPrepared&&!p.isPlaying);
});

test('Players on one object keep separate slots and detach individually',()=>{
    const {v,make,launches,tick}=host(),{p,cmd}=make();
    const n=p.$node,second=v.add(n);
    assert.equal(n.components['Video.VideoPlayer'],p);
    const next=(method,...args)=>v.call(second.$type,method,second,args);
    next('set_clip',v.clips.get('movie1'));
    for(const call of [cmd,next])call('set_renderMode',3);
    cmd('set_targetMaterialProperty','_BaseMap');
    next('set_targetMaterialProperty','_EmissionMap');
    cmd('Play');next('Play');
    for(const f of launches){f.ok();f.ctrl.ready()}
    tick();
    assert.equal(v.resolve(n,'original'),p.id);
    assert.equal(v.resolve(n,null,'_EmissionMap'),second.id);
    assert.equal(v.resolve(n,'a','_DetailAlbedoMap'),'a');
    assert.equal(v.resolve({},'b'),'b');
    const before=v.revision;
    next('set_targetMaterialProperty','_MainTex');
    assert(v.revision>before);
    assert.equal(v.resolve(n,'old'),second.id);
    next('Stop');
    assert.equal(v.resolve(n,'old'),p.id);
    v.dispose(p);
    assert.equal(n.components['Video.VideoPlayer'],second);
    assert.equal(v.resolve(n,'old'),'old');
    assert.equal(v.surfaces.size,0);
    assert.equal(v.textures.size,0);
    v.dispose(second);
    assert.equal(v.players.size,0);
    assert.equal(n.components['Video.VideoPlayer'],undefined);
});

test('Video timing selects a delayed start or preserves the first frame on awake',()=>{
    for(const wait of [true,false]){
        const {v,make,launches,tick}=host(),{p,cmd}=make();
        cmd('set_waitForFirstFrame',wait);
        v.enable(p,false);v.enable(p,true);
        tick(11);
        const f=launches[0];
        f.ok();f.ctrl.ready();tick();
        assert.equal(p.frame,wait?0:6);
        assert.equal(f.ctrl.operations.filter(a=>a[0]==='seek').length,wait?0:1);
        assert.equal(cmd('get_waitForFirstFrame'),wait);
    }
});

test('Frame-skip policy changes at runtime and the clock can pause without losing time',()=>{
    const {make,launches,tick,S}=host(),{p,cmd}=make();
    const dropped=[];
    cmd('add_frameDropped',()=>dropped.push(p.frame));
    cmd('set_skipOnDrop',false);
    cmd('set_timeUpdateMode',1);cmd('Play');
    const f=launches[0];f.ok();f.ctrl.ready();tick();
    f.ctrl.currentTime=.15;tick();
    assert.equal(p.frame,1);assert.equal(f.ctrl.currentTime,1/30);
    assert.deepEqual(dropped,[]);
    cmd('set_skipOnDrop',true);
    f.ctrl.currentTime=.5;tick();assert.equal(p.frame,15);assert.deepEqual(dropped,[15]);
    S.time.timeScale=0;tick();
    assert.equal(f.ctrl.status,VideoStatus.Paused);assert.equal(p.frame,15);
    S.time.timeScale=1;tick();
    assert.equal(f.ctrl.status,VideoStatus.Playing);
});

test('Single-image camera targets select one eye of a packed image before fitting it',()=>{
    const {v,make}=host(),{p,cmd}=make();
    p.aspectRatio=3;
    assert.deepEqual(Array.from(v.eye(p,true)),[.5,.5,1,1]);
    cmd('set_targetCamera3DLayout',1);
    assert.deepEqual(Array.from(v.eye(p,true)),[.75,.5,.5,1]);
    assert.deepEqual(Array.from(v.eye(p,false)),[.25,.5,.5,1]);
    assert.deepEqual(Array.from(v.layout(p,160,90)),[.5,1,1,1]);
    assert.deepEqual(Array.from(v.layout(p,160,144,false)),[1,.625,1,1]);
    cmd('set_targetCamera3DLayout',2);
    assert.deepEqual(Array.from(v.eye(p,false)),[.5,.75,1,.5]);
    assert.deepEqual(Array.from(v.eye(p,true)),[.5,.25,1,.5]);
    assert.deepEqual(Array.from(v.layout(p,160,90)),[1,.5,1,1]);
});

test('VideoPlayer starts in the measured order for clips and URLs, with and without explicit preparation',()=>{
    // Unity 6.7, macOS player backend in Play Mode. Read isPlaying and
    // the last displayed frame from the callback itself, before advancing.
    for(let bits=0;bits<16;bits++){
        const {make,launches,S,tick}=host(),{cmd,p}=make();
        const wait=!(bits&1),loop=!!(bits&2),url=!!(bits&4),prepare=!!(bits&8);
        const marks=[];
        const mark=(type,c)=>marks.push(type+c.frame+(c.isPlaying?'P':c.isPaused?'p':'-'));
        S.requests={movie:()=>({isDone:true,result:1,responseCode:200,downloadHandler:{bytes:movie()}}),dispose(){}};
        if(url)cmd('set_url','file:///game/data/reel.mp4');
        cmd('set_isLooping',loop);
        cmd('set_waitForFirstFrame',wait);
        for(const [evt,key] of [['prepareCompleted','R'],['started','S'],['seekCompleted','K']])
            cmd('add_'+evt,c=>mark(key,c));
        cmd(prepare?'Prepare':'Play');
        if(!prepare)assert.equal(p.isPlaying,!wait);
        if(url)tick();
        const first=launches[0];
        first.ok();first.ctrl.ready();tick();
        if(prepare){
            assert.equal(p.isPlaying,false);
            cmd('Play');assert.equal(p.isPlaying,true);tick();
        }
        const early=!prepare&&!wait;
        const expected=early?['S-1P','R-1P']:['R-1-'];
        if(url&&!loop&&!prepare)expected.push(early?'K-1P':'K-1-');
        if(!early)expected.push('S0P');
        assert.deepEqual(marks,expected,'start flags '+bits);
        first.ctrl.currentTime=.101;
        tick();
        const from=p.frame;
        cmd('Play');tick();
        assert.deepEqual(marks,expected);
        cmd('Pause');cmd('set_frame',36);
        assert.equal(p.frame,from);
        tick();
        assert.equal(p.frame,36);
        cmd('Play');tick();
        assert.deepEqual(marks,[...expected,'K'+from+'p','S36P'],'resume flags '+bits);
        cmd('Stop');
    }
});

test('A stopped, replaced or superseded seek cannot publish stale pixels to the next movie',()=>{
    for(const operation of ['Stop','set_clip','set_frame']){
        const {make,launches,tick,v}=host(),{cmd,p}=make(),frames=[];
        cmd('Play');
        const first=launches[0];
        first.ok();first.ctrl.ready();tick();
        cmd('Pause');cmd('set_sendFrameReadyEvents',true);
        cmd('add_frameReady',(c,f)=>frames.push(f));
        let calls=0;
        cmd('add_seekCompleted',()=>{
            if(++calls===1)cmd(operation,operation==='set_clip'?v.clips.get('movie1'):17);
        });
        cmd('set_frame',45);tick();
        assert.deepEqual(frames,[]);
        tick();
        if(operation==='set_frame'){
            assert.equal(calls,2);assert.deepEqual(frames,[17]);
            assert.equal(p.frame,17);
        }else{
            assert.equal(p.frame,-1);assert.equal(p.isPrepared,false);
            assert.equal(first.closed,true);assert.deepEqual(frames,[]);
        }
    }
});

test('An initial URL seek can stop playback before a started event or presentation',()=>{
    const {make,launches,tick,S}=host(),{cmd,p}=make(),events=[];
    S.requests={movie:()=>({isDone:true,result:1,responseCode:200,downloadHandler:{bytes:movie()}}),dispose(){}};
    cmd('set_url','https://media.example/video.mp4');
    cmd('add_prepareCompleted',()=>events.push('ready'));
    cmd('add_seekCompleted',()=>{events.push('seek');cmd('Stop')});
    cmd('add_started',()=>events.push('started'));
    cmd('Play');tick();
    launches[0].ok();launches[0].ctrl.ready();tick(2);
    assert.deepEqual(events,['ready','seek']);
    assert(launches[0].closed&&!p.isPlaying&&!p.isPrepared&&p.frame===-1);
});
