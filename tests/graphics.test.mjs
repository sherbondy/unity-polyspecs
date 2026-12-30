import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/graphics';
const ref=JSON.parse(readFileSync('Validation/Fixtures/graphics/reference.json','utf8'));
const {v,q,euler,color,rotate,add}=polyMath();
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,`${a} vs ${b}`);

test('Compiled Graphic, MaskableGraphic and renderer calls keep independent tint, alpha and group state',()=>{
    const a=play(demo),s=a.state,n=s.find('Paint 0');
    a.tick(20);
    assert.deepEqual(a.messages,[['graphics.result','14']]);
    assert.deepEqual(a.logs,[]);
    assert.equal(a.script('GraphicProbe').checks,14);
    const p=n.parts[0],paint=()=>p.displayColor;
    close(paint().a,.4*.6*.6*.25);
    close(paint().r,.1*.9);
    close(paint().g,.2*.8);
    const outer=s.find('Nested opacity').components,inner=s.find('Panel 0').components;
    outer.CanvasGroup.$node.ui.group.alpha=0;
    s.ui.refresh();close(paint().a,0);
    inner.CanvasGroup.$node.ui.group.ignore=true;
    s.ui.refresh();close(paint().a,.4*.6*.25);
    outer.Canvas.$enabled=false;
    s.ui.refresh();close(paint().a,0);
    assert.equal(s.ui.hit(null,s.world(n).p,.01,-1),null);
    outer.Canvas.$enabled=true;
    s.ui.refresh();close(paint().a,.4*.6*.25);
    assert.equal(s.ui.hit(null,s.world(n).p,.01,-1).n,n);
});

test('750 Unity rect tests also hit from near fingertips at three scales, rotations and signed pads',()=>{
    const s=play(demo).state;
    assert.equal(ref.length,750);
    const counts=[0,0,0];
    for(const [i,expected,x,y,z,u,w,t,h,j,k] of ref){
        const n=s.find('Paint '+i),point=v(x,y,z);
        const ray=s.ui.hit({origin:v(u,w,t),direction:v(h,j,k)},null,10,-1);
        const tip=s.ui.hit(null,point,.06,-1);
        assert.equal(ray?.n===n,expected,'ray '+i+' at '+x+', '+y);
        assert.equal(tip?.n===n,expected,'finger '+i+' at '+x+', '+y);
        if(expected)counts[i]++;
    }
    assert.deepEqual(counts,[27,126,54]);
});

test('Inclusive edges, dynamic ray target, culling, disabled groups and in-place edits are effective immediately',()=>{
    const s=play(demo).state,n=s.find('Paint 0'),p=s.find('Panel 0');
    const g=n.components['UI.Image'],renderer=n.components.CanvasRenderer;
    const point=(x=0,y=0)=>s.project(n,v(x,y)),hit=pos=>s.ui.hit(null,pos,.01,-1)?.n===n;
    for(const [x,y] of [[-40,-30],[35,25],[-40,0],[35,0],[0,-30],[0,25]])assert(hit(point(x,y)));
    for(const [x,y] of [[-40.001,0],[35.001,0],[0,-30.001],[0,25.001]])assert(!hit(point(x,y)));
    s.call('UI.Graphic','set_raycastPadding',g,[q(-5,-10,-15,-20)]);
    assert(hit(point(64,69)));
    const pad=s.call('UI.Graphic','get_raycastPadding',g,[]);
    pad.w=100;
    assert(hit(point(64,69)));
    s.call('UI.Graphic','set_raycastTarget',g,[false]);assert(!hit(point()));
    s.call('UI.Graphic','set_raycastTarget',g,[true]);assert(hit(point()));
    s.call('CanvasRenderer','set_cull',renderer,[true]);assert(!hit(point()));
    s.call('CanvasRenderer','set_cull',renderer,[false]);assert(hit(point()));
    p.ui.group.blocks=false;assert(!hit(point()));
    p.components.CanvasGroup.$enabled=false;assert(hit(point()));
    const previous=point();
    p.p.x-=180;p.s.z=0;
    assert(!hit(previous));assert(hit(point(63,67)));
    p.s.x=0;
    assert(!hit(point()));
    p.s.x=.68;p.s.y=1.45;p.s.z=1;
    n.q=euler(33,11,26);
    const surface=point(15,13),offset=rotate(n.q,v(0,0,-.005));
    assert(hit(add(surface,offset)));
    assert(!hit(point(-56,0)));
    const shot=s.ui.hit({origin:add(surface,v(0,0,-1)),direction:v(0,0,1)},null,2,-1);
    assert.equal(shot.n,n);close(shot.depth,1);
});

test('Unscaled alpha fades progress through pause, RGB-only fades preserve alpha and a new fade supersedes the old one',()=>{
    const a=play(demo),s=a.state,n=s.find('Paint 0');
    const g=n.components['UI.Image'],renderer=n.components.CanvasRenderer;
    const get=()=>s.call('CanvasRenderer','GetColor',renderer,[]);
    a.tick(20,.02);
    s.time.timeScale=0;
    a.tick(1,.02);
    s.call('UI.Graphic','CrossFadeAlpha',g,[0,.2,false]);
    a.tick(3,.02);close(get().a,.6);
    s.call('UI.Graphic','CrossFadeAlpha',g,[.1,.2,true]);
    close(get().a,.6);
    a.tick(2,.02);close(get().a,.5);close(get().r,.9);
    s.call('Canvas','ForceUpdateCanvases',null,[]);
    close(get().a,.45);
    s.call('Canvas','ForceUpdateCanvases',null,[]);
    close(get().a,.4);
    s.call('UI.Graphic','CrossFadeColor',g,[color(1,.3,.13,1),.06,true,false]);
    a.tick(5,.02);close(get().r,1);close(get().b,.13);close(get().a,.4);
    const tint=get();
    tint.a=.8;
    close(get().a,.4);
    s.call('CanvasRenderer','SetAlpha',renderer,[.3]);
    a.tick(2,.02);close(get().a,.3);
});
