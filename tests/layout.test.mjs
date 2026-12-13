import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';
const path='../Validation/Fixtures/layout';
const reference=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
const {v2,ar}=polyMath();
const xy=p=>[p.x,p.y];
function near(actual,expected,label,tolerance=.0005){
    assert.equal(actual.length,expected.length,label);
    for(let i=0;i<expected.length;i++)assert.ok(Math.abs(expected[i]-actual[i])<tolerance,
        label+' ['+i+'] '+actual[i]+' vs Unity '+expected[i]);
}

test('Six layouts match Unity after prefab insertion, filtering, sibling changes, a reflow and scaling',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const app=play(path),s=app.state,p=app.script('LayoutProbe');
        for(const r of reference){
            if(r.phase)s.signal(s.find('Advance').control,'onClick');
            app.tick(2,1/rate);
            assert.deepEqual([p.phase,p.total,p.shown,p.parents],[r.phase,r.total,r.shown,r.parents]);
            near([p.preferred],[r.preferred],'preferred');
            for(const [i,corner] of r.corners.entries())near(ar(p.corners[i]),corner,'world corner',1e-6);
            const tree=[];
            const visit=n=>{tree.push(n);for(const child of s.childNodes(n))visit(child)};
            visit(p.$node);
            assert.equal(tree.length,r.rects.length);
            r.rects.forEach((expected,i)=>{
                const n=tree[i],label=rate+' Hz step '+r.phase+' '+expected.name;
                assert.equal(n.name,expected.name,label);
                const get=key=>s.call('RectTransform','get_'+key,s.component(n,'Transform'),[]);
                near(ar(n.p),expected.position,label+' local');
                near(n.rect.slice(2),expected.size,label+' rect');
                near(xy(get('sizeDelta')),expected.delta,label+' delta');
                near(xy(get('pivot')),expected.pivot,label+' pivot');
                near(xy(get('anchorMin')),expected.min,label+' anchorMin');
                near(xy(get('anchorMax')),expected.max,label+' anchorMax');
                near(xy(get('anchoredPosition')),expected.anchor,label+' anchored');
            });
        }
    }
});

test('Driven prefab bounds survive an inactive asset and feed the size of an instantiated graphic',()=>{
    const app=play(path),s=app.state;
    const asset=s.nodes.find(n=>n.prefab&&n.name==='B');
    assert.ok(!s.active(asset));near(asset.rect.slice(2),[37,30],'prefab');
    s.signal(s.find('Advance').control,'onClick');app.tick();
    const instance=s.nodes.find(n=>n.name==='B'&&!n.prefab);
    assert.ok(s.active(instance));
    near(instance.rect.slice(2),[40,49],'instance');
    near(instance.ui.draw.slice(0,2),[40/37,49/30],'native scaling');
    near(asset.rect.slice(2),[37,30],'asset unchanged');
    s.dispose(instance);
    app.tick();
    const first=s.nodes.find(n=>n.name==='A'&&!n.prefab);
    assert.ok(first.rect[2]>41);
});

test('Stretch anchors retain inset offsets through resizes and parent changes',()=>{
    const s=polyScene({v:1,ui:true,layout:true,nodes:[
        {id:1,name:'A',rect:[-50,-50,100,100],ui:{size:[100,100]}},
        {id:2,name:'B',rect:[-100,-80,200,160],ui:{size:[200,160]}},
        {id:3,name:'Label',parent:1,rect:[-45,-45,90,90],ui:{size:[-10,-10],anchorMin:[0,0],anchorMax:[1,1]}},
        {id:4,name:'Plain'}
    ]},[]);
    const label=s.map[3],rect=s.component(label,'RectTransform');
    const fn=(name,...args)=>s.call('RectTransform',name,rect,args);
    assert.equal(s.component(s.map[4],'RectTransform'),null);
    fn('set_offsetMin',v2(7,11));fn('set_offsetMax',v2(-10,-20));
    s.detach(label,s.map[2],false);
    near(label.rect.slice(2),[183,129],'resized');
    near(xy(fn('get_offsetMin')),[7,11],'bottom-left');
    near(xy(fn('get_offsetMax')),[-10,-20],'top-right');
    const corners=[null,null,null,null];
    fn('GetLocalCorners',corners);
    near(ar(corners[0]),[-91.5,-64.5,0],'local');
    near(ar(corners[2]),[91.5,64.5,0],'local');
});
