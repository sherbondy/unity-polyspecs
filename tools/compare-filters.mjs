// Recheck each renderer trial using only channel values and signed build metadata.
// Only the fixed private trials can attach measurements to a public report.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {unpackRGB} from './rgb-rows.mjs';

const cases=JSON.parse(readFileSync(new URL('../Validation/renderer-cases.json',import.meta.url)));
const frames=[14,48,84];
const study=/^(?:paletteinput|(?:palette|classic)(?:edge|curve|kernel|combined))$/;
const offsets=[[1,8],[14,8],[8,1],[8,14],[1,1],[14,14],[0,8],[8,15]];
const probes=Array.from({length:48},(_,i)=>{
    const [x,y]=i<24?[8,8]:offsets[i%8];
    return [i%6*16+x,Math.floor(i%24/6)*16+y];
});
const peak=(a,b)=>{
    assert.equal(a.length,b.length);
    return Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
};
function inspect(label,proof,record){
    assert(Object.hasOwn(cases,label));
    assert.equal(proof.packageId,'dev.polyspecs.tests.'+label);
    assert.equal(proof.label,'urp-'+label);
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    assert.equal(proof.errors,0);
    assert.match(proof.scriptSha256,/^[a-f0-9]{64}$/);
    const advanced=study.test(label);
    if(advanced){
        assert.deepEqual(record.points,probes);
        assert.deepEqual(record.frames,frames);
        assert.equal(proof.warningCount,0);
        assert.equal(proof.diagnostics.includes('PS193'),label!=='paletteinput');
        assert(!proof.diagnostics.includes('PS194'));
        for(const source of ['unity','simulator'])assert.equal(record.images[source].length,3);
        for(let phase=0;phase<3;phase++){
            const [unity,lens]=['unity','simulator'].map(source=>{
                const frame=unpackRGB(record.images[source][phase]);
                const readings=probes.flatMap(([x,y])=>[...frame.subarray((y*96+x)*3,(y*96+x)*3+3)]);
                assert.deepEqual(readings,record[source][phase]);
                return frame;
            });
            const diff=peak(unity,lens);
            assert(diff<=2,'Full RGB image differs at frame '+frames[phase]+' in '+label+': '+diff);
            assert.equal(record.imagePeak[phase],diff);
        }
    }
    const points=advanced?48:label.startsWith('palette')||label==='classicgrade'||label==='classicdial'?24:5;
    const slots=cases[label].split(' ').includes('BlitToRTHandleRendererFeature')?2:1;
    const count=slots*frames.length,colors=points*count;
    assert.equal(record.unity.length,count);
    assert.equal(record.simulator.length,count);
    const deltas=[];
    for(let k=0;k<count;k++){
        const a=record.unity[k],b=record.simulator[k];
        for(const row of [a,b]){
            assert(Array.isArray(row)&&row.length===points*3);
            assert(row.every(v=>Number.isInteger(v)&&v>=0&&v<256));
        }
        deltas.push(peak(a,b));
    }
    const maximum=Math.max(...deltas);
    assert(maximum<=2,'Color error over two steps in '+label);
    assert.equal(maximum,record.peak);
    assert(proof.checkpoints.includes('Renderer features | '+colors+' color samples, camera and pass targets PASS'));
    if(cases[label]==='SurveyFeature'){
        assert(Number.isInteger(record.callbackValues)&&record.callbackValues>0);
        assert(proof.checkpoints.includes('Renderer features | '+record.callbackValues+' callback and camera values PASS'));
    }else assert.equal(record.callbackValues,0);
    const changes=(advanced&&label!=='paletteinput')||label==='palettebypass'||label.endsWith('sweep')||label.endsWith('dial');
    for(const channel of ['unity','simulator']){
        const rows=record[channel];
        assert.equal(peak(rows[0],rows[slots])>5,changes,'Frame change for '+label);
        if(advanced&&changes)assert(peak(rows[1],rows[2])>5);
        if(slots===2)for(let k=0;k<count;k+=2)assert(peak(rows[k],rows[k+1])<=2,'Camera copy drift');
        if(label==='palettebypass')assert.deepEqual(rows[0],rows[2]);
        if(label.endsWith('sweep'))assert(peak(rows[slots],rows[2*slots])>100);
    }
    return {colors,maximum,slots,callbackValues:record.callbackValues,
        pixels:advanced?96*64*frames.length:0,imagePeak:advanced?Math.max(...record.imagePeak):0};
}
export function captureFilters(lines,proof,script){
    const label=proof.label.slice(4);
    const text=/^const filterReference=(\{[^\n]+\});$/m.exec(script)?.[1];
    assert(text&&text.length<32_000,'Missing Unity reference in tested script');
    const {rgb,id,callbacks,copyColor,points,images}=JSON.parse(text);
    assert.equal(label,id);
    const simulator=[],slots=copyColor?2:1;
    let maximum=0;
    for(const l of lines.filter(x=>x.startsWith('Renderer RGB '))){
        const [,step,index,values,error]=/^Renderer RGB (\d+) (\d+) \| ([\d,]+) \| peak (\d+)$/.exec(l)||[];
        const i=simulator.length;
        assert.equal(Number(step),frames[Math.floor(i/slots)]);
        assert.equal(Number(index),i%slots);
        const row=values.split(',').map(Number),delta=peak(row,rgb[i]);
        assert.equal(delta,Number(error));
        maximum=Math.max(maximum,delta);
        simulator.push(row);
    }
    assert(lines.includes('Renderer channels | peak '+maximum));
    const result={unity:rgb,simulator,peak:maximum,callbackValues:callbacks.flat().length};
    if(study.test(label)){
        const actual=['','',''];
        let phase=0;
        for(const line of lines.filter(l=>l.startsWith('Renderer pixels '))){
            const [,frame,start,fragment]=/^Renderer pixels (\d+) (\d+) ([a-f0-9|]{1,720})$/.exec(line)||[];
            if(phase<2&&Number(frame)===frames[phase+1])phase++;
            assert.equal(Number(frame),frames[phase]);
            assert.equal(Number(start),actual[phase].length);
            actual[phase]+=fragment;
        }
        assert.equal(phase,2);
        const imagePeak=images.map((line,i)=>peak(unpackRGB(line),unpackRGB(actual[i])));
        Object.assign(result,{points,frames,images:{unity:images,simulator:actual},imagePeak});
    }
    inspect(label,proof,result);
    proof.colors=result;
}
export function recordedFilters(base=new URL('../Validation/simulator/',import.meta.url)){
    const rows={};
    for(const [label,features] of Object.entries(cases)){
        const proof=JSON.parse(readFileSync(new URL('urp-'+label+'.json',base)));
        const metrics=inspect(label,proof,proof.colors);
        rows[label]={...metrics,features,unity:proof.colors.unity,simulator:proof.colors.simulator};
        if(metrics.pixels){
            rows[label].images=proof.colors.images;
            rows[label].points=proof.colors.points;
            rows[label].peaks=proof.colors.imagePeak;
        }
    }
    for(const name of ['palettegrade','classicgrade','palettebypass']){
        for(const backend of ['unity','simulator']){
            assert(peak(rows[name][backend][0],rows.palettetint[backend][0])<=2);
            assert(peak(rows[name][backend][0],rows.palette[backend][0])>64);
        }
    }
    for(let i=0;i<3;i++)assert(peak(rows.palettedial.unity[i],rows.classicdial.unity[i])<=2);
    assert.deepEqual(rows.palettebypass.unity[1],rows.palette.unity[0]);
    for(const row of rows.palettegreen.unity)
        assert(row.every((v,i)=>i%3===1?v===rows.palette.unity[0][i]:v===0));
    // Compare the same material at the same strength with each effect
    // separately enabled. A center-only test cannot detect a skipped filter.
    for(const prefix of ['palette','classic']){
        for(const backend of ['unity','simulator'])for(let frame=0;frame<3;frame++){
            const [edge,curve,kernel,both]=['edge','curve','kernel','combined'].map(mode=>rows[prefix+mode][backend][frame]);
            const centers=row=>row.slice(0,72),edges=row=>row.slice(72);
            assert(peak(centers(edge),centers(curve))>30);
            for(const [plain,spread] of [[edge,kernel],[curve,both]]){
                assert(peak(centers(plain),centers(spread))<=2);
                assert(peak(edges(plain),edges(spread))>24);
            }
        }
    }
    for(const effect of ['edge','curve','kernel','combined'])for(let i=0;i<3;i++)
        assert(peak(rows['palette'+effect].unity[i],rows['classic'+effect].unity[i])<=2);
    return rows;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const trials=Object.values(recordedFilters());
    const count=key=>trials.reduce((n,x)=>n+x[key],0);
    console.log({trials:trials.length,colors:count('colors'),callbackValues:count('callbackValues'),pixels:count('pixels'),maximum:Math.max(...trials.map(x=>Math.max(x.maximum,x.imagePeak)))});
}
