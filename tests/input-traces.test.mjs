import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

function traceModules(S){
    const modules=['byteText','utf8','inputPackets','inputTraces'];
    const code=modules.map(k=>readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/'+k+'.js','utf8')).join('\n');
    return Function('S',code+'\nreturn {P:polyInputPackets(S),traces:polyInputTraces}')(S);
}

// Captured from Unity 6000.7.1f1 with only generated key, gamepad and mouse events.
// Verify both readers against an independent byte sequence, including its trailer.
test("Unity trace bytes, frame and timestamp playback, remapping, wraparound and malformed input",()=>{
    const S={exception:(message,type)=>Object.assign(Error(message),{$type:type})};
    const input=traceModules(S);
    const {P}=input;
    const captured={
        "before": 0,
        "allocated": 384,
        "total": 336,
        "count": 8,
        "capacity": 384,
        "read": 430,
        "end": 438,
        "entries": [
            {
                "type": "FRME",
                "sizeInBytes": 20,
                "deviceId": 0,
                "id": 0,
                "handled": false
            },
            {
                "type": "STAT",
                "sizeInBytes": 40,
                "deviceId": 4,
                "id": 5,
                "handled": false
            },
            {
                "type": "STAT",
                "sizeInBytes": 52,
                "deviceId": 5,
                "id": 6,
                "handled": false
            },
            {
                "type": "STAT",
                "sizeInBytes": 54,
                "deviceId": 6,
                "id": 7,
                "handled": false
            },
            {
                "type": "FRME",
                "sizeInBytes": 20,
                "deviceId": 0,
                "id": 0,
                "handled": false
            },
            {
                "type": "STAT",
                "sizeInBytes": 40,
                "deviceId": 4,
                "id": 8,
                "handled": false
            },
            {
                "type": "STAT",
                "sizeInBytes": 52,
                "deviceId": 5,
                "id": 9,
                "handled": false
            },
            {
                "type": "STAT",
                "sizeInBytes": 54,
                "deviceId": 6,
                "id": 10,
                "handled": false
            }
        ],
        "devices": [
            {
                "deviceId": 4,
                "layout": "Keyboard",
                "format": "KEYS",
                "stateSizeInBytes": 16
            },
            {
                "deviceId": 5,
                "layout": "Gamepad",
                "format": "GPAD",
                "stateSizeInBytes": 28
            },
            {
                "deviceId": 6,
                "layout": "Mouse",
                "format": "MOUS",
                "stateSizeInBytes": 49
            }
        ],
        "raw": "VFZFSQEAAAAAAAAAAAAAAAgAAAAAAAAAUAEAAAAAAABFTVJGFAAAAJG3c5lOkhdAAAAAAFRBVFMoAAQAQfZ698eRF0AFAAAAU1lFSwKAAAAAABAAAAAAAAAAAABUQVRTNAAFABKQGAUNkhdABgAAAERBUEdBAAAAzczMPgAAAL8AAAAAAAAAAAAAAAAAAIA+VEFUUzYABgBtzqqXK5IXQAcAAABTVU9NAAACQwAAjEIAAIC/AABAQAAAAAAAAIA/AQAAAAAARU1SRhQAAADS54zwQpMXQAAAAABUQVRTKAAEAK8JaY1BkxdACAAAAFNZRUsAAAAAAAAAAAAAAAAAAAAAVEFUUzQABQDHbR3kQZMXQAkAAABEQVBHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFRBVFM2AAYAVr5nJEKTF0AKAAAAU1VPTQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAEAAAACEtleWJvYXJkU1lFSxAAAAAABQAAAAdHYW1lcGFkREFQRxwAAAAABgAAAAVNb3VzZVNVT00xAAAAAEIAAAAAAAAA"
    };
    const raw=new Uint8Array(Buffer.from(captured.raw,'base64'));
    const received=[],before=new Set(),listeners=new Set(),added=[],removed=[];
    let clock=0,offset=50,storeRaw;
    S.broadcast=(fn,args)=>fn(...args);
    S.truth=Boolean;S.get=r=>r.value;S.write=(r,v)=>r.value=v;S.combine=(a,b,remove)=>remove?null:b;
    const hooks={now:()=>clock,listen:(f,enabled)=>enabled?listeners.add(f):listeners.delete(f),
        before:(f,enabled)=>enabled?before.add(f):before.delete(f),
        four:number=>number,platform:()=>0,fixed:()=>false,
        read:()=>P.readTrace(storeRaw),write:(_,bytes)=>storeRaw=bytes,
        describe:d=>d,remove:d=>removed.push(d.deviceId),
        queue:e=>received.push([e.deviceId,e.time,e.id]),
        create:layout=>{added.push(layout);return {deviceId:++offset,layout}}
    };
    const T=input.traces(S,P,hooks),file=P.readTrace(raw);
    const name='InputSystem.LowLevel.InputEventTrace',view=name+'+ReplayController';
    const call=(t,m,...args)=>T.call(t?.$type||name,m,t,args);
    const turn=()=>{clock+=1/60;for(const fn of [...before])fn()};
    const capture=e=>{const d=file.devices.find(x=>x.deviceId===e.deviceId);for(const fn of [...listeners])fn(e,d)};
    const track=call(null,'.ctor',256,1,2048,128);
    assert.equal(call(track,'get_allocatedSizeInBytes'),captured.before);
    call(track,'set_recordFrameMarkers',true);call(track,'Enable');
    for(const e of file.events){
        if(e.type===P.code('FRME')){clock=e.time;for(const fn of before)fn()}
        else capture(e);
    }
    assert.equal(call(track,'get_maxSizeInBytes'),captured.capacity);
    assert.equal(call(track,'get_allocatedSizeInBytes'),captured.allocated);
    assert.equal(call(track,'get_eventCount'),captured.count);
    assert.equal(call(track,'get_totalEventSizeInBytes'),captured.total);
    call(track,'WriteTo','fake.bin');assert.deepEqual(storeRaw,raw);
    const replay=call(track,'Replay');
    assert.equal(before.size,0);assert.equal(listeners.size,0);
    assert.equal(replay.$type,view);
    call(replay,'WithDeviceMappedFromTo',4,80);
    call(replay,'WithAllDevicesMappedToNewInstances');
    const endings=[];call(replay,'OnFinished',()=>endings.push(call(replay,'get_position')));
    call(replay,'PlayAllFramesOneByOne');turn();
    assert.deepEqual(received.map(x=>x[0]),[80,51,52]);
    assert.equal(replay.position,4);assert.equal(replay.finished,false);
    call(replay,'set_paused',true);turn();turn();
    assert.equal(replay.position,4);assert.equal(received.length,3);
    call(replay,'set_paused',false);turn();
    assert.deepEqual(received.map(x=>x[0]),[80,51,52,80,51,52]);
    assert.deepEqual(added,['Gamepad','Mouse']);
    assert.deepEqual(endings,[8]);assert.equal(before.size,0);
    assert.equal(call(replay,'get_createdDevices').length,2);
    received.length=0;
    call(replay,'Rewind');
    call(replay,'PlayOneEvent');assert.equal(replay.position,2);
    call(replay,'PlayAllEvents');assert.equal(received.length,6);
    assert.throws(()=>call(replay,'PlayOneEvent'),/No more events/);
    assert.equal(replay.finished,true);
    call(replay,'Dispose');assert.deepEqual(removed,[51,52]);
    call(track,'WriteTo','raw');assert.deepEqual(storeRaw,raw);
    const reopened=call(null,'LoadFrom','raw'),ptr={value:null},samples=[];
    assert.equal(call(reopened,'get_allocatedSizeInBytes'),captured.total);
    const reused=call(null,'.ctor',1024);
    call(reused,'Enable');call(reused,'Disable');call(reused,'ReadFrom','raw');
    assert.equal(call(reused,'get_allocatedSizeInBytes'),1024);
    assert.equal(call(reused,'get_eventCount'),captured.count);
    call(reused,'Clear');
    assert.equal(call(reused,'get_eventCount'),0);
    call(reused,'Dispose');
    while(call(reopened,'GetNextEvent',ptr))samples.push(ptr.value.event.id)
    assert.deepEqual(samples,file.events.map(e=>e.id));
    let cursor=call(reopened,'GetEnumerator');
    assert.equal(T.iter('MoveNext',cursor),1);assert.equal(T.iter('get_Current',cursor).event.type,P.code('FRME'));
    assert.equal(call(reopened,'Resize',96,512),1);
    assert.throws(()=>T.iter('MoveNext',cursor),/changed/);
    T.iter('Reset',cursor);
    assert.equal(T.iter('MoveNext',cursor),1);
    assert.equal(T.iter('get_Current',cursor).event.deviceId,6);
    T.iter('Dispose',cursor);
    assert.throws(()=>T.iter('MoveNext',cursor),/disposed/);
    call(reopened,'Dispose');call(track,'Dispose');
    assert.equal(track.count,0);


    assert.equal(listeners.size,0);
    assert.equal(before.size,0);
    const pad=file.events[2],keys=file.events[1],mouse=file.events[3];
    const strip=t=>{
        const sequence=[],ref={value:null};
        while(call(t,'GetNextEvent',ref)){
            const e=ref.value.event;
            assert.equal(e.valid,true);
            assert.equal(e.owner,t);
            assert.ok(e.offset%t.capacity+e.span<=t.capacity);
            sequence.push(e);
            assert.ok(sequence.length<=t.count);
        }
        assert.equal(sequence.length,t.count);
        assert.equal(sequence.reduce((a,b)=>a+b.span,0),t.bytes);
        assert.ok(t.bytes<=t.capacity);
        return sequence;
    };
    let sequenceId=0,matches=0;
    for(const size of [20,39,40,52,56,64,80,91,92,100,104,111,127,128,133,168,191,256,512,1024]){
        const ring=call(null,'.ctor',size,false,-1,-1),live=[];
        call(ring,'Enable');
        let tail=0;
        for(let i=0;i<456;i++){
            const event={...[keys,pad,mouse,keys,mouse,keys,pad][i%7],id:++sequenceId};
            const n=P.align(P.size(event));
            if(n<=size){
                if(tail+n>size){
                    // Padding at the end of the current lap invalidates any older data there.
                    for(let j=live.length-1;j>=0;j--)if(live[j].end>tail)live.splice(j,1);
                    tail=0;
                }
                for(let j=live.length-1;j>=0;j--){
                    const prior=live[j];
                    if(prior.offset<tail+n&&tail<prior.end)live.splice(j,1);
                }
                live.push({offset:tail,end:tail+n,id:event.id});tail+=n;
            }
            capture(event);
            const kept=strip(ring);
            assert.deepEqual(kept.map(e=>e.id),live.map(e=>e.id));
            matches++;
            if(i%95===0){
                const bytes=ring.bytes;
                call(ring,'WriteTo','tmp');
                assert.equal(P.readTrace(storeRaw).total,bytes);
            }
        }
        call(ring,'Dispose');
    }
    const timed=call(null,'.ctor',2048);
    call(timed,'set_recordFrameMarkers',true);
    call(timed,'Enable');
    clock=0;
    turn();turn();capture({...pad,time:105});capture({...mouse,time:100});
    turn();capture({...keys,time:102});turn();
    call(timed,'Disable');
    assert.equal(timed.count,7);
    const byFrame=call(timed,'Replay');
    call(byFrame,'PlayAllFramesOneByOne');
    received.length=0;
    turn();assert.deepEqual(received,[]);assert.equal(byFrame.position,1);
    turn();assert.equal(received.length,2);assert.equal(byFrame.position,4);
    turn();assert.equal(received.length,3);assert.equal(byFrame.position,6);
    turn();assert.equal(byFrame.finished,true);assert.equal(received.length,3);
    call(byFrame,'Dispose');
    const byClock=call(timed,'Replay');
    received.length=0;
    call(byClock,'PlayAllEventsAccordingToTimestamps');
    clock=42;turn();
    assert.deepEqual(received.map(e=>[e[0],e[2]]),[[mouse.deviceId,mouse.id]]);assert.ok(Math.abs(received[0][1]-clock)<1e-9);
    clock=43;turn();assert.equal(byClock.position,1);
    clock=44.5;turn();assert.equal(byClock.position,2);
    assert.equal(received[1][0],keys.deviceId);
    assert.ok(Math.abs(received[1][1]-(44+1/60))<1e-9);
    assert.equal(byClock.finished,false);
    clock=48;turn();assert.equal(byClock.finished,true);
    assert.equal(received[2][0],pad.deviceId);
    assert.equal(before.size,0);
    call(byClock,'Dispose');call(timed,'Dispose');
    const damaged=call(null,'.ctor',128);
    call(damaged,'Enable');capture(mouse);call(damaged,'Disable');
    const original=strip(damaged)[0];
    let rejected=0;
    for(let i=0;i<raw.length;i++){
        storeRaw=raw.slice(0,i);
        assert.throws(()=>call(damaged,'ReadFrom','short'),e=>e.$type==='System.IO.IOException');
        assert.equal(strip(damaged)[0],original);rejected++;
    }
    for (const pos of [0,4,16,20,24,28,36,raw.length-4]){
        storeRaw=raw.slice();storeRaw.fill(255,pos,pos+4);
        assert.throws(()=>P.readTrace(storeRaw),e=>e.$type==='System.IO.IOException');rejected++;
    }
    call(damaged,'Dispose');
    assert.equal(matches,9120);
    assert.equal(rejected,446);
});
