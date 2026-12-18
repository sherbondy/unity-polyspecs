import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {verifySpritePress} from '../tools/sprite-press.mjs';

const json=p=>JSON.parse(readFileSync('Validation/'+p+'.json','utf8'));
export function spriteStudy(){
    const reference=json('Fixtures/sprite-press/reference');
    const read=mode=>json('simulator/sprite-'+mode);
    const runs=[read('default'),read('layers')];
    const checks=runs.map(verifySpritePress);
    const recordings=runs.map(v=>v.comparison.observed.samples);
    const measures=[[-1.4,0],[-1.01,-0.29],[-0.92,0.19],[-0.35,-0.28],[-0.32,0.16],[-1.04,0.46],[-1.04,0.59],[-1.04,0.77],[-0.97,0.92],[-0.55,0.57],[-0.22,0.43],[-0.21,0.33],[-0.05,0.26],[0.27,0.26],[0.97,0.23],[0.32,-0.35],[0.92,-0.36],[0.54,0.065],[0.73,0.085],[0.84,0.29],[0.5,0.55],[1.29,-0.37]];
    const observer=readFileSync('Validation/Interop/SpritePressTrace.js','utf8');
    assert(observer.includes('for(const xy of '+JSON.stringify(measures)+')'));
    const points=measures.map(([x,y])=>[Math.floor((.5+x*.3)*1024),767-Math.floor((.5+y*.4)*768)]);
    const frames=recordings[0].map(({frame,pixels},i)=>({
        frame,samples:[reference.samples.slice(i*66,i*66+66),pixels,recordings[1][i].pixels]
    }));
    const {frame,point}=checks[0].errors.toSorted((a,b)=>b.delta-a.delta)[0]||{frame:15,point:0};
    const f=frames.findIndex(v=>v.frame===frame);
    const labels=['Unity','Default','Linear'];
    const key=['Bend','Peak','Rest','Mesh','Point','Bilinear'];
    return `<section class="sprite-study" data-sprite-study aria-label="Sprite Press camera comparison">
        <script type="application/json" data-sprite-record>${JSON.stringify({points,frames,f,point})}</script>
        <div class="ss-steps" role="group" aria-label="Recorded frame">
            ${frames.map(({frame},i)=>`<button type="button" data-ss-frame="${i}" aria-label="${key[i]}, frame ${frame}" aria-pressed="${i===f}">${key[i]}</button>`).join('')}
        </div>
        <div class="ss-plane">
            ${frames.map(({frame},i)=>`<img src="/images/sprite-${frame}.png" alt="Unity Play Mode at frame ${frame}" width="1024" height="768" ${i===f?'':'hidden'}>`).join('')}
            <span class="ss-tag">Unity 6.7 <span data-ss-clock>· Frame ${frame}</span></span>
            <svg viewBox="0 0 1024 768" aria-hidden="true">
                ${points.map(([x,y],i)=>`<circle cx="${x+.5}" cy="${y+.5}" r="6" class="${i===point?'chosen':''}"/>`).join('')}
            </svg>
        </div>
        <div class="ss-picker"><span>Point</span><output data-ss-number>${point+1} / ${points.length}</output>
            <input type="range" min="1" max="${points.length}" value="${point+1}" step="1" aria-label="Camera sample">
            <button type="button" data-ss-worst title="Show largest difference in this frame">Largest gap</button>
        </div>
        <div class="ss-colors" role="group" aria-label="Measured RGB" aria-live="polite" aria-atomic="true">
        ${labels.map((label,i)=>`<div><i aria-hidden="true"></i><strong>${label}</strong><output>${frames[f].samples[i].slice(3*point,3*point+3).join(' ')}</output></div>`).join('')}
        </div>
        <div class="ss-gap" data-ss-gap></div>
    </section>`;
}
