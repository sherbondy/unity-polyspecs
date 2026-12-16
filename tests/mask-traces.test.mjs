import test from 'node:test';
import {readFileSync} from 'node:fs';
import {verifyMask} from '../tools/mask-evidence.mjs';
import assert from 'node:assert/strict';
import {polyClipMesh,play,polyMath} from '../tools/runtime.mjs';

const quad={vertices:[[0,0],[10,0],[10,10],[0,10]].flatMap(([x,y])=>
    [x,y,0,0,0,-1,x/10,y/10]),indices:[0,1,2,2,3,0]};

test('soft clipping cuts a fully opaque interior out of a simple quad without changing UVs or the source',()=>{
    const source=structuredClone(quad);
    const planes=[1,0,-2,-1,0,8];
    planes.feather=[2,2];
    const clipped=polyClipMesh(source,planes);
    assert.equal(clipped.stride,12);
    const {vertices,indices}=clipped;
    const edges=new Map();
    for(let i=0;i<vertices.length;i+=12){
        const x=vertices[i],y=vertices[i+1];
        assert(x>=2&&x<=8);
        assert(Math.abs(x*.1-vertices[i+6])<1e-6);
        assert(Math.abs(y*.1-vertices[i+7])<1e-6);
        edges.set(x,vertices[i+11]);
    }
    assert.deepEqual([...edges].sort(),[[2,0],[4,1],[6,1],[8,0]]);
    let area=0;
    for(let i=0;i<indices.length;i+=3){
        const [a,b,c]=indices.slice(i,i+3).map(x=>x*12);
        const twice=(vertices[b]-vertices[a])*(vertices[c+1]-vertices[a+1])-
            (vertices[c]-vertices[a])*(vertices[b+1]-vertices[a+1]);
        assert(twice>=-1e-8);
        area+=twice/2;
    }
    assert(Math.abs(area-60)<1e-6);
    assert.deepEqual(source,quad);
});

test('soft planes preserve extended UVs and authored alpha, including a second orthogonal fade',()=>{
    const rich={stride:14,vertices:[],indices:quad.indices};
    for(let i=0;i<quad.vertices.length;i+=8)
        rich.vertices.push(...quad.vertices.slice(i,i+8),.2,.3,.4,.5,.8,.7);
    const planes=[1,0,-2,0,1,-2];
    planes.feather=[2,2];
    const result=polyClipMesh(rich,planes);
    assert.equal(result.stride,14);
    const alpha=new Set();
    for(let i=0;i<result.vertices.length;i+=14){
        const p=[...result.vertices.slice(i,i+14)];
        assert.deepEqual(p.slice(8,11),[.2,.3,.4]);
        assert.deepEqual(p.slice(-2),[.8,.7]);
        assert(p[11]>=0&&p[11]<=.5);
        alpha.add(p[11]);
    }
    assert(alpha.has(.5)&&alpha.has(0));
    assert.equal(polyClipMesh(rich,[1,0,-11]),null);
});

const demo='../Validation/Fixtures/canvas-masks';
test('an explicit clip rectangle on an otherwise unmasked graphic clips mesh UVs independently of its parent',()=>{
    const {state:s}=play(demo);
    const n=s.find('Cyan'),renderer=n.components.CanvasRenderer;
    const top=s.nodes.find(x=>x.ui?.canvas);
    s.detach(n,top,false);
    n.p=polyMath().v(0,0,0);
    s.ui.refresh();
    assert(!n.ui.planes);
    const apply=(name,...args)=>s.call('CanvasRenderer',name,renderer,args);
    apply('EnableRectClipping',{x:-1,y:-1,width:2,height:2});
    apply('set_clippingSoftness',polyMath().v2(.5,.5));
    assert.equal(apply('get_hasRectClipping'),1);
    s.ui.refresh();
    assert.equal(n.ui.planes?.length,12);
    assert.equal(n.ui.planes.feather.length,4);
    apply('DisableRectClipping');
    s.ui.refresh();
    assert.equal(apply('get_hasRectClipping'),0);
    assert.equal(n.ui.planes,null);
});

test('static Rect equality reads two values, never a null receiver',()=>{
    const {state:s}=play(demo);
    const a={x:-1,y:2,width:3,height:-4};
    assert.equal(s.call('Rect','op_Equality',null,[a,{...a}]),1);
    assert.equal(s.call('Rect','op_Inequality',null,[a,{...a,x:0}]),1);
    assert.equal(s.call('Rect','Equals',a,[null]),0);
});

test('runtime masks, raycasts, canvas modes and six stream overloads agree with Unity',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/masks.json'));
    assert(verifyMask(proof)<.0001);
    for(const change of [
        p=>p.comparison.checks--,p=>p.comparison.count--,p=>p.signatureVerified=false,
        p=>p.comparison.sources={},p=>p.comparison.reference=p.comparison.reference.slice(4),
        p=>p.comparison.simulator=p.comparison.simulator.slice(4),
        p=>{const data=Buffer.from(p.comparison.simulator,'base64');data.writeFloatLE(1,4*150);p.comparison.simulator=data.toString('base64')}
    ]){
        const edited=structuredClone(proof);
        change(edited);
        assert.throws(()=>verifyMask(edited));
    }
});
