import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
const fixture='../Validation/Fixtures/stencil';
const scene=()=>play(fixture).state;

test('Sprite masks use independent groups and the same inclusive front and exclusive back range as Unity',()=>{
    const s=scene(),n=s.find('Color 0'),m=s.find('Mask 0');
    function scan(){
        let bits='';
        for(let i=-3;i<=3;i++){
            n.order=i;
            s.spriteMasks.prepare();
            bits+=n.stencilRead&m.stencilWrite?'1':'0';
        }
        return bits;
    }
    // Unity Camera.Render with a solid mask and sortingOrder -3 through 3.
    assert.equal(scan(),'0011110');
    assert.equal(s.find('Color 1').stencilRead,2);
    s.detach(m,null,true);
    assert.equal(scan(),'1111111','the group is sorted as one object');
    s.component(s.find('Group 0'),'Rendering.SortingGroup').order=-3;
    assert.equal(scan(),'0000000');
    s.detach(n,null,true);assert.equal(scan(),'0011110');
    s.call('SpriteMask','set_isCustomRangeActive',m.stencil,[0]);
    assert.equal(scan(),'1111111');
    s.detach(m,s.find('Group 0'),true);assert.equal(scan(),'0000000');
});

test('Mask interaction, cutout, sprite changes and clone isolation are preserved',()=>{
    const s=scene(),n=s.find('Color 0'),m=s.find('Mask 0');
    const mask=(k,...args)=>s.call('SpriteMask',k,m.stencil,args);
    const reader=s.component(n,'SpriteRenderer');
    assert.equal(s.component(m,'Renderer'),m.stencil);
    assert.equal(mask('get_sprite'),m.sprite);
    mask('set_alphaCutoff',.27);
    assert.equal(m.parts[0].color.a,.27);
    const group=s.duplicate(s.find('Group 0'),[]);
    const [copy,child]=s.childNodes(group);
    s.spriteMasks.prepare();
    assert.equal(child.stencilRead,copy.stencilWrite);
    assert.notEqual(n.stencilRead,child.stencilRead);
    mask('set_sprite',null);
    s.spriteMasks.prepare();assert.equal(n.stencilRead,0);
    assert.ok(child.stencilRead);assert.equal(copy.stencil.alphaCutoff,.27);
    s.call('SpriteRenderer','set_maskInteraction',reader,[2]);
    assert.equal(s.call('SpriteRenderer','get_maskInteraction',reader,[]),2);
    mask('set_sprite',copy.sprite);s.spriteMasks.prepare();
    assert.ok(n.stencilRead);
    s.call('SpriteRenderer','set_maskInteraction',reader,[0]);
    assert.equal(n.stencilRead,0);
    s.dispose(group);s.spriteMasks.prepare();
});

test('A shared mask range costs one bit even with many simultaneous writers',()=>{
    const s=scene(),m=s.find('Mask 1');
    const list=Array.from({length:12},()=>s.duplicate(m,[s.component(s.find('Group 1'),'Transform'),false]));
    s.spriteMasks.prepare();
    assert.ok(m.stencilWrite);
    for(const x of list)assert.equal(x.stencilWrite,m.stencilWrite);
});
