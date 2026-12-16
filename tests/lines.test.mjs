import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const {v,add,rotate,mul}=polyMath(),back=v(0,0,-1);
const fixture=()=>{const app=play('../Validation/Fixtures/lines');app.tick(2);return app};
const {strokes,...state}=JSON.parse(readFileSync('Validation/Fixtures/lines/reference.json'));
const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<=eps,a+' differs from '+b);

test('C# width, gradient, alignment, simplification and texture controls match Unity',()=>{
    const probe=fixture().script('LineProbe');
    for(const [key,value] of Object.entries(state))close(probe[key],+value);
});

test('LineRenderer matches seven Unity BakeMesh strips including every index and all five UV modes',()=>{
    const s=fixture().state;
    for(const {name,ix,rows} of strokes){
        const n=s.find(name),g=s.lines.geometry(n,back);
        assert.equal(g.vertices.length,rows.length*12,name);
        // Unity uses clockwise faces and Lens reflects the Z axis.
        assert.deepEqual(Array.from(g.indices),ix.map((_,j)=>ix[j+(j%3===1?1:j%3===2?-1:0)]),name);
        const pose=s.world(n);
        for(let i=0;i<rows.length;i++){
            const [x,y,z,nx,ny,nz,u,w,r,gc,b,a]=g.vertices.slice(i*12,i*12+12);
            const p=n.line.world?add(pose.p,rotate(pose.q,mul(pose.s,v(x,y,-z)))):v(x,y,-z);
            const expected=rows[i];
            // Unity slightly twists the arc under a variable-width loop.
            for(const [j,t] of [p.x,p.y,p.z].entries())close(t,expected[j],n.line.loop ? .00075 : .00001);
            close(nx,0);close(ny,0);close(nz,1);
            close(u,expected[3]);close(w,expected[4]);
            // 8-bit vertex colors, with a LUT in Unity's linear conversion.
            for(const [j,t] of [r,gc,b,a].entries())close(t,expected[j+5],1.001/255);
        }
    }
});

test('Line profiles survive live frame replacement, duplication and detached key edits',()=>{
    const s=fixture().state,n=s.find('Path 5'),second=s.find('Path 0');
    const original=s.lines.geometry(n,back);
    s.lines.load(second,JSON.parse(JSON.stringify(s.lines.serialize(n))));
    assert.deepEqual(s.lines.geometry(second,back),original);
    const ramp=s.lines.call(second,'get_colorGradient',[]),curve=s.lines.call(second,'get_widthCurve',[]);
    ramp.alphaKeys[0].alpha=.3;curve.keys[0].value=0;
    assert.deepEqual(s.lines.geometry(second,back),original);
    s.lines.call(second,'set_colorGradient',[ramp]);s.lines.call(second,'set_widthCurve',[curve]);
    ramp.alphaKeys[0].alpha=.4;curve.keys[0].value=1;
    close(s.lines.call(second,'get_startWidth',[]),0);
    close(s.lines.call(second,'get_startColor',[]).a,77/255);
    close(s.lines.call(second,'get_colorGradient',[]).alphaKeys[0].alpha,.3);
    assert.deepEqual(s.lines.geometry(n,back),original);
    s.lines.call(second,'set_maskInteraction',[2]);
    assert.equal(s.lines.call(second,'get_maskInteraction',[]),2);
});

test('Ribbon handling stays within the UInt16 budget and survives folds, duplicate points and topology changes',()=>{
    const s=fixture().state,n=s.find('Path 3'),l=n.line;
    l.points=[v(),v(),v()];assert.equal(s.lines.geometry(n,back),null);
    l.points=[v(-1),v(),v(),v(0,1)];
    const first=s.lines.geometry(n,back);
    l.points[3]=v(0,-1);
    const flipped=s.lines.geometry(n,back);
    assert.equal(first.indices.length,flipped.indices.length);
    assert.notDeepEqual(first.indices,flipped.indices);
    l.points[3]=v(-1);
    assert.ok(s.lines.geometry(n,back).vertices.every(Number.isFinite));
    l.points=Array.from({length:1024},(_,i)=>v(i*.01,i%2));
    l.corners=999999;l.caps=1000;
    const mesh=s.lines.geometry(n,back),count=mesh.vertices.length/12;
    assert.ok(count<=65535&&count>60000);
    assert.ok(mesh.indices.every(k=>k>=0&&k<count));
    assert.throws(()=>s.lines.call(n,'set_positionCount',[16385]));
});

test('Two-point ribbons match a general strip with a repeated knot over 320 view, texture and space combinations',()=>{
    const s=fixture().state,n=s.find('Path 5'),l=n.line;
    const {euler,unit}=polyMath();
    n.p=v(.16,-.4,.5);n.q=euler(-28,47,9);n.s=v(.6,1.2,.9);
    l.caps=0;l.corners=5;l.samples=0;l.loop=false;l.texScale=[2.2,1.3];
    const uv=[.25,.6,.1,.4];
    let trials=0;
    for(const world of [false,true])for(const localZ of [false,true])for(let mode=0;mode<5;mode++){
        l.localZ=localZ;l.mapping=mode;l.world=world;
        for(let i=0;i<16;i++){
            const view=i===0?back:unit(v(Math.sin(i),.4,Math.cos(i)));
            const a=v(.17,.03,.5),b=i===0?v(.17,.03,-.2):v(.6-i*.04,i*.016,-i*.11);
            l.points=[a,b];
            const quick=s.lines.geometry(n,view,uv);
            l.points=[a,a,b]; // the general path drops the zero-length edge
            const reference=s.lines.geometry(n,view,uv);
            assert.deepEqual(Array.from(quick.indices),Array.from(reference.indices));
            assert.equal(quick.vertices.length,48);
            for(let j=0;j<48;j++)close(quick.vertices[j],reference.vertices[j],1e-10);
            trials++;
        }
    }
    assert.equal(trials,320);
    l.points=[v(),v()];assert.equal(s.lines.geometry(n,back),null);
    l.points=[v(),v(Infinity)];assert.throws(()=>s.lines.geometry(n,back),/Invalid line point/);
});

test('Cached straight segments react to endpoint, profile and material-space changes without redundant point uploads',()=>{
    const s=fixture().state,n=s.find('Path 0');
    const config={points:[[0,0,0],[1,0,0]],colors:[[1,1,1,1],[1,1,1,1]],widths:[.2,.2],width:1,
        localZ:true,world:false,activeColor:false};
    s.lines.load(n,config);
    const draw=()=>s.lines.geometry(n,back).vertices;
    const put=(name,...args)=>s.lines.call(n,name,args);
    const revision=n.line.revision;
    close(Math.abs(draw()[1]),.1);
    put('SetPositions',[v(),v(1)]);
    assert.equal(n.line.revision,revision);
    put('SetPosition',1,v(2));
    assert(n.line.revision>revision);close(draw()[24],2);
    put('set_startWidth',.6);close(Math.abs(draw()[1]),.3);
    put('set_endWidth',.8);close(Math.abs(draw()[25]),.4);
    put('set_startColor',polyMath().color(1,.5,0,.25));
    close(draw()[9],128/255);close(draw()[11],64/255);
    const gradient=put('get_colorGradient'),curve=put('get_widthCurve');
    gradient.colorKeys[0].color.r=0;curve.keys[0].value=.08;
    close(draw()[8],1);close(Math.abs(draw()[1]),.3);
    put('set_colorGradient',gradient);put('set_widthCurve',curve);
    close(draw()[8],0);close(Math.abs(draw()[1]),.04);
    s.doc.linearLines=true;put('set_applyActiveColorSpace',1);
    assert(draw()[9]<.3);
    const other=s.find('Path 1');
    s.lines.load(other,JSON.parse(JSON.stringify(s.lines.serialize(n))));
    assert.deepEqual(s.lines.geometry(other,back),s.lines.geometry(n,back));
    assert(!JSON.stringify(s.lines.serialize(n)).includes('endpoints'));
});

test('line endpoints read RGBA8 without quantizing a Gradient copied into the renderer',()=>{
    const s=fixture().state,n=s.find('Path 0');
    const call=(name,...args)=>s.lines.call(n,name,args);
    const gradient=call('get_colorGradient');
    gradient.colorKeys[0].color=polyMath().color(.5,.2,.67434,1);
    gradient.alphaKeys[0].alpha=.5399;
    call('set_colorGradient',gradient);
    const read=call('get_startColor');
    for(const [channel,n] of Object.entries({r:128,g:51,b:172,a:138}))close(read[channel],n/255);
    close(call('get_colorGradient').colorKeys[0].color.b,.67434);
    close(call('get_colorGradient').alphaKeys[0].alpha,.5399);
    call('set_startColor',polyMath().color(2,-.2,.3,.5));
    const captured=call('get_colorGradient'),key=captured.colorKeys[0].color;
    close(key.r,1);close(key.g,0);close(key.b,77/255);close(captured.alphaKeys[0].alpha,128/255);
    call('set_endColor',polyMath().color(2.5/255,1.5/255,.01,.1));
    const end=call('get_endColor');
    close(end.r,3/255);close(end.g,2/255);close(end.b,3/255);close(end.a,26/255);
});
