import {readFileSync} from 'node:fs';
import {compareTrace,atlasStreams} from '../tools/package-traces.mjs';
import {esc} from './design.mjs';

// Draw the texture coordinates submitted by the Lens. Letters identify
// quads and are typeset by the browser. No source font data is published.
export function atlasViewer(){
    const proof=JSON.parse(readFileSync('Validation/unity67-library/simulator/pkg-atlas.json'));
    compareTrace('atlas',proof);
    const data=Buffer.from(proof.comparison.simulator,'base64');
    const values=Array.from({length:data.length/4},(_,i)=>data.readFloatLE(i*4));
    const stages=[[],[]];
    const result=atlasStreams(values,g=>{
        if(g.stage===1||g.stage===2)stages[g.stage-1].push(g);
    });
    function page(items){
        const rects=items.map(({uv,letter,j})=>{
            const [u,v,,,right,top]=uv;
            const x=128*u,y=128*(1-top),w=128*(right-u),h=128*(top-v);
            return `<g data-cell="${j}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1"/>
                <text x="${x+w/2}" y="${y+h/2}" font-size="${Math.min(13,w*.72,h*.7)}" text-anchor="middle" dominant-baseline="central">${esc(letter)}</text></g>`;
        }).join('');
        return `<svg viewBox="0 0 128 128" aria-hidden="true">${rects}</svg>`;
    }
    function stage(rows,i){
        const order=i?result.after:result.before;
        const word=rows.slice().sort((a,b)=>a.j-b.j);
        const letters=word.map(({letter,slot,j,v,page,uv})=>{
            const corners=[uv[0],uv[1],uv[4],uv[5]].map(x=>+x.toFixed(4));
            return `<button type="button" data-letter="${slot}" data-index="${j}" data-page="${page}"
                data-rect="${corners.join(',')}" data-vertex="${v}" tabindex="-1"
                aria-label="${esc(letter)}, slot ${slot}, page ${page}">${esc(letter)}</button>`;
        }).join('');
        const maps=order.map((index,j)=>{
            const items=rows.filter(g=>g.slot===j);
            const chars=items.map(g=>g.letter).join(' ');
            return `<figure data-map="${j}"${j===1?'':' hidden'}>${page(items)}
                <figcaption>Page ${index} · ${items.length} glyphs <span>${chars}</span></figcaption></figure>`;
        }).join('');
        const buttons=order.map((p,j)=>`<button type="button" aria-pressed="${j===1}" data-slot="${j}">Slot ${j}<span>Page ${p}</span></button>`).join('');
        return `<div class="atlas-pair" data-sheet="${i}"${i?' hidden':''}>
            <div class="atlas-maps">${maps}</div>
            <div class="atlas-key">
                <div class="atlas-letters" role="group" aria-label="Pick a character. Use arrow keys to move through the label.">${letters}</div>
                <div class="atlas-slots" role="group" aria-label="Material slots">${buttons}</div>
                <div data-atlas-status role="status" aria-atomic="true"><span></span><small></small></div>
            </div></div>`;
    }
    return `<section class="atlas-study" data-atlas aria-label="TextMesh Pro font pages">
        <div class="atlas-bar"><span>Atlas UVs · 128 × 128</span>
            <div role="group" aria-label="Label length"><button type="button" data-length="0" aria-pressed="true">20 letters</button>
            <button type="button" data-length="1" aria-pressed="false">35 characters</button></div>
        </div>
        ${stages.map(stage).join('')}
        <div class="atlas-fine">Select a character to inspect its recorded UVs.
            <a href="/reports/pkg-atlas.json">View measurements</a></div>
    </section>`;
}
