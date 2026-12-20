import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function view(root,flags={},adapter={},program=[]){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        ui:true,panelGrid:true,styleSheets:true,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        aspect:1.5,ortho:1,valueContracts:true,...flags,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:360,height:240,root}}}]},program,adapter);
    const panel=s.map[1].document.root;
    const set=(e,k,value)=>s.call(api+'IStyle','set_'+k,e.style,[value]);
    const get=(e,k)=>s.call(api+'IResolvedStyle','get_'+k,e.resolved,[]);
    const tick=()=>s.tick(1/60);
    tick();return {s,panel,set,get,tick};
}
const box=e=>[e.local.x,e.local.y,e.local.width,e.local.height];


const px=n=>[3,n,1],fr=n=>[3,n,9],pct=n=>[3,n,2];
const repeat=(n,...items)=>[10,18,[typeof n==='number'?[2,n]:[7,n],[11],...items]];
const minmax=(a,b)=>[10,17,[a,[11],b]];
const line=(line,span)=>[line,span];
const piece=(extra={})=>({auto:3,...extra});
function grid(entries,columns=[repeat(3,fr(1))],more={}){
    const sheet={type:api+'StyleSheet',name:'Gallery',fields:{
        rules:[{parts:[[0,'.grid']],specificity:10,index:0}],
        declarations:[{$plan:[['gridTemplateColumns',columns],
            ['gridAutoRows',[px(45)]],['gridAutoFlow',[[7,'row-dense']]]]}]
    }};
    const ctx=view({rect:[0,0,360,240],classes:['grid'],sheets:[{$asset:0}],
        columnGap:6,rowGap:7,display:2,...more,children:entries},{assets:[sheet]});
    return {...ctx,boxes:()=>ctx.panel.children.map(box)};
}
const parts=(n,seed=[])=>Array.from({length:n},(_,i)=>piece(seed[i]));
const wide={gridColumnStart:line(0,2)};
const tall={gridRowStart:line(0,2)};

test('Dense row packing fills a hole left by adjacent spans without changing the element tree',()=>{
    const ctx=grid(parts(5,[wide,wide,tall]));
    const {get,panel,boxes,set,tick}=ctx;
    assert.deepEqual([...get(panel,'gridTemplateColumns')],[116,116,116]);
    assert.deepEqual([...get(panel,'gridTemplateRows')],[45,45,45]);
    assert.deepEqual([...boxes()],[[0,0,238,45],[0,52,238,45],[244,0,116,97],[0,104,116,45],[122,104,116,45]]);
    set(panel,'gridAutoFlow',0);tick();
    assert.deepEqual(boxes()[2],[244,52,116,97]);
    set(panel.children[1],'display',1);
    set(panel,'gridAutoFlow',2);tick();
    assert.deepEqual(boxes()[3],[0,52,116,45]);
    set(panel.children[1],'display',0);tick();
    assert.deepEqual(boxes()[3],[0,104,116,45]);
});
test('Explicit and negative lines reserve the same cells regardless of document order',()=>{
    const {boxes}=grid(parts(5,[null,{gridRowStart:line(1),gridColumnStart:line(-2)},null,
        {gridRowStart:line(1),gridColumnStart:line(1),gridColumnEnd:line(3)}]));
    assert.deepEqual([...boxes()],[[0,52,116,45],[244,0,116,45],[122,52,116,45],[0,0,238,45],[244,52,116,45]]);
});
test('A fractional minimum freezes before the remaining space is divided; gaps and percentages use the content box',()=>{
    const {boxes}=grid(parts(3),[minmax(px(140),fr(1)),fr(2),pct(25)],{padding:[10,5,10,5]});
    assert.deepEqual([...boxes()],[[10,5,140,45],[156,5,103,45],[265,5,85,45]]);
});
test('Auto fit collapses empty tracks while auto fill keeps space for them',()=>{
    for(const [key,expected] of [['auto-fill',85.5],['auto-fit',177]]){
        const {boxes}=grid(parts(2),[repeat(key,minmax(px(80),fr(1)))]);
        assert.deepEqual(boxes()[0],[0,0,expected,45]);
        assert.deepEqual(boxes()[1],[expected+6,0,expected,45]);
    }
});
test('Column-dense placement uses cyclic implicit tracks and respects alignment and margins',()=>{
    const {panel,set,tick,s,boxes,get}=grid(parts(4,[tall,null,tall,{margin:[2,1,4,2],rect:[0,0,12,10],auto:0}]),[px(70)]);
    const track=n=>s.call(api+'GridTrackSize','Pixels',null,[n]);
    set(panel,'gridTemplateRows',[track(40),track(45),track(50)]);
    set(panel,'gridAutoColumns',[track(50),track(38)]);
    set(panel,'gridAutoFlow',3);set(panel.children[3],'justifySelf',3);set(panel.children[3],'alignSelf',2);
    tick();
    assert.deepEqual([...get(panel,'gridTemplateColumns')],[70,50]);
    assert.deepEqual([...boxes()],[[0,0,70,92],[0,99,70,50],[76,0,50,92],[110,118.5,12,10]]);
});
test('Negative implicit lines precede explicit tracks; clearing an inline template restores the style sheet',()=>{
    const {s,panel,set,get,tick,boxes}=grid(parts(2,[{gridColumnStart:line(-5),gridRowStart:line(1)},
        {gridColumnStart:line(1),gridColumnEnd:line(-1),gridRowStart:line(1)}]));
    set(panel,'gridAutoColumns',[s.call(api+'GridTrackSize','Pixels',null,[18])]);tick();
    assert.deepEqual([...get(panel,'gridTemplateColumns')],[18,108,108,108]);
    assert.deepEqual([...boxes()],[[0,0,18,45],[24,0,336,45]]);
    set(panel,'gridTemplateColumns',[s.call(api+'GridTrackSize','Pixels',null,[70])]);tick();
    assert.deepEqual([...get(panel,'gridTemplateColumns')],[18,18,18,70]);
    set(panel,'gridTemplateColumns',{$style:true,keyword:1});tick();
    assert.deepEqual([...get(panel,'gridTemplateColumns')],[18,108,108,108]);
});

test('Imported single spans occupy the end line and preserve explicit start lines',()=>{
    const sheet={type:api+'StyleSheet',name:'Spans',fields:{
        rules:[{parts:[[0,'.card']],specificity:10,index:0}],
        declarations:[{$plan:[['gridColumn',[[7,'span'],[2,2]]],
            ['gridRow',[[2,2],[7,'/'],[7,'span'],[2,3]]]]}]
    }};
    const {panel,get}=view({rect:[0,0,360,240],display:2,sheets:[{$asset:0}],children:[
        piece({classes:['card']})
    ]},{assets:[sheet]});
    const card=panel.children[0];
    assert.equal(get(card,'gridColumnStart').span,0);
    assert.equal(get(card,'gridColumnEnd').span,2);
    assert.equal(get(card,'gridRowStart').line,2);
    assert.equal(get(card,'gridRowEnd').span,3);
});
