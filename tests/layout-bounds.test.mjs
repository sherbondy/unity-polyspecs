import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function example(n=3,axis=0){
    const w=axis?140:370,h=axis?370:140;
    const group={axis,spacing:5,padding:axis?[4,6,8,12]:[8,12,4,6],childAlignment:4,
        childScaleWidth:true,childScaleHeight:true,childControlWidth:true,childControlHeight:true};
    const nodes=[{id:1,rect:[-w/2,-h/2,w,h],ui:{size:[w,h],layout:{group}}}];
    for(let i=0;i<n;i++){
        const element={minWidth:20,minHeight:10,preferredWidth:40,preferredHeight:40,
            maxWidth:[50,100,160][i],maxHeight:70+i*10,layoutPriority:1,
            flexibleWidth:i===1?2:1,flexibleHeight:1};
        if(axis)for(const p of ['min','max','preferred','flexible']){
            [element[p+'Width'],element[p+'Height']]=[element[p+'Height'],element[p+'Width']];
        }
        nodes.push({id:i+2,parent:1,rect:[-8,-9,16,18],ui:{size:[16,18],layout:{element}}});
    }
    const s=polyScene({v:1,nodes,layout:true,ui:true,canvasApi:true},[]);
    const rows=nodes.map(r=>s.map[r.id]),line=rows[0],parts=rows.slice(1),g=line.layout.group;
    const call=(x,k,...args)=>s.call(x.$type,k,x,args);
    const sizes=()=>parts.map(x=>[x.rect[axis+2],x.rect[3-axis]]);
    const get=(r,method,...args)=>s.call('UI.LayoutUtility',method,null,[r?.components.Transform,...args]);
    const rebuild=(length=370)=>{
        const root=line.components.Transform;
        s.call('RectTransform','set_sizeDelta',root,[{x:axis?140:length,y:axis?length:140}]);
        s.call('UI.LayoutRebuilder','ForceRebuildLayoutImmediate',null,[root]);
    };
    const position=r=>{
        const p=s.call('RectTransform','get_anchoredPosition',r.components.Transform,[]);
        return axis?-p.y:p.x;
    };
    return {s,line,g,parts,sizes,position,rebuild,get,call};
}
for(const axis of [0,1])test('axis '+axis+' caps weighted growth, then aligns only unused space even under scale and reversal',()=>{
    const {s,sizes,position,line,parts:[a,b,c],g,rebuild,get,call}=example(3,axis);
    rebuild();
    assert.deepEqual(sizes(),[[50,70],[100,80],[160,90]]);
    assert.equal(get(line,'GetMaxSize',axis),340);
    assert.equal(get(line,'GetMaxSize',1-axis),80);
    assert.equal(position(a),48);
    assert.equal(position(c),263);
    rebuild(290);
    assert.deepEqual(sizes(),[[50,70],[100,80],[110,90]]);
    assert.equal(position(a),33);
    assert.equal(position(c),223);
    s.call('Transform','set_localScale',a.components.Transform,[{x:axis?1:1.5,y:axis?1.5:1,z:1}]);
    call(g,'set_reverseArrangement',true);
    rebuild(315);
    assert.deepEqual(sizes(),[[50,70],[100,80],[110,90]]);
    assert.equal(position(c),63);
    assert.equal(position(a),265.5);
    call(b.layout.element,axis?'set_maxHeight':'set_maxWidth',76);
    call(c.layout.element,axis?'set_maxWidth':'set_maxHeight',24);
    rebuild(500);
    assert.deepEqual(sizes(),[[50,70],[76,80],[160,24]]);
    assert.equal(get(line,'GetMaxSize',axis),341);
    assert.equal(get(line,'GetPreferredSize',1-axis),34);
    assert.equal(position(c),167.5);
    rebuild(90);
    assert.deepEqual(sizes(),[[20,70],[20,80],[20,24]]);
});

test('maximums ignore unassigned and inactive contributors and choose the smallest peer at the winning priority',()=>{
    const {s,parts:[a],get,call}=example(1);
    const el=a.layout.element,other={$type:'UI.ILayoutElement',$node:a,$enabled:true,layoutPriority:1,
        minWidth:-1,preferredWidth:85,maxWidth:36,flexibleWidth:-1};
    a.scripts=[other];
    assert.equal(get(a,'GetMaxWidth'),36);
    assert.equal(get(a,'GetPreferredWidth'),36);
    other.layoutPriority=0;
    assert.equal(get(a,'GetMaxWidth'),50);
    other.layoutPriority=4;
    other.maxWidth=-1;
    assert.equal(get(a,'GetMaxWidth'),50);
    assert.equal(get(a,'GetPreferredWidth'),50);
    other.maxWidth=NaN;
    assert.equal(get(a,'GetMaxWidth'),50);
    other.maxWidth=0;
    assert.equal(get(a,'GetMaxWidth'),0);
    other.$enabled=false;
    call(el,'set_maxWidth',-1);
    assert.equal(get(a,'GetMaxWidth'),Infinity);
    assert.equal(get(a,'GetPreferredWidth'),40);
    assert.equal(get(null,'GetMaxWidth'),0);
    call(el,'set_maxWidth',35);
    call(el,'set_minWidth',70);
    assert.equal(get(a,'GetPreferredWidth'),70);
    call(el,'set_preferredWidth',80);
    assert.equal(get(a,'GetPreferredWidth'),35);
    assert.equal(get(a,'GetMaxWidth'),35);
    other.$enabled=true;
    other.layoutPriority=1;
    other.maxWidth=16;
    const owner={},out={$ref:true,owner,key:'winner'};
    const read={$nativeDelegate:x=>x.maxWidth},less={$nativeDelegate:(v,w)=>v<w};
    assert.equal(get(a,'GetLayoutProperty',read,less,90,out),16);
    assert.equal(owner.winner===other,true);
    assert.equal(get(a,'GetLayoutProperty',read,0,out),35);
    assert.equal(owner.winner===el,true);
    assert.equal(get(null,'GetLayoutProperty',read,less,90,out),0);
    assert.equal(owner.winner,null);
});

test('default, grid and unowned axes remain unbounded, even with no contributors',()=>{
    const {line,rebuild,get}=example(0);
    rebuild();
    assert.equal(get(line,'GetMaxWidth'),Infinity);
    assert.equal(get(line,'GetMaxHeight'),Infinity);
    const f=example(3);
    f.call(f.g,'set_childControlWidth',false);
    const widths=f.sizes().map(d=>d[0]);
    f.rebuild(160);
    assert.equal(f.get(f.line,'GetMaxWidth'),Infinity);
    assert.deepEqual(f.sizes().map(d=>d[0]),widths);
    const group={axis:2,padding:[0,0,0,0],cellSize:[12,14],spacing:[1,2],constraint:0,constraintCount:2};
    const s=polyScene({v:1,nodes:[{id:1,rect:[0,0,10,10],ui:{size:[10,10],layout:{group}}}],layout:true,ui:true},[]);
    s.layout.rebuild(s.map[1]);
    for(const k of ['Width','Height'])
        assert.equal(s.call('UI.LayoutGroup','get_max'+k,s.map[1].layout.group,[]),Infinity);
});
