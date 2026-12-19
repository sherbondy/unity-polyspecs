import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {esc} from './design.mjs';

export function planarViewer(){
    const report=JSON.parse(readFileSync('Validation/planar-player.json','utf8'));
    const {results,checkpoints,stepSeconds,runs,toleranceMm,toleranceDegrees}=report;
    assert.equal(results.length,54);
    assert.equal(runs,5);
    const lines=results.map(({name,dynamic,native,script,variation})=>{
        const profiles=[native.peaks,script.peaks,variation.player,variation.editor];
        assert(profiles.every(r=>r.length===checkpoints.length&&
            r.every(p=>p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0))));
        return {name,dynamic,profiles};
    });
    const data={lines,checkpoints,stepSeconds,limits:[toleranceMm,toleranceDegrees]};
    return `<section class="pose-study" data-pose-study="${esc(JSON.stringify(data))}" aria-label="Compare recorded 2D physics measurements" hidden>
        <div class="pose-title"><span>PhysicsExamples2D</span><span>${lines.length} scenes · ${runs} loads</span></div>
        <label class="pose-select"><span>Scene</span>
            <select data-pose-scene>${lines.map((r,i)=>`<option value="${i}"${r.name==='CircleCollider2D'?' selected':''}>${esc(r.name)}</option>`).join('')}</select>
        </label>
        <div class="pose-tools">
            <div role="group" aria-label="Comparison">
                <button type="button" data-comparison="0" aria-pressed="true">Player error</button>
                <button type="button" data-comparison="1" aria-pressed="false">Unity variation</button>
            </div>
            <div role="group" aria-label="Measurement">
                <button type="button" data-dimension="0" aria-pressed="true">Position</button>
                <button type="button" data-dimension="1" aria-pressed="false">Rotation</button>
            </div>
        </div>
        <p class="pose-note" data-pose-note></p>
        <div class="pose-score" aria-live="polite" aria-atomic="true">
            <span><small data-pose-first></small><strong data-pose-a></strong></span>
            <span><small data-pose-second></small><strong data-pose-b></strong></span>
            <span><small>Limit</small><strong data-pose-limit></strong></span>
        </div>
        <div class="pose-graph" aria-hidden="true">
            <div class="pose-axis"><span data-pose-max></span><span data-pose-half></span><span>0</span></div>
            <div class="pose-bars" data-pose-bars>
                <i data-limit-line></i>
                ${checkpoints.map(k=>`<div><i></i><i></i><span>${k}</span></div>`).join('')}
            </div>
        </div>
        <label class="pose-cursor"><span>Physics step</span><input type="range" min="0" max="${checkpoints.length-1}" step="1" data-pose-step></label>
        <div class="pose-foot"><output data-pose-time></output>
            <button type="button" data-pose-peak>Jump to peak</button></div>
    </section>`;
}
