import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const m=polyMath();
const ref=JSON.parse(readFileSync('Validation/Fixtures/typepanel/reference.json'));
function fixture(){
    const app=play('../Validation/Fixtures/typepanel');
    const s=app.state,p=app.script('TypePanelProbe'),t=p.measure;
    const get=k=>s.call('UI.Text','get_'+k,t,[]);
    const set=(k,v)=>s.call('UI.Text','set_'+k,t,[v]);
    const resize=(x,y=36)=>s.call('RectTransform','set_sizeDelta',t.$node.components.Transform,[m.v2(x,y)]);
    app.tick(4);
    return {...app,s,p,t,get,set,resize};
}

test('Unity label settings, references and intrinsic layout survive export',()=>{
    const {s,p,get,set,t,tick,resize}=fixture();
    assert.equal(p.checks,9);
    assert.equal(get('font'),p.face);
    assert.equal(p.face.name,'LegacyRuntime');
    assert.equal(s.call('Resources','GetBuiltinResource',null,['LegacyRuntime.ttf']),p.face);
    assert.equal(s.call('Resources','GetBuiltinResource',null,['LegacyRuntime.ttf'],'Font'),p.face);
    assert.equal(s.call('Resources','GetBuiltinResource',null,['Font','LegacyRuntime.ttf']),p.face);
    assert.equal(s.call('Resources','GetBuiltinResource',null,['Texture2D','LegacyRuntime.ttf']),null);
    assert.equal(s.typography.fonts.length,1);
    set('text','Ridge 07');set('fontSize',19);set('alignment',4);
    set('supportRichText',0);set('lineSpacing',1.25);set('horizontalOverflow',0);
    assert.equal(t.$node.ui.plain,true);
    assert.equal(t.$node.ui.alignment,4);
    const preferred=()=>s.call('UI.LayoutUtility','GetPreferredWidth',null,[t.$node.components.Transform]);
    const wide=get('preferredWidth');
    assert.equal(preferred(),wide);
    resize(wide/2);
    const h=get('preferredHeight');
    set('text','07');
    assert.ok(preferred()<wide);
    assert.ok(get('preferredHeight')<h);
    set('font',null);
    assert.equal(get('font'),null);
    assert.equal(get('preferredWidth'),0);
    set('font',p.face);set('resizeTextMinSize',8);set('resizeTextMaxSize',30);
    set('resizeTextForBestFit',1);set('verticalOverflow',0);
    resize(32,19);tick();
    const small=t.$node.label.size;
    assert.ok(small>=8&&small<30);
    resize(100,72);tick();
    assert.equal(t.$node.label.size,30);
    assert.equal(get('fontSize'),19);
});

test('Compare 1,296 reference labels with 4 font styles, line spacing, rich text and overflow',()=>{
    const {set,get,resize}=fixture();
    let index=0;
    set('horizontalOverflow',0);
    for(const [i,w] of ref.widths.entries()){
        resize(w);set('lineSpacing',ref.gaps[i]);
        for(const size of ref.sizes)for(const style of [0,1,2,3]){
            set('fontSize',size);set('fontStyle',style);
            for(const text of ref.texts){
                set('text',text);
                assert.equal(get('preferredWidth'),ref.values[index++],text);
                assert.equal(get('preferredHeight'),ref.values[index++],text);
            }
        }
    }
    assert.equal(index,2*1296);assert.equal(index,ref.values.length);
});

test('48,640 integer widths match transitions captured from Text.preferredHeight in Unity',()=>{
    const {set,get,resize}=fixture();
    set('horizontalOverflow',0);
    let cases=0;
    for(const {size,text,width,steps} of ref.transitions){
        set('fontSize',size);set('text',text);
        assert.equal(get('preferredWidth'),width);
        for(let w=1,k=0;w<=320;w++){
            while(w>=steps[k+2])k+=2;
            resize(w);
            assert.equal(get('preferredHeight'),steps[k+1],text+' at '+size+' px, width '+w);
            cases++;
        }
    }
    assert.equal(cases,48640);
});

test('uGUI effects preserve alpha and vertex attributes, cache unchanged frames and reset on disable',()=>{
    const {s,p,tick}=fixture();
    const bar=p.bar.$node,paint=bar.ui.art;
    assert.equal(paint.picture.stride,12);
    assert.equal(paint.picture.indices.length,12);
    const values=paint.picture.vertices;
    assert.equal(values[1],values[49]-5);
    assert.equal(values[11],p.bar.effectColor.a);
    tick();
    assert.equal(bar.ui.art,paint);
    s.call('UI.Shadow','set_effectDistance',p.bar,[m.v2(800,-720)]);
    assert.deepEqual({...p.bar.effectDistance},{x:600,y:-600});
    s.call('UI.Graphic','set_color',bar.components[bar.kind],[m.color(1,1,1,.5)]);
    tick();
    assert.notEqual(bar.ui.art,paint);
    assert.equal(bar.ui.art.picture.vertices[11],p.bar.effectColor.a*.5);
    s.call('UI.Shadow','set_useGraphicAlpha',p.bar,[false]);
    tick();
    assert.equal(bar.ui.art.picture.vertices[11],p.bar.effectColor.a);
    const outline=s.typography.effectMesh(bar.parts[0].picture,bar.parts[0].color,[p.stroke]);
    assert.equal(outline.indices.length,30);
    assert.equal(outline.vertices.length,20*12);
    assert.equal(outline.vertices[11],1);
    assert.equal(s.component(p.stroke.$node,'UI.Shadow'),p.stroke);
    s.call('Behaviour','set_enabled',p.bar,[false]);
    tick();assert.equal(bar.ui.art,null);
});
