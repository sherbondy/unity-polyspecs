import {readFileSync} from 'node:fs';
import {playthroughs,verifyRun} from '../tools/playthroughs.mjs';
import {esc} from './design.mjs';

const file=path=>JSON.parse(readFileSync('Validation/'+path+'.json','utf8'));
const names={pitch:'Football',stars:'Adventure',barrage:'Defender',descent:'Lander',merchant:'Roguelike',labyrinth:'Maze',matchroom:'PaddleGameSO'};
const summary={pitch:'Win 3–0',stars:'Collect three stars',barrage:'Hit three targets',descent:'Land safely',merchant:'Unlock the door',labyrinth:'Finish both mazes',matchroom:'Test three modes'};
function runs(){
    const games=file('Fixtures/playthrough').games;
    return playthroughs.map(id=>{
        const proof=file('simulator/'+id);
        if(proof.label!==id)throw Error(id);
        const result=verifyRun(proof);
        const {microseconds,rows}=proof.comparison;
        const common={id,name:names[id],goal:summary[id],bytes:proof.packageBytes,n:microseconds.length,...result};
        if(id==='matchroom')return common;
        const game=games.find(x=>x.label===id);
        const original=file('Fixtures/playthroughs/'+id);
        const steps=result.steps.map((r,i)=>{
            const {scene,score,other,win,poses,items,coins,bullets}=rows[i];
            return {...r,keys:game.steps[i].keys,scene,score,other,win,poses,items,coins,bullets,
                unity:original.rows[i].poses};
        });
        return {...common,watch:game.watch,steps};
    });
}
export function gameViewer(){
    const all=runs(),items=all.filter(q=>q.steps);
    const count=items.flatMap(q=>q.steps);
    const initial=items.findIndex(s=>s.id==='pitch');
    const data=esc(JSON.stringify(items));
    const table=all.map(q=>`<tr><th scope="row"><a href="/reports/${q.id}.json">${q.name}</a></th>
        <td>${(q.bytes/1e6).toFixed(2)} MB</td><td>${q.fps.toFixed(2)}</td><td>${(q.p95Microseconds/1e3).toFixed(2)} ms</td><td>${q.late} / ${q.n}</td></tr>`).join('');
    return `<section class="action-record game-lab" data-game-lab="${data}" aria-label="Game checkpoints">
        <div class="ar-head"><span>Unity Playground</span><span>${count.filter(step=>!step.missed.length).length} / ${count.length} checkpoints within limits</span></div>
        <div class="gl-fields">
            <label>Game<select data-run>${items.map((r,i)=>`<option value="${i}"${i===initial?' selected':''}>${r.name}</option>`).join('')}</select></label>
            <label>Track<select data-track></select></label>
        </div>
        <div class="gl-legend"><span>○ Unity</span><span>◆ Simulator</span><span data-outcome></span></div>
        <svg class="gl-map" viewBox="0 0 500 246" role="img" aria-label="Recorded object positions" data-route></svg>
        <div class="gl-scrub"><button aria-label="Previous checkpoint" data-prev>←</button>
            <input type="range" min="1" max="1" value="1" step="1" aria-label="Checkpoint" data-frame>
            <button aria-label="Next checkpoint" data-next>→</button></div>
        <div class="gl-readings" aria-live="polite" aria-atomic="true">
            <div data-count></div><strong data-compare></strong>
            <div data-inputs></div><div data-errors></div>
        </div>
        <div class="gl-links"><span data-progress></span><a data-game-json href="/reports/pitch.json">View the run</a></div>
    </section>
    <p>The plot connects sampled positions in the selected scene. The error values cover all watched objects at the current checkpoint. Select <strong>Roguelike</strong> and step through the final moves to inspect a difference.</p>
    <div class="table-wrap" tabindex="0"><table><thead><tr><th>Signed run</th><th>Size</th><th>FPS</th><th>p95</th><th>Over budget</th></tr></thead>
        <tbody>${table}</tbody></table></div>`;
}
export function scoreCard(){
    const {modes}=runs().find(s=>s.id==='matchroom');
    const goals=values=>values.map(pair=>pair.join('–')).join(' · ');
    const rows=modes.map(m=>`<tr><th scope="row">${m.mode}</th><td>${goals(m.unity)}</td>
        <td>${goals(m.simulator)}</td><td>${m.unityFrames[0]} / ${m.simulatorFrames[0]}</td></tr>`).join('');
    return `<div class="table-wrap" tabindex="0"><table><thead><tr><th>Mode</th><th>Unity scores</th><th>Simulator scores</th><th>Ticks to first point</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
        <p>Ticks start at resume. Counts show Unity first and the Simulator second, both using a 30 Hz simulation clock.</p>`;
}
