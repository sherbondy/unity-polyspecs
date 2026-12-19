import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyFlight} from '../tools/particle-trails.mjs';
import {verifyShot} from '../tools/rebinding-shot.mjs';

// Store the first pass in the page so the downloaded manual works offline.
// The Simulator records channel summaries. Only the Unity capture has full meshes.
const stages=[
    [2, 'Stretch', 'Launch', 'Two heads leave the first short segments. The lower strips connect alternating particles.'],
    [8, 'Stretch', 'Before the save', 'The next step saves the particles and their tails together.'],
    [15, 'Stretch', 'Grow the trails', 'Each head has travelled beyond its saved position. Compare the top strips at the next capture.'],
    [17, 'Stretch', 'Restore the snapshot', 'Both heads return to the tick 9 snapshot and advance one step. Their tails rewind with them.'],
    [22, 'Tile', 'Join the ribbons', 'Ribbon Count changes from two to one. The eight lower particles now form a single zigzag.'],
    [26, 'Tile', 'Attach to the emitter', 'The ribbon gains a pair of vertices at the emitter in the center of the scene.'],
    [31, 'Repeat per segment', 'Separate the strips', 'Two ribbons return. The upper trails stop inheriting the head colors. Each segment repeats the texture.'],
    [35, 'Distribute per segment', 'Restore the material', 'The trail material is reassigned. The tails inherit the colors of the particles again.'],
    [42, 'Static', 'Anchor the texture', 'Changing to Static keeps the texture in place as more segments are added.'],
    [47, 'Static', 'Cross the paths', 'The two heads have passed the middle. The older segments fade along the tails.'],
    [60, 'Static', 'Retire a particle', 'The mint particle has expired. The yellow head and the eight ribbon particles remain.'],
    [67, 'Static', 'Clear both systems', 'Clearing the particles removes the trail history too. Replay to start a fresh launch.']
];

function geometry(mesh){
    const round=x=>Math.round(x*1e6)/1e6;
    return {points:mesh.v.map(([x,y],i)=>[round(x),round(y),...mesh.c[i],...mesh.uv[i].map(round)]),indices:mesh.i};
}

export function ribbonViewer(){
    const {comparison}=verifyFlight();
    verifyShot();
    const {frames}=JSON.parse(readFileSync('Validation/ribbon-flight.json','utf8'));
    const data=stages.map(([tick,uv,title,note],i)=>{
        const f=frames[i];
        assert.equal(f.tick,tick);
        return {tick,uv,title,note,particles:f.jetCount+f.ribbonCount,vertices:f.jet.v.length+f.ribbon.v.length,
            meshes:[f.ribbon,f.jet,f.heads].map(geometry)};
    });
    const buttons=['Color','Mesh','UV'].map((text,i)=>
        `<button type="button" data-surface="${i}" aria-pressed="${!i}">${text}</button>`).join('');
    return `<section class="trail-study" data-trail-study aria-label="Particle mesh recording">
      <div class="trail-heading">
        <div>Ribbon Flight<span>Unity 6.7 · ${comparison.observed.length} checks in Simulator</span></div>
        <div role="group" aria-label="Display mode">${buttons}</div>
      </div>
      <div class="trail-space">
        <canvas width="1320" height="864" aria-label="Unity particle geometry" role="img"></canvas>
        <span data-at></span><span data-uv></span>
        <span data-empty hidden>Both systems cleared</span>
      </div>
      <div class="trail-scrub">
        <button type="button" data-play>Play</button>
        <input type="range" min="0" max="${stages.length-1}" value="4" step="1" aria-label="Capture">
        <button type="button" data-step="-1" aria-label="Previous capture">‹</button>
        <button type="button" data-step="1" aria-label="Next capture">›</button>
      </div>
      <div class="trail-metrics"><strong data-title></strong><span data-stats></span></div>
      <div data-note aria-live="polite" aria-atomic="true"></div>
      <script type="application/json" data-frames>${JSON.stringify(data).replaceAll('<','\\u003c')}</script>
    </section>`;
}
