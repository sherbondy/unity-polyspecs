import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const charts=[
    ['lights','Layer masks','Global and local lights, a red-channel mask and an unlit row'],
    ['normals','Normals','Four normal directions on the left beside a flat reference surface'],
    ['shadows','Shadows','Full and partial shadows, self shadows and a disabled control']
];
export function lightsDemo(copy){
    const options=[],panels=[];
    for(const [key,title,caption] of charts){
        const file=key==='lights'?'lighting':key;
        const result=JSON.parse(readFileSync('Validation/'+file+'.json','utf8'));
        const errors=result.rows.flatMap(row=>row.unity.map((x,i)=>Math.abs(x-row.simulator[i])));
        assert.equal(result.channels,errors.length);
        assert.equal(Math.max(...errors),result.maxChannelError);
        assert.equal(errors.reduce((a,b)=>a+b)/errors.length,result.meanAbsoluteChannelError);
        const paths=['unity.png','simulator.jpg'].map(name=>{
            const dest='charts/'+key+'-'+name;
            copy('Validation/Fixtures/'+key+'/'+name,dest);
            return '/'+dest;
        });
        options.push('<button type="button" data-chart="'+key+'" aria-pressed="'+(key==='lights')+'">'+title+'</button>');
        panels.push(`<div data-chapter="${key}"${key==='lights'?'':' hidden'}>
            <div class="diff-stack">
                <img fetchpriority="low" alt="Unity. ${caption}." width="768" height="512" src="${paths[0]}">
                <div class="diff-crop"><img fetchpriority="low" alt="Lens Studio. ${caption}." width="512" height="384" src="${paths[1]}"></div>
                <span class="diff-rule" aria-hidden="true"></span>
                <input type="range" min="0" max="100" value="50" aria-label="Reveal Unity on the left and Lens Studio on the right">
                <a class="diff-source" href="${paths[0]}">Unity ↗</a>
                <a class="diff-source" href="${paths[1]}">Lens Studio ↗</a>
            </div>
            <div class="diff-meta">
                <strong>${caption}</strong>
                <div><span>Mean error <b>${result.meanAbsoluteChannelError.toFixed(2)}</b></span>
                <span>Peak <b>${result.maxChannelError} / ${result.scale}</b></span>
                <a href="/reports/${file}.json">${result.samples} samples ↗</a></div>
            </div>
        </div>`);
    }
    return `<section class="light-diff" data-diff aria-label="Lighting comparisons">
        <div class="mapping-top"><div class="mapping-ratios" role="group" aria-label="Light setup">${options.join('')}</div>
        <span>Drag to compare</span></div>${panels.join('')}</section>`;
}
