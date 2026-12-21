import {readFileSync} from 'node:fs';
import {playthroughs,verifyRun} from '../tools/playthroughs.mjs';
import {verifySequence} from '../tools/sequence-evidence.mjs';
import {esc} from './design.mjs';

const file=path=>JSON.parse(readFileSync('Validation/'+path+'.json','utf8'));
const names={pitch:'Football',stars:'Adventure',barrage:'Defender',descent:'Lander',merchant:'Roguelike',labyrinth:'Maze',matchroom:'PaddleGameSO',matchclock:'PaddleGameSO · loading paused'};
const summary={pitch:'Win 3–0',stars:'Collect three stars',barrage:'Hit three targets',descent:'Land safely',merchant:'Unlock the door',labyrinth:'Finish both mazes',matchroom:'Test three modes',matchclock:'Compare clocks after loading'};
function series(items){
    const proof=file('simulator/sequence');
    const result=verifySequence(proof);
    const {rows,reference}=proof.comparison;
    const catalog=items.map(game=>{
        const {steps}=result.levels.find(x=>x.label===game.id);
        const from=reference.find(x=>x.label===game.id).rows;
        const to=rows.filter(x=>x.label===game.id);
        if(from.length!==game.steps.length||to.length!==from.length)throw Error(game.id);
        return {id:game.id,steps:steps.map((r,i)=>({
            ...r,keys:game.steps[i].keys,scene:to[i].scene,score:to[i].score,other:to[i].other,win:to[i].win,
            poses:to[i].poses,items:to[i].items,coins:to[i].coins,bullets:to[i].bullets,unity:from[i].poses
        }))};
    });
    return {proof,result,catalog};
}

function runs(){
    const games=file('Fixtures/playthrough').games;
    return playthroughs.map(id=>{
        const proof=file('simulator/'+id);
        if(proof.label!==id)throw Error(id);
        const result=verifyRun(proof);
        const {microseconds,rows}=proof.comparison;
        const common={id,name:names[id],goal:summary[id],bytes:proof.packageBytes,n:microseconds.length,...result};
        if(result.modes)return common;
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
    const {proof,result,catalog}=series(items);
    const data=esc(JSON.stringify({items,catalog}));
    const matched=count.filter(step=>!step.missed.length).length;
    const option=(id,title,a,b)=>`<option value="${id}" data-total="${a} / ${b}">${title}</option>`;
    const table=all.map(q=>`<tr><th scope="row"><a href="/reports/${q.id}.json">${q.name}</a></th>
        <td>${(q.bytes/1e6).toFixed(2)} MB</td><td>${q.fps.toFixed(2)}</td><td>${(q.p95Microseconds/1e3).toFixed(2)} ms</td><td>${q.late} / ${q.n}</td></tr>`).join('');
    return `<section class="action-record game-lab" data-game-lab="${data}" aria-label="Game checkpoints">
        <div class="ar-head"><span>Unity Playground</span><span data-accuracy>${matched} / ${count.length} checkpoints within limits</span></div>
        <div class="gl-fields">
            <label class="gl-source">Compare the Simulator with<select data-reference>
                ${option('editor','Unity Editor · separate games',matched,count.length)}
                ${option('player','Unity player · all seven levels',result.within,result.total)}
            </select></label>
            <label>Game<select data-run>${items.map((r,i)=>`<option value="${i}"${i===initial?' selected':''}>${r.name}</option>`).join('')}</select></label>
            <label>Track<select data-track></select></label>
        </div>
        <div class="gl-legend"><span data-baseline>○ Editor</span><span>◆ Simulator</span><span data-outcome></span></div>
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
    <p>The plot connects sampled positions within a scene. Each error shows the largest difference across the watched objects. Select <strong>Roguelike</strong>, pick the adventurer and switch the reference to compare the same move under two loading conditions.</p>
    <p>In the <a href="/reports/sequence.json">continuous run</a>, one ${(proof.packageBytes/1e6).toFixed(2)} MB Lens ran all six games. ${result.within} of ${result.total} checkpoints met every limit. The Simulator averaged ${result.fps.toFixed(2)} fps across ${result.intervals.toLocaleString('en-US')} intervals, including startup. The p95 was ${(result.p95Microseconds/1000).toFixed(2)} ms and the longest interval was ${(result.peakMicroseconds/1000).toFixed(2)} ms.</p>
    <p>The table below uses separate launches. Over budget counts intervals longer than 1/30 second.</p>
    <div class="table-wrap" tabindex="0"><table><thead><tr><th>Signed run</th><th>Size</th><th>FPS</th><th>p95</th><th>Over budget</th></tr></thead>
        <tbody>${table}</tbody></table></div>`;
}
export function scoreCard(){
    const all=runs(),normal=all.find(s=>s.id==='matchroom'),held=all.find(s=>s.id==='matchclock');
    const goals=values=>values.map(pair=>pair.join('–')).join(' · ');
    const table=run=>{
        const rows=run.modes.map(m=>`<tr><th scope="row">${m.mode}</th><td>${goals(m.unity)}</td>
            <td>${goals(m.simulator)}</td><td>${m.unityFrames[0]} / ${m.simulatorFrames[0]}</td></tr>`).join('');
        return `<div class="table-wrap" tabindex="0"><table><thead><tr><th>Mode</th><th>Unity scores</th><th>Simulator scores</th><th>Ticks to first point</th></tr></thead>
            <tbody>${rows}</tbody></table></div>`;
    };
    const c=held.clock;
    const divergent=normal.modes.filter((m,i)=>goals(m.unity)!==goals(c.unpausedScores[i])).map(m=>m.mode);
    const repeat=divergent.length?` A second Unity run also gave a different result in ${divergent.join(', ')}.`:'';
    return `<p>Ticks count from resume at 30 Hz. Unity appears first, then the Simulator. Loading time counts toward the frame rate in both runs.</p>
        <h3>Clock running during loading</h3>
        <p>A different number of physics steps can elapse before the controls move.${repeat} <a href="/reports/matchroom.json">Review the ordinary run</a>.</p>
        ${table(normal)}
        <h3>Clock paused during loading</h3>
        <p>With the same input timing after activation, the Simulator matched ${c.goals} goals and ${c.checkpoints} gameplay checkpoints in each of ${c.players} Unity player runs. The largest position difference along any axis was ${(1000*c.maxMotion).toFixed(3)} mm. <a href="/reports/matchclock.json">Review the controlled run</a>.</p>
        ${table(held)}`;
}
