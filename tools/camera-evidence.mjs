// Verification for authored URP trials. Retain both samples so a later
// reader can recalculate every channel error without Unity or the Simulator.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const names={lensoptics:'LensOptics',viewstudio:'View',renderrequests:'RenderRequest',renderstamp:'RenderStamp',renderlist:'RenderList',vertexroom:'VertexStream',
    colorgamma:'ColorRoom',colorlinear:'ColorRoom',colorhdr:'ColorRoom'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const load=path=>readFileSync('Validation/'+path,'utf8');
const sources=name=>{
    const paths=['Runtime/'+name+'Trial.cs','Editor/'+name+'Trials.cs','Interop/'+name+'Trace.js'];
    if(name==='VertexStream')paths.push('Runtime/PaintCards.compute');
    if(name==='RenderStamp'||name==='RenderList')paths.push('Runtime/'+name+'Feature.cs');
    return Object.fromEntries(paths.map(k=>[k,hash(load(k))]));
};
function score(expected,actual,size,limit){
    for(const a of [expected,actual]){
        assert(Array.isArray(a)&&a.length===size&&a.every(v=>Number.isInteger(v)&&v>=0&&v<=255));
    }
    const errors=expected.map((v,i)=>Math.abs(v-actual[i]));
    const peak=Math.max(...errors),sum=errors.reduce((n,x)=>n+x,0);
    assert(peak<=limit,'Largest RGB error '+peak+' exceeds '+limit);
    assert(sum<=size,'Mean channel error > 1');
    return {channels:size,peak,sum};
}
const differs=rows=>new Set(rows.map(row=>row.join(','))).size;
function chart(label,ref,rows){
    assert.equal(ref.colorSpace,label==='colorgamma'?'Gamma':'Linear');
    assert.equal(ref.grading,label==='colorhdr'?'HighDynamicRange':'LowDynamicRange');
    assert.equal(ref.size,32);
    const expected=[];
    for(let i=0;i<24;i++)for(const offset of [3,8,12])expected.push([i%6*16+offset,Math.floor(i/6)*16+offset]);
    assert.deepEqual(ref.points,expected);
    assert.equal(ref.exposure.length,17);
    for(let i=0;i<17;i++)assert(Math.abs(ref.exposure[i]-(i<2?0:i===2?-.4125:-.55))<1e-5);
    for(const table of [ref.rgb,rows]){
        assert.equal(table.length,17);
        assert.equal(differs(table),16,'Every enabled stage must affect the chart');
        assert.deepEqual(table[0],table.at(-1),'Bypass did not restore the unmodified image');
        assert.equal(differs(Array.from({length:24},(_,i)=>table[0].slice(i*9,i*9+3))),24);
    }
    return rows.map((row,i)=>score(ref.rgb[i],row,216,6));
}
function optics(ref,rows){
    const expected=[];
    for(let y=4;y<64;y+=8)for(let x=4;x<96;x+=8)expected.push([x,y]);
    assert.deepEqual(ref.points,expected);
    assert.equal(ref.colorSpace,'Gamma');
    assert.equal(ref.grading,'LowDynamicRange');
    for(const table of [ref.rgb,rows]){
        assert.equal(table.length,10);
        assert.equal(differs(table),9,'LensOptics controls did not change the image');
        assert.deepEqual(table[0],table.at(-1));
        assert.equal(differs(expected.map((_,i)=>table[0].slice(i*3,i*3+3))),96);
    }
    return rows.map((row,i)=>score(ref.rgb[i],row,288,4));
}
function requests(ref,rows){
    const blue=[0,0,255],red=[255,0,0],green=[0,255,0],white=[255,255,255];
    assert.deepEqual(ref,{
        single:[blue,red,blue,blue,blue,blue].flat(),
        stack:[blue,red,blue,blue,green,blue].flat(),
        mirror:[blue,blue,white,white,blue,blue].flat()
    });
    assert.equal(rows.length,3);
    return ['single','stack','mirror'].map((k,i)=>score(ref[k],rows[i],18,2));
}
function stamps(ref,rows,handles){
    assert.equal(ref.shadowInputs,2);
    // Unsupported shader inputs are a separate measured difference. The
    // color passes do not sample shadows and must match across both frames.
    assert.deepEqual(handles,{unity:ref.shadowInputs,lens:0});
    const blue=[0,0,255],red=[255,0,0],green=[0,255,0],yellow=[255,235,4],pink=[255,0,255],black=[0,0,0];
    assert.deepEqual(ref.primary,[blue,red,blue,green,blue,yellow,blue,yellow,blue].flat());
    assert.deepEqual(ref.extra,[pink,pink,pink,pink,pink,pink,pink,green,pink].flat());
    assert.deepEqual(ref.side,[black,[0,255,255],black,black,black,red,black,black,black].flat());
    assert.equal(rows.length,8);
    assert.deepEqual(rows.slice(0,4),rows.slice(4));
    return rows.map((row,i)=>score(ref[['primary','extra','extra','side'][i%4]],row,27,2));
}
function lists(ref,rows){
    const blue=[0,0,255],green=[0,255,0],yellow=[255,255,0],pink=[255,0,255];
    assert.deepEqual(ref,{samples:[
        [blue,blue,green,green,blue,blue,pink,pink,blue].flat(),
        [blue,green,blue,blue,green,green,yellow,yellow,blue].flat()
    ],checks:10});
    assert.equal(rows.length,3);
    assert.deepEqual(rows[0],rows[2]);
    return rows.map((row,i)=>score(ref.samples[i%2],row,27,2));
}
function streams(ref,rows){
    const b=[0,0,255],g=[0,255,0],r=[255,0,0],c=[0,255,255],y=[255,255,0],m=[255,0,255],w=[255,255,255];
    const patch=(a,d,e)=>[b,a,a,b,d,b,e,e,b].flat();
    assert.deepEqual(ref,{samples:[patch(g,r,c),patch(y,r,y),patch(m,g,m),patch(r,r,w)],marks:[18,20,22,31]});
    assert.equal(rows.length,4);
    return rows.map((row,i)=>score(ref.samples[i],row,27,2));
}
function evaluate(label,c){
    switch(label){
        case 'lensoptics':return optics(c.reference,c.rows);
        case 'viewstudio':
            assert.deepEqual(c.reference,{checks:66,summary:'View PASS'});
            assert.deepEqual(c.rows,[]);
            return [];
        case 'vertexroom':return streams(c.reference,c.rows);
        case 'renderlist':return lists(c.reference,c.rows);
        case 'renderrequests':return requests(c.reference,c.rows);
        case 'renderstamp':return stamps(c.reference,c.rows,c.shadowInputs);
        default:return chart(label,c.reference,c.rows);
    }
}
export function verifyCamera(proof,label=proof.label){
    assert(Object.hasOwn(names,label));
    requireComparison(proof,label,label);
    const c=proof.comparison;
    assert.deepEqual(c.sources,sources(names[label]));
    const scores=evaluate(label,c);
    assert.deepEqual(c.scores,scores);
    const peak=Math.max(0,...scores.map(s=>s.peak));
    const marker=label==='viewstudio'?'Camera volume | 66 C# checks PASS':
        label==='renderrequests'?'Render requests | 28 checks | peak '+peak+' PASS':
        label==='vertexroom'?'Vertex streams | 113 frames | 31 value checks | peak '+peak+' PASS':
        label==='renderlist'?'Render lists | 113 frames | 10 value checks | peak '+peak+' PASS':
        label==='renderstamp'?'Render stamps | 71 frames | peak '+peak+' PASS':
        'Room | '+scores.length+' stages | peak '+peak+' PASS';
    assert.equal(proof.checkpoints.filter(v=>v===marker).length,1,'Missing final camera comparison');
    if(label==='vertexroom')assert(proof.diagnostics.includes('PS347')&&proof.nativeBytes>0);
    if(label==='renderlist')assert(proof.diagnostics.includes('PS449'));
    if(label==='renderstamp')assert(proof.diagnostics.includes('PS446'));
    return {peak,channels:scores.reduce((n,s)=>n+s.channels,0)};
}
function exactly(lines,re){
    const matches=lines.map(x=>x.match(re)).filter(Boolean);
    assert.equal(matches.length,1,'Missing or duplicated '+re);
    return matches[0];
}
export function captureCamera(lines,proof,folder){
    const {label}=proof,name=names[label];
    const source=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    const reference=readFileSync(join(folder,'../reference.json'),'utf8');
    const observer=load('Interop/'+name+'Trace.js').trim();
    const chartRun=name==='ColorRoom'||name==='LensOptics';
    const prefix={LensOptics:'roomReference',RenderRequest:'requestPixels',ColorRoom:'roomReference',RenderStamp:'stampPixels',RenderList:'listPixels',VertexStream:'cardPixels'}[name];
    assert(source.replaceAll('\r\n','\n').includes((prefix?'const '+prefix+'='+reference+';\n':'')+observer),
        'Export did not include the reference and the unmodified camera observer');
    const c=proof.comparison={sources:sources(name),reference:JSON.parse(reference),rows:[]};
    let keys=[];
    if(name==='VertexStream')keys=['Window 24 0','Window 54 1','Window 84 2','Window 114 3'];
    if(name==='RenderList')keys=['Window 30 0','Window 72 1','Window 114 0'];
    if(name==='RenderRequest')keys=['Request single','Request stack','Request mirror'];
    if(name==='RenderStamp'){
        keys=[30,72].flatMap(frame=>['primary','extra','copy','side'].map(k=>'Ink '+frame+' '+k));
        const [,u,s]=exactly(lines,/^Shadow texture handles \| Unity (\d+) \| Lens (\d+)$/);
        c.shadowInputs={unity:+u,lens:+s};
    }
    if(chartRun)keys=Array.from({length:name==='LensOptics'?10:17},(_,i)=>'Grade '+i);
    const outputs=lines.filter(l=>/^(?:Grade \d|Window \d|Ink \d|Request )/.test(l));
    assert.equal(outputs.length,keys.length);
    const peaks=[];
    for(const [i,key] of keys.entries()){
        const [,label,pixels,peak]=outputs[i].match(/^([^|]+) \| (\d+(?:,\d+)+) \| peak (\d+)$/)||[];
        assert.equal(label,key);
        c.rows.push(pixels.split(',').map(Number));
        peaks.push(+peak);
    }
    c.scores=evaluate(label,c);
    let peak=0;
    for(const [i,value] of peaks.entries()){
        if(chartRun||name==='RenderStamp'&&i===4)peak=0;
        peak=Math.max(peak,c.scores[i].peak);
        assert.equal(value,peak);
    }
    if(chartRun){
        peak=Math.max(...peaks);
        assert.equal(+exactly(lines,/^Room sampled \| peak (\d+)$/)[1],peak);
        proof.checkpoints.push('Room | '+keys.length+' stages | peak '+peak+' PASS');
    }
    verifyCamera(proof);
}
