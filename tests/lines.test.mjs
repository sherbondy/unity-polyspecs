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
    close(s.lines.call(second,'get_startColor',[]).a,.3);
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
