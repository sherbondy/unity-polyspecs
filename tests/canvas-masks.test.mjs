import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyMath} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/canvas-masks';

test('Canvas stencil intervals isolate siblings, nest under existing masks and follow a reparent',()=>{
    const {state:s}=play(demo);
    const west=s.find('West'),east=s.find('East'),middle=s.find('Middle'),inset=s.find('Inset');
    const green=s.find('Green'),red=s.find('Red'),cyan=s.find('Cyan');
    const mask=n=>n.ui.mask;
    assert.equal(mask(west).bit,128);
    assert.equal(mask(west).bit,mask(east).bit);
    assert.equal(mask(inset).bit,64);
    assert.equal(green.ui.stencil,192);
    assert.equal(red.ui.stencil,128);
    assert(mask(west).open<cyan.drawOrder&&cyan.drawOrder<mask(west).close);
    assert(mask(west).close<mask(middle).open&&mask(middle).close<mask(east).open);
    assert(mask(middle).open<mask(inset).open&&mask(inset).close<mask(middle).close);
    assert(mask(inset).open<green.drawOrder&&green.drawOrder<mask(inset).close);
    s.detach(inset,west,false);s.ui.refresh();
    assert(mask(inset).close<mask(west).close);
    s.reorder(east,0);s.ui.refresh();
    assert(mask(east).close<mask(west).open);
    s.call('Behaviour','set_enabled',west.components['UI.Mask'],[false]);
    s.ui.refresh();
    assert.equal(mask(west).bit,0);
    assert.equal(green.ui.stencil,128);
    assert.equal(cyan.ui.stencil,0);
    assert.equal(mask(inset).parentBits,0);
    s.enable(inset,false);s.ui.refresh();
    assert(!s.active(green));
    s.enable(inset,true);s.ui.refresh();
    assert.equal(mask(inset).bit,128);
    assert.equal(green.ui.stencil,128);
});

test('UGUI mask hit tests use the mask rectangle, including transparent corners unless a threshold is requested',()=>{
    const {state:s}=play(demo);
    const n=s.find('West'),cyan=s.find('Cyan');
    const point=(x,y)=>s.project(n,polyMath().v(x,y));
    assert.equal(s.ui.hit(null,point(29,29),.04,-1).n,cyan);
    assert.equal(s.ui.hit(null,point(30.01,29),.04,-1),null);
    const words=s.find('Viewport label');
    assert.equal(words.ui.stencil,128);
    assert.equal(words.label.displayColor.a,1);
    const view=s.find('Viewport');
    view.ui.mask.padding=[10,0,0,0];s.ui.refresh();
    assert.equal(s.ui.hit(null,s.project(view,polyMath().v(-20,0)),.01,-1),null);
    s.call('UI.MaskableGraphic','set_maskable',words.components['UI.Text'],[false]);
    assert.equal(words.ui.maskable,false);
    assert.equal(s.ui.hit(null,s.project(view,polyMath().v(-20,0)),.01,-1)?.n,words);
});

test('No host stencil falls back to clipping planes and does not draw a hidden mask',()=>{
    const s=play(demo,new Map(),{canvasMasks:false}).state;
    assert.equal(s.find('West').ui.mask.bit,0);
    assert.equal(s.find('West').ui.draw[4],0);
    assert.equal(s.find('Cyan').ui.planes.length,12);
    assert.equal(s.find('Red').ui.stencil,0);
    assert.equal(s.find('Viewport label').label.displayColor.a,0);
});

test('An exhausted stencil budget falls back on the inner mask, keeping low bits for SpriteMask',()=>{
    const a=play(demo),s=a.state;
    s.spriteMasks={prepare:()=>7};
    s.ui.refresh();
    assert.equal(s.find('West').ui.mask.bit,128);
    assert.equal(s.find('Inset').ui.mask.bit,0);
    assert.equal(s.find('Green').ui.stencil,128);
    assert(s.find('Green').ui.planes.length>0);
    s.ui.refresh();
    assert.equal(a.logs.filter(l=>l.startsWith('PS222')).length,1);
    s.spriteMasks=null;
    s.ui.refresh();
    assert.equal(s.find('Green').ui.stencil,192);
});
