import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyScreenSurface} from '../tools/runtime.mjs';
test('solid camera presents opaque RGB without changing game data or composited targets',()=>{
    for(const alpha of [0,.4,1]){
        const rgba=Object.freeze([.12,.17,.3,alpha]);
        const camera=Object.freeze({color:true,clear:rgba,clearFlags:2,mask:12});
        assert.deepEqual(structuredClone(polyScreenSurface(camera,true,false)),{...camera,clear:[.12,.17,.3,1]});
        assert.equal(polyScreenSurface(camera,false,false),camera);
        assert.equal(polyScreenSurface(camera,true,true),camera);
        for(const flags of [1,3,4]){
            const overlay={...camera,color:flags!==1,clearFlags:flags};
            assert.equal(polyScreenSurface(overlay,true,false),overlay);
        }
        assert.equal(camera.clear[3],alpha);
    }
});
function panel(){
    const s=polyScene({v:1,aspect:4/3,viewportWidth:640,screenWidth:30,ui:true,display:true,camera:1,
        canvasApi:true,layout:true,input:[],touches:true,nodes:[
            {id:1,name:'View',camera:true,p:[0,0,-1],projection:{aspect:4/3,ortho:true,size:2}},
            {id:2,name:'Score',overlay:true,screenCanvas:[800,600],rect:[-400,-300,800,600],
                ui:{canvas:true,screen:true,enabled:true,pivot:[.5,.5],size:[800,600],scaleFactor:.8}},
            {id:3,parent:2,name:'Button',p:[50,-25,0],rect:[-50,-20,100,40],
                ui:{size:[100,40],pivot:[.5,.5],anchor:[50,-25],anchorMin:[.5,.5],anchorMax:[.5,.5]}},
            {id:4,name:'Fixed',camera:true,projection:{aspect:2,fixedAspect:true,rect:[0,0,.5,1]}}
        ]},[]);
    const screen=(name,...args)=>s.call('Screen',name,null,args);
    const display=name=>s.call('Display','get_'+name,s.call('Display','get_main',null,[]),[]);
    const size=()=>[screen('get_width'),screen('get_height'),screen('get_orientation')];
    return {s,screen,display,size,frame:()=>s.tick(1/60)};
}
test('Changing panel orientation updates projection, display, canvas and physical pointer mapping at one frame boundary',()=>{
    const {s,screen,display,size,frame}=panel();
    const button=s.map[3],ui=()=>s.call('Transform','get_position',button.components.Transform,[]);
    frame();
    assert.deepEqual(size(),[640,480,3]);
    screen('set_orientation',1);
    assert.deepEqual(size(),[640,480,3]);
    frame();
    assert.deepEqual(size(),[480,640,1]);
    assert.equal(display('systemHeight'),640);
    assert.equal(display('renderingWidth'),480);
    assert.equal(s.map[1].projection.aspect,.75);
    assert.equal(s.map[4].projection.aspect,2);
    assert.deepEqual(Array.from(s.map[2].raw.screenCanvas),[600,800]);
    assert.equal(screen('get_safeArea').height,640);
    assert.equal(s.doc.screenWidth,30);
    const p=ui(),pointer=s.canvasSpace.pointer(button,s.world(button).p,null);
    assert.equal(p.x,280);assert.equal(p.y,300);
    assert.ok(Math.abs(pointer.x-p.x)<1e-4&&Math.abs(pointer.y-p.y)<1e-4);
    screen('set_orientation',4);frame();
    assert.deepEqual(size(),[640,480,4]);
    screen('set_autorotateToLandscapeLeft',0);
    screen('set_autorotateToLandscapeRight',0);
    screen('set_orientation',5);frame();
    assert.equal(screen('get_autorotateToLandscapeLeft'),0);
    assert.deepEqual(size(),[480,640,1]);
});
test('SetResolution uses the virtual display and distinguishes the boolean and FullScreenMode overloads',()=>{
    const {s,screen,frame,size}=panel();
    screen('SetResolution',1024,576,3);
    frame();
    assert.deepEqual(size(),[1024,576,3]);
    assert.equal(screen('get_fullScreen'),0);
    assert.equal(screen('get_fullScreenMode'),3);
    s.call('Screen','SetResolution',null,[720,1280,1],'System.Boolean');
    frame();
    assert.deepEqual(size(),[720,1280,1]);
    assert.equal(screen('get_fullScreen'),1);
    screen('SetResolution',0,-7,3);frame();
    assert.deepEqual(size(),[720,1280,1]);
    assert.equal(screen('get_currentResolution').height,1280);
    assert.equal(screen('get_cutouts').length,0);
});
test('A panel resize ends active touches and subsequent taps use the new pixel axes',()=>{
    const {s,screen,frame}=panel();
    const taps=()=>s.contacts.input('get_touches');
    s.contacts.sample(14,.25,.75,true);frame();
    const original=taps()[0];
    assert.equal(original.position.x,160);
    assert.equal(original.position.y,360);
    screen('set_orientation',1);frame();
    const canceled=taps()[0];
    assert.equal(canceled.phase,4);
    assert.equal(canceled.fingerId,original.fingerId);
    frame();assert.equal(taps().length,0);
    s.contacts.sample(18,.25,.75,true);frame();
    const current=taps()[0];
    assert.equal(current.position.x,120);
    assert.equal(current.position.y,480);
    assert.equal(current.deltaPosition.x,0);
    assert.equal(current.deltaPosition.y,0);
});
