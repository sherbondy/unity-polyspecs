import {readFileSync} from 'node:fs';
import {icon} from './design.mjs';
import assert from 'node:assert/strict';

export function motion(){
    const data=JSON.parse(readFileSync('Validation/path-motion.json','utf8'));
    const {frames,scale}=data;
    assert.equal(data.frameCount,frames.length);
    assert.equal(data.particles,3);
    const start=19;
    const at=([x,y])=>[(330+x*504/scale).toFixed(2),(165-y*504/scale).toFixed(2)];
    const line=(index,count)=>frames.slice(0,count).map(f=>at(f[index]).join(',')).join(' ');
    const guide=frames.map((f,index)=>{
        const n=frames.length;
        const error=Math.max(...[0,2,4,6].map(j=>Math.hypot(...f[j].map((x,k)=>x-f[j+1][k]))/scale));
        const shape=(index===0?'M':'L')+(26+608*index/(n-1)).toFixed(2)+' '+(49-32*error/.0000015).toFixed(2);
        return shape;
    }).join(' ');
    const samples=frames[start].map((p,j)=>{
        const [x,y]=at(p);
        const diameter=j<2?12:7;
        return `<circle class="${j%2?'ps-point':'unity-point'}" data-point="${j}" cx="${x}" cy="${y}" r="${j%2?diameter*.60:diameter}"/>`;
    });
    return `<div class="path-study" data-path-study data-rate="${data.frameRate}" data-scale="${scale}" data-series="${JSON.stringify(frames)}">
    <div class="path-key"><span><i></i>Unity</span><span><i></i>PolySpecs</span><span>XY plane</span></div>
    <svg class="path-plane" viewBox="0 0 660 330" role="img" aria-label="One follower and three particles at a point on the recorded Catmull–Rom path">
        <defs><pattern id="unit-dots" height="22" width="22" patternUnits="userSpaceOnUse"><circle r="1.4" cx="11" cy="11" fill="var(--strong)"/></pattern></defs>
        <path d="M0 0H660V330H0Z" fill="url(#unit-dots)"/>
        <g class="path-rails"><polyline points="${line(0)}" />
        ${[3,5,7].map(i=>`<polyline class="path-tail" data-tail="${i}" points="${line(i,start+1)}"/>`).join('')}
        <polyline class="path-progress" data-line points="${line(1,start+1)}"/></g>
        <g transform="translate(617.28 165)" stroke="var(--dim)" stroke-width="2"><circle fill="var(--subtle)" r="7"/><path d="M-14 0H-7M7 0H14M0 -14V-7M0 7V14"/></g>
        ${samples.slice(2).join('')}${samples.slice(0,2).join('')}
    </svg>
    <div class="path-stats"><strong>Largest position error</strong><output data-delta></output></div>
    <svg class="path-errors" aria-hidden="true" viewBox="0 0 660 56">
        <path d="M26 49H634" stroke="var(--strong)"/>
        <path d="${guide}" fill="none" stroke="var(--blue)" stroke-width="2.2"/>
        <path data-playhead d="M0 4V53" stroke="var(--link)" stroke-width="2"/>
    </svg>
    <div class="path-controls">
        <button type="button" data-replay aria-label="Play replay">${icon('play')}${icon('pause')}</button>
        <input type="range" min="1" max="${frames.length}" value="${start+1}" aria-label="Recorded frame">
        <output data-counter></output>
    </div>
    </div>`;
}
