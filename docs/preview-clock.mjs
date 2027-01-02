import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareCadence} from '../tools/preview-cadence.mjs';
import {timing} from '../tools/example-measures.mjs';
import {esc} from './design.mjs';

const scenes={
    warriors:'Warriors',carousel:'Prefab Workflows',
    station01:'XR 01 · Controls',station02:'XR 02 · Grabs',station03:'XR 03 · Two hands',
    station04:'XR 04 · Pegboard',station08:'XR 08 · Claw',station09:'XR 09 · Door',
    matchmoves:'Gem Hunter · Score',matchglass:'Gem Hunter · Glass',matchtouch:'Gem Hunter · Hands',
    tandem:'Local multiplayer',touchpad:'Two touches',turnstile:'UI and game input',
    bricktiles:'Brick',tilepalette:'Palette Swap',digtiles:'Destructible',
    cascade:'Animated Tile',patterns:'Design patterns'
};

// Compare clocks on the same gameplay recording. Some originals ran at
// 60 fps, so indexing by run order would invert the Gem Hunter results.
const read=path=>JSON.parse(readFileSync(path,'utf8'));
export function recordings(proof=read('Validation/preview-cadence.json')){
    const rows={};
    for(const {label,baseline,repeat} of compareCadence(proof)){
        const original=read('Validation/simulator/'+label+'.json');
        const series=original[label]?.timing.intervals??original.comparison.microseconds;
        const pack=(m,times)=>{
            const {limit,met,...stats}=m;
            assert.deepEqual(timing(times,stats.intervals),stats);
            return {times,fps:m.fps,p95:m.p95,late:m.late,met};
        };
        rows[label]={[baseline.limit]:pack(baseline,series),[repeat.limit]:pack(repeat,proof.samples[label].microseconds)};
    }
    assert.deepEqual(Object.keys(rows).sort(),Object.keys(scenes).sort());
    return rows;
}

export function previewClock(data=recordings()){
    const options=Object.entries(scenes).map(([label,title])=>
        `<option value="${label}">${esc(title)}</option>`).join('');
    return `<figure class="frame-clock" hidden data-frame-clock>
        <figcaption>Frame times <span>Lens Studio Simulator</span></figcaption>
        <div class="fc-select">
            <select aria-label="Recorded interaction">${options}</select>
            <div role="group" aria-label="Preview limit">
                <button type="button" data-limit="30" aria-pressed="false">30 fps</button>
                <button type="button" data-limit="60" aria-pressed="true">60 fps</button>
            </div>
        </div>
        <dl aria-live="polite">
            <div><dt>Average</dt><dd data-avg></dd></div>
            <div><dt>95th percentile</dt><dd data-p95></dd></div>
            <div><dt>Late frames</dt><dd data-late></dd></div>
        </dl>
        <div class="fc-window">
            <div class="fc-axis" aria-hidden="true"><span>100 ms</span><span>33.3</span><span>0</span></div>
            <div class="fc-plot">
                <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                    <path class="fc-area"></path><path class="fc-line"></path>
                    <path class="fc-target" d="M0 66.667H1000"></path>
                    <path class="fc-over"></path>
                </svg>
                <i class="fc-guide" aria-hidden="true"></i>
                <input type="range" min="1" step="1" aria-label="Inspect a frame interval">
            </div>
        </div>
        <div class="fc-read"><output></output><button type="button" data-slowest>Slowest frame</button></div>
        <p><strong></strong> Aim for 30 fps and 95% of frames within 33.33 ms (dashed line). Amber ticks mark intervals over 100 ms. Drag the marker or use arrow keys to read each time.</p>
        <template>${esc(JSON.stringify(data))}</template>
    </figure>`;
}
