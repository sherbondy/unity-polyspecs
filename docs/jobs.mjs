import {readFileSync} from 'node:fs';
import {verifyJobs} from '../tools/jobs-measures.mjs';
import {esc} from './design.mjs';

const names=['Main thread','Single job','Parallel schedule','Sorted targets'];
const report=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
const pair=v=>[v[0],v[2]].map(x=>Number(x.toFixed(4)));
function capture(name,index){
    const stage=index+1,proof=report('seek'+stage);
    const snapshots=[];
    const summary=verifyJobs(proof,({frame,actors,inputs,output})=>{
        // Step 4 sorts the target positions. Keep the order seen by the
        // query rather than assuming the original spawn index is a match.
        const source=inputs||actors;
        const pts=source[1].map(pair);
        const hits=output?.[1].map((p,i)=>{
            const j=source[1].findIndex((q,j)=>j>=20&&Math.hypot(...q.map((x,k)=>x-p[k]))<=.0001);
            if(j<20)throw Error('Missing target for seeker '+i);
            return j;
        });
        snapshots.push([frame,pts,hits]);
    });
    return {stage,name,snapshots,summary,mb:(proof.packageBytes/1e6).toFixed(2)};
}
export function jobsViewer(){
    const data=names.map(capture);
    const stream=verifyJobs(report('stream'));
    const choices=data.reduce((sum,q)=>sum+q.summary.choices,0);
    const controls=data.map(q=>`<option value="${q.stage}"${q.stage===4?' selected':''}>${q.stage} · ${q.name}</option>`).join('');
    const options=Array.from({length:20},(_,i)=>`<option value="${i}">Seeker ${i+1}</option>`).join('');
    const rows=data.map(({stage,name,summary:r,mb})=>`<tr>
        <th scope="row"><a href="/reports/seek${stage}.json">${name}</a></th>
        <td>${r.choices?r.exact+' / '+r.choices:'—'}</td>
        <td>${mb}</td><td>${r.fps.toFixed(2)}</td><td>${(r.p95Microseconds/1000).toFixed(2)}</td>
        <td>${r.late} / ${r.frames}</td></tr>`).join('');
    return `<section class="action-record game-lab seek-lab" data-seek-lab="${esc(JSON.stringify(data))}" aria-label="Jobs101 nearest target viewer">
        <div class="ar-head"><span>Targets and seekers</span><span>Simulator · XZ plane</span></div>
        <div class="gl-fields">
            <label>Unity scene<select data-seek-stage>${controls}</select></label>
            <label>Follow<select data-seek-index>${options}</select></label>
        </div>
        <div class="gl-legend"><span>● 20 seekers</span><span>◆ 36 targets</span><span data-seek-at></span></div>
        <svg class="gl-map" viewBox="0 0 440 302" data-seek-map role="img" aria-label="Recorded positions, viewed from above"></svg>
        <div class="gl-scrub"><button type="button" aria-label="Previous sample" data-seek-prev>←</button>
            <input type="range" min="0" max="8" value="5" data-seek-step aria-label="Recorded update">
            <button type="button" aria-label="Next sample" data-seek-next>→</button></div>
        <div class="gl-readings" aria-live="polite" aria-atomic="true">
            <strong data-seek-distance></strong><span data-seek-coords></span>
        </div>
        <div class="gl-links"><span data-seek-stats></span><a data-seek-proof href="/reports/seek4.json">View recording ↗</a></div>
    </section>
    <p>Each diagram uses a recorded sample. The line connects the chosen seeker to the target returned by the job. The first scene only draws debug lines inside Unity, so its recording shows actor positions alone.</p>
    <h3>Compare the four runs</h3>
    <p>Each run advances the game by 1/30 second per update. Measured fps uses elapsed time in Lens Studio. The last column counts frames over 33⅓ ms. The exact column counts identical target coordinates across ${choices.toLocaleString('en-US')} decisions. Choose a row for the raw capture.</p>
    <div class="table-wrap" tabindex="0"><table>
        <thead><tr><th>Scene</th><th>Exact</th><th>SPK (MB)</th><th>Mean fps</th><th>p95 (ms)</th><th>Over budget</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
    <p>The separate <a href="/reports/stream.json">storage comparison</a> matches ${stream.values.toLocaleString('en-US')} values from ${stream.phases} phases, with ${stream.checks.toLocaleString('en-US')} assertions in each runtime.</p>`;
}
