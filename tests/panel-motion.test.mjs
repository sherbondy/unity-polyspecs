import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),api='UIElements.',xp=api+'Experimental.',anim=xp+'ValueAnimation`1',style=xp+'StyleValues';
const near=(actual,want,eps=.00001)=>assert.ok(Math.abs(actual-want)<eps,actual+' expected '+want);
function sample(){
    const methods=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,scroll:true,clip:true,
        panelMotion:true,toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:api+'VisualElement',name:'Fly',rect:[15,25,51,95],
                background:[1,0,0,1],opacity:.6}]}}}}]},methods);
    const e=s.map[1].document.root.children[0],m=s.toolkit.motion;
    const make=fn=>({id:methods.push((s,args)=>fn(...args))-1});
    const animate=(name,...a)=>s.call(xp+'ITransitionAnimations',name,e,a);
    const call=(x,k,...args)=>s.call(anim,k,x,args);
    const run=(x,k,...args)=>s.call(api+'ITransform',k,x.transform,args);
    const at=ms=>{s.time.unscaledTime=ms/1000;m.tick();s.toolkit.refresh()};
    const styles=obj=>Object.assign(s.zero(style),obj);
    return {s,e,call,animate,run,make,at,styles};
}
test('UI Toolkit value animations reuse callbacks, read from lazily, stop once and recycle explicitly',()=>{
    const {s,e,call,animate,make,at}=sample(),seen=[];
    const a=animate('Start',1,2,500,make((element,z)=>{assert.equal(element,e);seen.push(z)}));
    call(a,'KeepAlive');
    call(a,'OnCompleted',make(()=>seen.push('old')));
    call(a,'OnCompleted',make(()=>seen.push('done '+call(a,'get_isRunning'))));
    assert.equal(call(a,'get_isRunning'),1);
    assert.equal(call(a,'get_autoRecycle'),0);
    at(0);at(125);at(500);at(550);
    assert.deepEqual(seen,[1,1.4375,2,'done 0']);
    call(a,'Stop');call(a,'Start');at(800);call(a,'Stop');
    assert.deepEqual(seen.slice(4),[1.75,'done 0']);
    call(a,'Recycle');
    assert.throws(()=>call(a,'Start'),/recycled/);
    let calls=0;
    const b=animate('Start',make(()=>++calls+4),10,0,make((z,n)=>seen.push(n)));
    assert.equal(call(b,'get_durationMs'),1);assert.equal(calls,0);
    at(800);at(801);
    assert.equal(calls,1);
    assert.deepEqual(seen.slice(-2),[5,10]);
    assert.equal(call(b,'get_durationMs'),400);
    assert.equal(call(b,'get_isRunning'),0);
    assert.equal(call(b,'get_to'),0);
    assert.throws(()=>call(b,'Stop'),/recycled/);
});
test('style animation resolves current values, interpolates colors and permits easing overshoot',()=>{
    const {s,e,animate,make,call,styles,at}=sample();
    const goal=styles({top:100,opacity:0,backgroundColor:M.color(0,0,1)});
    const a=animate('Start',goal,1000);
    assert.equal(call(a,'get_from').top,25);
    goal.top=999;
    at(500);
    near(e.style.top,81.25);
    near(e.style.opacity,.15);
    near(e.style.backgroundColor.r,.25);
    near(e.style.backgroundColor.b,.75);
    assert.equal(e.local.y,81.25);
    near(e.node.parts[0].color.a,.15);
    at(1000);
    const b=animate('Start',styles({top:25,opacity:.6}),styles({top:50,opacity:1}),500);
    call(b,'Ease',{builtin:[xp+'Easing','OutBack']});
    at(1250);
    near(e.style.top,52.1924375);
    near(e.style.opacity,1.035079);
    near(e.node.parts[0].color.a,1);
    at(1500);
    animate('Start',styles({opacity:0}),styles({top:99,opacity:1}),500);
    assert.throws(()=>at(1700),/Missing initial style/);
});
test('animation shortcuts update layout and the transform read by the renderer and hit testing',()=>{
    const {s,e,animate,call,run,at}=sample();
    animate('Layout',{x:120,y:100,width:100,height:100},100);
    animate('Scale',2,100);
    animate('Position',M.v(12,40,1),100);
    animate('Rotation',M.axisAngle(90,M.v(0,0,1)),100);
    at(50);
    near(e.style.width,87.75);
    near(e.style.height,98.75);
    near(e.bounds.x,93.75+9);
    near(e.bounds.y,81.25+30);
    near(e.node.p.z,.75);
    near(e.node.s.x,1.75);
    near(e.node.q.z,-Math.sin(67.5*M.rad*.5));
    near(run(e,'get_position').y,30);
    near(run(e,'get_scale').z,1);
    near(run(e,'get_rotation').z,Math.sin(67.5*M.rad*.5));
    const rotation=s.call(api+'IStyle','get_rotate',e.style,[]);
    const value=s.call(api+'StyleRotate','get_value',rotation,[]);
    near(s.call(api+'Rotate','get_angle',value,[]).value,67.5);
    at(100);
    call(animate('TopLeft',M.v2(20,6),200),'Ease',null);
    call(animate('Size',M.v2(40,60),200),'Ease',null);
    at(200);
    near(e.style.left,70);near(e.style.top,53);near(e.bounds.width,70);near(e.bounds.height,80);
});
test('easing curves match Unity values at corners, midpoints and overshoot',()=>{
    const {s}=sample();
    for(const [name,points] of Object.entries({
        InOutSine:[.02447,.14645,.5],OutBounce:[.07563,.47266,.76563],InOutBounce:[.03,.11719,.5],
        OutElastic:[1.25,.91161,1.01563],InOutElastic:[-.00098,-.00781,.5],InOutBack:[-.02323,-.04385,.5],
        OutBack:[.40883,.81741,1.0877],InCirc:[.00501,.03175,.13397],OutQuad:[.19,.4375,.75],
        InOutCirc:[.01010,.06699,.5],Step:[0,0,1]
    })){
        const t=[0,.1,.25,.5,1];
        [0,...points,1].forEach((want,i)=>near(s.call(xp+'Easing',name,null,[t[i]]),want,.00002));
    }
});
test('a completion can start its successor with a fresh clock even when gameplay is paused',()=>{
    const {s,e,animate,call,make,styles,at}=sample();
    s.time.timeScale=0;
    let completed=0;
    const next=make(()=>{
        ++completed;
        animate('Start',styles({opacity:1}),styles({opacity:0}),500);
    });
    call(animate('Start',styles({opacity:0}),styles({opacity:1}),500),'OnCompleted',next);
    at(500);
    assert.equal(completed,1);near(e.style.opacity,1);
    at(750);near(e.style.opacity,.25);
    at(1000);near(e.style.opacity,0);
    assert.equal(completed,1);
});

test('StyleValues shares the initialized collection while preserving the original default value',()=>{
    const {s}=sample(),write=(x,k,n)=>s.call(style,'set_'+k,x,[n]),get=(x,k)=>s.call(style,'get_'+k,x,[]);
    const a=s.zero(style),b=M.copy(a);
    write(b,'borderTopLeftRadius',6);
    assert.equal(get(a,'borderTopLeftRadius'),0);
    const c=M.copy(b);
    write(c,'borderTopLeftRadius',10);
    assert.equal(get(b,'borderTopLeftRadius'),10);
    const d=M.copy(a);
    write(a,'borderColor',M.color(.1,.2,.3,.4));
    const tint=get(d,'borderColor');
    assert.equal(tint.b,.3);tint.b=1;
    assert.equal(get(a,'borderColor').b,.3);
    write(a,'flexGrow',4);write(a,'flexShrink',3);
    assert.equal(get(a,'flexGrow'),3);
    assert.equal(get(a,'flexShrink'),0);
});

test('border animation reads the left edge, updates all sides and preserves independent widths and radii',()=>{
    const {s,e,animate,call,at}=sample();
    const set=(x,k,n)=>s.call(style,'set_'+k,x,[n]),get=(x,k)=>s.call(style,'get_'+k,x,[]);
    const goal=s.zero(style);
    const sides=['Top','Right','Bottom','Left'],radii=['TopLeft','TopRight','BottomRight','BottomLeft'];
    for(let i=0;i<4;i++){
        set(goal,'border'+sides[i]+'Width',4*(i+1));
        set(goal,'border'+radii[i]+'Radius',4*(i+1));
    }
    s.call(api+'IStyle','set_borderLeftColor',e.style,[M.color(1,0,0,1)]);
    set(goal,'borderColor',M.color(0,0,1,.5));
    const a=animate('Start',goal,1000),from=call(a,'get_from');
    near(get(from,'borderColor').r,1);
    set(goal,'borderLeftWidth',20);
    at(500);
    for(let i=0;i<4;i++){
        const edge='border'+sides[i],radius='border'+radii[i]+'Radius';
        near(e.style[edge+'Color'].r,.25);
        near(e.style[edge+'Color'].b,.75);
        near(e.style[edge+'Color'].a,.625);
        near(e.style[edge+'Width'],i===3?15:3*(i+1));
        near(e.style[radius],3*(i+1));
    }
    at(1000);
    near(e.style.borderLeftWidth,20);
    near(e.style.borderBottomRightRadius,12);
});

test('transition callbacks are callable, replaceable, and can be cleared before a tick',()=>{
    const {s,e,call,make,animate,at}=sample();
    const seen=[];
    const a=animate('Start',10,40,1000,make((_,value)=>seen.push(value)));
    assert.equal(s.broadcast(call(a,'get_initialValue'),[e]),10);
    assert.equal(s.broadcast(call(a,'get_interpolator'),[20,40,.75]),35);
    call(a,'set_initialValue',make(()=>20));
    assert.equal(call(a,'get_from'),20);
    call(a,'set_initialValue',make(()=>60));
    at(500);
    assert.deepEqual(seen,[35]);
    call(a,'set_interpolator',null);
    at(700);
    assert.deepEqual(seen,[35]);
    const b=animate('Size',M.v2(80,60),500);
    const apply=call(b,'get_valueUpdated');
    s.broadcast(apply,[e,M.v2(70,50)]);
    near(e.style.width,70);
    call(b,'set_valueUpdated',null);
    at(1100);
    near(e.style.width,70);
    assert.deepEqual(seen,[35]);
});
