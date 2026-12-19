// Unity supplies full meshes. Compare every channel in the exported player
// and replay the same C# in the Simulator with per-channel measurements.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireComparison} from './simulator-receipt.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {fromProject} from './runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=name=>readFileSync(resolve(root,name));
const digest=body=>createHash('sha256').update(body).digest('hex');
const reference='Validation/ribbon-flight.json',trace='Validation/Interop/RibbonFlightTrace.js';
const paths=[reference,trace,'Validation/Runtime/RibbonFlight.cs','Validation/Editor/RibbonFlightTrial.cs'];
const sources=()=>Object.fromEntries(paths.map(p=>[p,digest(file(p))]));
const ticks=[2,8,15,17,22,26,31,35,42,47,60,67];
const families=['jet','ribbon','heads'];
const fields=['tick','jetCount','ribbonCount','stored','trailBuffer','roundTrip','streamCount','restoredMaterial'];
const channels={v:'xyz',n:'xyz',t:'xyzw',c:'rgba',uv:'xy'};

function unity(){
    const doc=JSON.parse(file(reference));
    assert.equal(doc.unity,editorOf());
    assert.equal(doc.linear,true);
    assert.equal(doc.frames.length,2*ticks.length);
    for(const [index,d] of doc.frames.entries()){
        const phase=ticks[index%ticks.length];
        assert.equal(d.tick,phase+(index>=ticks.length?80:0));
        assert.equal(d.roundTrip,phase>=17||index>=ticks.length);
        assert.equal(d.restoredMaterial,phase>=35||index>=ticks.length);
        assert.equal(d.jetCount,phase===67?0:phase>=60?1:2);
        assert.equal(d.ribbonCount,phase===67?0:8);
        assert.equal(d.attributes.length,6);
        for(const [j,attr] of d.attributes.entries()){
            assert.equal(attr.length,j<4?d.ribbonCount*4:d.ribbon.v.length);
            assert(attr.every(r=>r.length===4&&r.every(Number.isFinite)));
        }
        for(const name of families){
            const m=d[name];
            assert.equal(m.v.length>0,phase!==67);
            assert.equal(m.i.length%3,0);
            assert(m.i.every(x=>Number.isInteger(x)&&x>=0&&x<m.v.length));
            for(const [key,layout] of Object.entries(channels)){
                const rows=m[key];
                assert.equal(rows.length,key==='t'&&name!=='ribbon'?0:m.v.length);
                assert(rows.every(r=>r.length===layout.length&&r.every(Number.isFinite)));
            }
        }
    }
    return doc.frames;
}


// Replay the exported C# at two display rates. Unity and Lens coordinates
// may differ by float error. Indices, byte colors and channel lengths must match exactly.
export function replayFlight(project,frames=unity()){
    const totals=[];
    for(const hz of [30,60]){
        const p=fromProject(project);
        let seen=0,samples=0,scalars=0,peak=0;
        for(let i=1;i<=160;i++){
            p.tick(1,1/hz);
            const d=p.script('RibbonFlight');
            assert.equal(d.tick,i);
            if(seen===d.captures)continue;
            const w=frames[seen++];
            assert.equal(d.captures,seen);
            for(const key of fields)assert.equal(typeof w[key]==='boolean'?!!d[key]:d[key],w[key],key);
            assert(d.layout);
            const data=[d.tiles,d.phases,d.vector,d.tint,d.centers,d.widths];
            for(const [j,rows] of w.attributes.entries()){
                const got=data[j];
                assert.equal(got.length,rows.length);
                for(const [id,row] of rows.entries())for(let k=0;k<4;k++){
                    const diff=Math.abs(got[id]['xyzw'[k]]-row[k]);
                    assert(diff<.00002,hz+' Hz, tick '+i+', stream '+j+'['+id+']');
                    peak=Math.max(peak,diff);
                    scalars++;
                }
            }
            for(const name of families){
                const expected=w[name],m=d[name==='jet'?'strip':name];
                assert.equal(m.vertexCount,expected.v.length);
                assert.deepEqual(Array.from(m.parts[0].indices),expected.i);
                const groups={v:m.vertices,n:m.normals,t:m.tangents,c:m.colors,uv:m.uv};
                for(const [key,layout] of Object.entries(channels)){
                    const rows=groups[key];
                    assert.equal(rows.length,expected[key].length);
                    for(let j=0;j<rows.length;j++){
                        for(let k=0;k<layout.length;k++){
                            const current=rows[j][layout[k]],target=expected[key][j][k];
                            if(key==='c')assert.equal(Math.round(255*current),target);
                            else{
                                const difference=Math.abs(current-target);
                                assert(difference<.00002,hz+' Hz, tick '+i+', '+name+'.'+key+'['+j+']');
                                peak=Math.max(peak,difference);
                            }
                            scalars++;
                        }
                    }
                }
                samples++;
            }
        }
        assert.equal(p.state.exceptionCount,0);
        assert.equal(seen,frames.length);
        totals.push({hz,samples,scalars,peak});
    }
    return totals;
}

function measures(m){
    let topology=0,index=0;
    for(const id of m.i)topology=(Math.imul(topology,31)+id)|0;
    const result=[m.v.length,m.i.length,topology];
    for(const key of Object.keys(channels)){
        let sum=0,square=0;
        for(const row of m[key])for(const value of row){
            const x=key==='c'?value/255:value;
            sum+=x*(++index%29+1);square+=x*x;
        }
        result.push(m[key].length,Math.round(sum*10000),Math.round(square*10000));
    }
    return result;
}

export function compareFlight(observed,frames=unity()){
    assert.equal(observed.length,frames.length);
    for(const [i,w] of frames.entries()){
        const row=observed[i];
        assert.equal(row.length,14);
        assert.deepEqual(row.slice(0,8),fields.map(k=>w[k]));
        for(const [j,name] of families.entries()){
            const expected=measures(w[name]),actual=row[8+j];
            assert.equal(actual.length,expected.length);
            for(const [k,v] of expected.entries()){
                // Sums are rounded to 1/10000. Integer measurements, colors
                // and topology have no tolerance.
                const allowance=k<3||k%3===0||k===13||k===14?0:2;
                assert(Number.isSafeInteger(actual[k])&&Math.abs(actual[k]-v)<=allowance,
                    'Tick '+w.tick+' '+name+' channel '+k+' expected '+v+', got '+actual[k]);
            }
        }
        assert.equal(row[13].length,18);
        for(const [j,channel] of w.attributes.entries()){
            let sum=0,square=0,index=0;
            for(const values of channel)for(const x of values){
                sum+=x*(++index%13+1);
                square+=x*x;
            }
            const got=row[13].slice(3*j,3*j+3);
            assert.equal(got[0],channel.length);
            assert(got.every(Number.isSafeInteger));
            assert(Math.abs(got[1]-Math.round(sum*1000))<=1);
            assert(Math.abs(got[2]-Math.round(square*1000))<=1);
        }
        assert.equal(row[11],w.jet.i.length);
        assert.equal(row[12],w.ribbon.i.length);
    }
}

export function verifyFlight(proof=JSON.parse(file('Validation/simulator/ribbon-flight.json'))){
    requireComparison(proof,'ribbon-flight','ribbonflight');
    assert.equal(proof.unity,editorOf());
    const c=proof.comparison;
    assert.equal(c.hardware,false);
    assert.deepEqual(c.sources,sources());
    const frames=unity();
    compareFlight(c.observed,frames);
    assert.deepEqual(c.export.map(x=>x.hz),[30,60]);
    const scalars=frames.reduce((n,f)=>n+f.attributes.reduce((s,c)=>s+4*c.length,0)+families.reduce((q,k)=>q+
        Object.keys(channels).reduce((s,key)=>s+f[k][key].length*channels[key].length,0),0),0);
    for(const pass of c.export){
        assert.equal(pass.samples,frames.length*families.length);
        assert.equal(pass.scalars,scalars);
        assert(pass.peak>=0&&pass.peak<.00002);
    }
    assert.equal(c.clock,'ns');
    assert.equal(c.entries.length,159);
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    const log={clock:c.clock,source:'Simulator',entries:c.entries};
    assert.deepEqual(c.full,frameSummary(log));
    assert.deepEqual(c.play,frameSummary(log,{skip:24}));
    return proof;
}

export function captureFlight(prints,proof,project){
    const code=readFileSync(join(project,'Assets/Bridge.js'),'utf8');
    assert(code.includes(file(trace).toString()));
    assert.equal(digest(code),proof.scriptSha256);
    assert.deepEqual(readFileSync(resolve(project,'../reference.json')),file(reference));
    const end='[PolySpecs] Flight finished',tag='[PolySpecs] Flight mesh ';
    const limit=prints.findIndex(s=>s.includes(end));
    assert(limit>0&&prints.filter(s=>s.includes(end)).length===1);
    const before=prints.slice(0,limit);
    const observed=before.filter(s=>s.includes(tag)).map(s=>JSON.parse(s.slice(s.indexOf(tag)+tag.length)));
    const {clock,entries}=readFrameLog(before,{simulator:true});
    const log={clock,entries,source:'Simulator'};
    proof.comparison={hardware:false,sources:sources(),observed,export:replayFlight(project),
        clock,entries,full:frameSummary(log),play:frameSummary(log,{skip:24})};
    verifyFlight(proof);
}
