import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';

const m=polyMath(),{v,v2,q}=m;
const ref=JSON.parse(readFileSync('Validation/Fixtures/canvas-space/reference.json','utf8'));
const close=(p,values,eps=1e-5)=>{
    const d=Math.hypot(...m.ar(p).map((v,i)=>v-values[i]));
    assert(d<=eps,'distance '+d+' from ['+values+']');
};
function setup(){
    const a=play('../Validation/Fixtures/canvas-space'),s=a.state;
    const probe=a.script('CanvasSpaceProbe'),cam=probe.view;
    const util=(name,...args)=>s.call('RectTransformUtility',name,null,args);
    const rect=(node,name,...args)=>s.call('RectTransform',name,node.components.Transform,args);
    return {a,s,probe,cam,util,rect};
}

test('360 Unity camera samples across nested, tilted and nonuniform rects preserve world and local coordinates',()=>{
    const {s,cam,util}=setup();
    const view=cam.$node.projection;view.size=.4;
    const width=s.call('Camera','get_pixelWidth',cam,[]),height=width/view.aspect,pad=q(-2,9,5,-3);
    let hits=0;
    assert.equal(ref.rows.length,360);
    for(const [ortho,name,x,y,origin,direction,hit,ok,okWorld,lx,ly,point] of ref.rows){
        view.ortho=ortho;
        const t=s.component(s.find(name),'RectTransform'),p=v2(x*width,y*height),r=util('ScreenPointToRay',cam,p);
        close(r.origin,origin,1e-6);close(r.direction,direction,1e-6);
        const contains=!!util('RectangleContainsScreenPoint',t,p,cam,pad);
        assert.equal(contains,hit);
        if(hit)hits++;
        const out={};
        assert.equal(!!util('ScreenPointToLocalPointInRectangle',t,p,cam,s.ref(out,'l')),ok);
        assert.equal(!!util('ScreenPointToWorldPointInRectangle',t,p,cam,s.ref(out,'w')),okWorld);
        close(out.l,[lx,ly],.00015);close(out.w,point,1e-6);
    }
    assert.equal(hits,100);
});

test('Relative bounds, world corners and all 14 layout snapshots match Unity after flips and recursive swaps',()=>{
    const {s,util,rect}=setup();
    for(const [a,b,center,size] of ref.boxes){
        const r=util('CalculateRelativeRectTransformBounds',s.component(s.find(a),'Transform'),s.component(s.find(b),'Transform'));
        close(r.center,center,.00005);close(r.size,size,.00005);
    }
    const corners=new Array(4);
    rect(s.find('Panel child'),'GetWorldCorners',corners);
    corners.forEach((p,i)=>close(p,ref.corners[i],1e-6));
    const board=s.find('No input'),child=s.find('Panel child'),tx=n=>s.component(n,'RectTransform');
    const set=(n,k,a,b)=>rect(n,'set_'+k,v2(a,b));
    const get=(n,k)=>rect(n,'get_'+k);
    set(board,'pivot',.2,.7);set(board,'anchorMin',.1,.3);set(board,'anchorMax',.75,.8);
    set(child,'pivot',.5,.1);set(child,'anchorMin',.1,.4);set(child,'anchorMax',.4,.4);
    let index=0,diffs=[];
    function check(){
        for(const item of [board,child]){
            const [label,...expected]=ref.flips[index++];
            const values=['pivot','anchorMin','anchorMax','anchoredPosition','sizeDelta'].flatMap(key=>Array.from(m.ar(get(item,key))));
            values.push(...item.rect.slice(2));
            for(const [j,x] of values.entries())if(Math.abs(x-expected[j])>.0001)diffs.push([index-1,label,j,x,expected[j]]);
        }
    }
    check();
    for(const keep of [false,true])for(const axis of [0,1,2]){
        if(axis===2)util('FlipLayoutAxes',tx(board),keep,true);else util('FlipLayoutOnAxis',tx(board),axis,keep,true);
        check();
    }
    assert.equal(index,14);
    assert.deepEqual(diffs,[]);
});

test('Real C# EventSystem callbacks carry the press camera after the pointer leaves its original graphic',()=>{
    const {a,s,probe}=setup();
    const trace=readFileSync('Validation/Interop/CanvasSpaceTrace.js','utf8');
    const marks=[],host={PolySpecs:{object:id=>({getTransform:()=>({getLocalPosition:()=>s.map[id].p})})}};
    const driver=new Function('global','print',trace+';return polyExtension.beforeTick')(host,msg=>marks.push(msg));
    for(let i=0;i<17;i++){driver(s);a.tick()}
    assert.equal(probe.checks,14);assert.equal(probe.moves,2);
    close(probe.dragPoint,[110,22]);
    assert.match(marks[0],/native drag outside board PASS/);
    assert.deepEqual(a.logs,[]);
});

test('Overlay API uses a virtual pixel grid, pixel snapping can be disabled and points outside still hit the plane',()=>{
    const {s,util,probe,rect}=setup(),root=probe.canvas.$node,t=probe.target,n=t.$node;
    const width=1280,height=Math.round(width/s.doc.aspect);
    root.raw.screenCanvas=[width/1.5,height/1.5];
    root.ui.screen=true;root.ui.scaleFactor=1.5;root.ui.pixelPerfect=true;
    root.rect=[-width/3,-height/3,width/1.5,height/1.5];
    rect(n,'set_pivot',v2(.2,.7));
    rect(n,'set_sizeDelta',v2(35.5,44.4));
    rect(n,'set_anchoredPosition',v2(31.4,-11.8));
    const p=v2(4.33,5.99),adjust=()=>util('PixelAdjustPoint',p,t,probe.canvas);
    close(adjust(),[4.6,5.8]);
    const box=util('PixelAdjustRect',t,probe.canvas);
    close(v2(box.width,box.height),[36,44]);
    root.ui.pixelPerfect=false;
    close(adjust(),[4.33,5.99]);
    const place=v2(width/2+1.5*31.4,height/2-1.5*11.8),out={};
    assert.equal(util('RectangleContainsScreenPoint',t,place),1);
    assert.equal(util('ScreenPointToLocalPointInRectangle',t,place,null,s.ref(out,'p')),1);
    close(out.p,[0,0]);
    const far=v2(10,30);
    assert.equal(util('RectangleContainsScreenPoint',t,far),0);
    assert.equal(util('ScreenPointToWorldPointInRectangle',t,far,null,s.ref(out,'w')),1);
    close(out.w,[10,30,0]);
    assert.equal(s.canvasSpace.eventCamera(n),null);
});

test('An overlay exposes Unity pixels to scripts while tracked hands intersect the physical XR panel',()=>{
    const panel={id:1,name:'HUD',p:[1,2,3],q:m.ar(m.euler(v(12,30,5))),s:[.00125,.00125,.00125],
        overlay:true,screenCanvas:[800,600],rect:[-400,-300,800,600],
        ui:{canvas:true,enabled:true,screen:true,scaleFactor:.8,pivot:[.5,.5],size:[800,600]}};
    const button={id:2,parent:1,name:'Button',p:[50,-25,0],rect:[-50,-20,100,40],
        ui:{pivot:[.5,.5],size:[100,40],anchor:[50,-25],anchorMin:[.5,.5],anchorMax:[.5,.5]}};
    const s=polyScene({v:1,aspect:4/3,viewportWidth:640,screenWidth:30,ui:true,canvasApi:true,layout:true,nodes:[panel,button]},[]);
    const t=s.map[2].components.Transform,r=s.map[1].components.Transform;
    const call=(name,...args)=>s.call('Transform',name,t,args);
    assert.equal(s.call('Screen','get_width',null,[]),640);
    assert.equal(s.call('Screen','get_height',null,[]),480);
    close(s.call('Transform','get_position',r,[]),[320,240,0]);
    close(call('get_position'),[360,220,0]);
    close(call('get_rotation'),[0,0,0,1]);
    close(call('get_lossyScale'),[.8,.8,.8]);
    close(s.canvasSpace.pointer(s.map[2],s.world(s.map[2]).p,null),[360,220]);
    close(call('TransformPoint',v(30,10,0)),[384,228,0]);
    close(call('InverseTransformVector',v(8,40,0)),[10,50,0]);
    // Compiled Transform writes and runtime dispatch share the overlay conversion.
    const tilt=m.axisAngle(90,v(0,0,1));
    s.writePose(s.map[2],v(376,244,0),tilt);
    close(call('get_localPosition'),[70,5,0]);
    close(call('TransformVector',v(1,0,0)),[0,.8,0]);
    s.writeRotation(s.map[2],m.q());
    close(call('TransformVector',v(1,0,0)),[.8,0,0]);
    call('SetPositionAndRotation',v(312,240,0),m.q());
    close(call('get_localPosition'),[-10,0,0]);
    s.writePose(s.map[1],v(40,12,0),tilt);
    close(s.world(s.map[1]).p,[1,2,3]);
    close(s.call('Transform','get_position',r,[]),[320,240,0]);
    call('set_position',v(400,256,0));
    close(call('get_localPosition'),[100,20,0]);
    const corners=new Array(4);
    s.call('RectTransform','GetWorldCorners',t,[corners]);
    close(corners[0],[360,240,0]);close(corners[2],[440,272,0]);
    const rotation=m.axisAngle(90,v(0,0,1));
    call('set_rotation',rotation);
    close(call('TransformVector',v(1,0,0)),[0,.8,0]);
    close(s.world(s.map[1]).p,[1,2,3]);
    call('SetParent',null,1);
    close(call('get_position'),[400,256,0]);
    call('SetParent',r,1);
    close(call('get_localPosition'),[100,20,0]);
    close(s.world(s.map[1]).p,[1,2,3]);
});
