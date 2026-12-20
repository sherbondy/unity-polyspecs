import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {sceneFactory as polyScene} from '../tools/runtime.mjs';
import {nativePlanar,driverPath} from '../tools/planar-host.mjs';

const capture=readFileSync('Validation/Fixtures/sensor-timing.ndjson','utf8').trim().split('\n').map(line=>JSON.parse(line));
const shape=(kind,trigger,size=1)=>({kind,d2:true,enabled:true,center:[0,0,0],size:[size,size,1],trigger});
const rigid=(type=0)=>({d2:true,bodyType:type,kinematic:type===1,gravity:0,mass:1,drag:0});
function replay({body,fixture,scenario},openPlanar,teleport=false){
    let events='';
    const stationary=shape(['BoxCollider2D','CircleCollider2D','PolygonCollider2D'][fixture],scenario===2||scenario===3);
    if(fixture===1)stationary.sphere=true;
    if(fixture===2)stationary.paths=stationary.pieces=[[-.5,-.5,.5,-.5,.5,.5,-.5,.5]];
    const doc={v:1,queries2D:true,polygons:true,world2D:{nativeStep:!!openPlanar,autoSyncTransforms:!!(scenario%2)},
        types:{Receiver:{OnTriggerEnter2D:0,OnTriggerStay2D:1,OnTriggerExit2D:2}},
        nodes:[{id:1,p:[scenario>=4?0:-1.45,0,0],body:{...rigid(),initialVelocity:[15,0,0],interpolation:teleport?1:0},
            shapes:[shape('BoxCollider2D',!stationary.trigger,.5)],scripts:[{type:'Receiver',enabled:true,fields:{}}]},
            {id:2,body:body?rigid(body===1?1:0):null,shapes:[stationary]}]};
    const s=polyScene(doc,['E','S','X'].map(key=>()=>{
        events+=key;
        if(key==='E'&&teleport)s.call('Transform','set_position',s.component(s.map[1],'Transform'),[{x:9,y:0,z:0}]);
    }),{openPlanar});
    const a=s.map[1].shapes[0].component,b=s.map[2].shapes[0].component;
    const tick=()=>{
        events='';
        s.physics.step(.02);
        return {events,touch:s.call('Collider2D','IsTouching',b,[a]),x:s.world(s.map[1]).p.x};
    };
    return {s,tick};
}
for(const native of [false,true]){
    const backend=native?'NDK host':'JavaScript';
    const needsDriver={skip:native&&!existsSync(driverPath)&&'Build the host planar driver to check both backends'};
    test(backend+' reports 540 trigger phases against Unity, including creation in overlap and separation',needsDriver,()=>{
        assert.equal(capture.length,54);
        assert.equal(new Set(capture.map(r=>r.body+'/'+r.fixture+'/'+r.scenario)).size,54);
        for(const row of capture){
            const {s,tick}=replay(row,native?nativePlanar().openPlanar:null);
            try{
                const observed=Array.from({length:10},tick);
                const name=[row.fixture,row.body,row.scenario].join('/');
                assert.deepEqual(observed.map(v=>v.events),row.events,name);
                assert.deepEqual(observed.map(v=>v.touch),row.touch,name);
                observed.forEach((v,i)=>assert(Math.abs(v.x-row.positions[i])<.00001,name+' frame '+i));
                assert.equal(s.physics.planar.steps[native?'native':'script'],10);
            }finally{s.physics.close()}
        }
    });
    test(backend+' never interpolates across a trigger teleport',needsDriver,()=>{
        const {s,tick}=replay({body:0,fixture:0,scenario:0},native?nativePlanar().openPlanar:null,true);
        try{
            tick();tick();
            const hit=tick();
            assert.equal(hit.events,'E');
            assert.equal(hit.x,9);
            s.physics.present(0,()=>assert.equal(s.world(s.map[1]).p.x,9));
            assert.equal(tick().events,'X');
        }finally{s.physics.close()}
    });
}
