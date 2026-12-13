import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';
const {v2}=polyMath();
const path='../Validation/Fixtures/slices';
const reference=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));

// The procedurally generated texture encodes the texel column in red.
// Match a horizontal scanline from Unity's camera against the UV triangles.
test('Unity camera readback across thin and thick borders in three draw modes',()=>{
    const {state:s}=play(path);
    const n=s.find('Adjust');
    let tested=0;
    for(const row of reference){
        s.visual.sprite(n,s.visual.sprites.find(image=>image.name===row.sprite).index);
        s.slices.change(n,[row.mode?2:1,row.width,1,+!(row.mode===1),.5]);
        const {vertices,indices}=s.slices.geometry(n.parts[0].slice);
        assert.equal(indices.length,vertices.length/32*6);
        assert.ok(Math.abs(n.bounds.center[0]-row.start-row.width*.5)<1e-5);
        for(const [i,expected] of row.strip.entries()){
            const x=row.start+(i+.5)/100;
            let found=false;
            for(let j=0;j<vertices.length;j+=32){
                const lo=vertices[j],hi=vertices[j+16];
                if(x<lo||x>=hi)continue;
                const t=(x-lo)/(hi-lo);
                const texel=10*(vertices[j+6]*(1-t)+vertices[j+22]*t);
                // An exact texel boundary can round to either adjacent pixel.
                assert.ok(texel>=expected-.0001&&texel<=expected+1.0001,
                    row.sprite+' mode '+row.mode+' width '+row.width+' at '+i+' actual '+texel+' expected '+expected);
                found=true;tested++;break;
            }
            assert.ok(found,'gap at '+i);
        }
    }
    assert.equal(tested,reference.reduce((n,row)=>n+row.strip.length,0));
});

test('Emitted C# switches modes, sizes and sprite assets, including a zero-area interval',()=>{
    const {state:s,script,tick}=play(path),p=script('SliceProbe'),n=p.$node;
    const step=()=>{s.signal(s.find('Next').control,'onClick');tick();return n.parts[0].slice};
    assert.equal(step().x.count,1);
    assert.equal(step().x.count,3);
    assert.equal(step().x.count,2);
    assert.equal(s.slices.geometry(step()).indices.length,0);
    assert.equal(step().x.count,3);
    assert.equal(p.readback.x,2.37);assert.equal(p.border,1);
    assert.equal(step(),null);
    assert.equal(n.sprite.name,'Thin band');
});

test('Cloning, atlas windows, a live size update and a one-dimensional repeat budget',()=>{
    const {state:s}=play(path);
    const n=s.find('Repeat'),other=s.duplicate(n,[]);
    const renderer=s.component(other,'SpriteRenderer');
    s.call('SpriteRenderer','set_size',renderer,[v2(1e6,.8)]);
    assert.equal(n.slice[1],2.64);
    const d=other.parts[0].slice;
    const {vertices,indices}=s.slices.geometry({...d,uv:[.25,.5,.1,.2]});
    assert.ok(indices.length>6&&vertices.length/8<=65535);
    for(let i=6;i<vertices.length;i+=8){
        assert.ok(vertices[i]>=.1&&vertices[i]<=.35+1e-7);
        assert.ok(vertices[i+1]>=.2&&vertices[i+1]<=.7+1e-7);
    }
    s.slices.change(other,[2,2.25,1,1,.5]);
    assert.equal(s.call('SpriteRenderer','get_size',renderer,[]).x,2.25);
});
