import {readFileSync} from 'node:fs';
import {verifyMatch} from '../tools/match-measures.mjs';
import {verifyExample} from '../tools/example-measures.mjs';
import {esc} from './design.mjs';

// Keep public traces limited to the observed state. No sprites, tile
// coordinates, level geometry or original Unity assets enter the site.
export function exampleViewer(){
    const read=label=>{
        const report=JSON.parse(readFileSync('Validation/simulator/'+label+'.json','utf8'));
        return {...report.comparison,stats:label==='matchtouch'?verifyMatch(report):verifyExample(report)};
    };
    const brick=read('bricktiles'),patterns=read('patterns'),swipes=read('matchtouch');
    const map=(q,parse)=>q.reference.map((row,i)=>parse(row,q.simulator[i],i)).filter(Boolean);
    const point=value=>value.split(',').map(Number).filter((_,i)=>i!==1);
    const action=(a,b,scene,show)=>{
        const x=a.split('|'),y=b.split('|');
        return x[2]===scene?show(x,y):null;
    };
    const traces=[
        map(brick,([frame,p,layers],[,q])=>[frame,p.slice(0,2),q.slice(0,2),layers[0][1]]),
        map(patterns,(a,b)=>action(a,b,'4',(x,y)=>[x[1],point(x[3]),point(y[3]),x[4].split(';').map(point).reverse()])),
        map(patterns,(a,b)=>action(a,b,'7',(x,y)=>[x[1],[+x[3],+x[4]],[+y[3],+y[4]],x[5]])),
        map(swipes,([a],[b])=>[+a[0],[+a[2],+a[3]],[+b[2],+b[3]],+a[4]])
    ];
    const at=[brick.stats.shots,28,26,swipes.stats.records];
    if(traces.some((rows,i)=>rows.length!==at[i]))throw Error('Unexpected game comparison length');
    return `<section class="action-record run-lab" aria-label="Compare recordings of three Unity projects" data-run-lab="${esc(JSON.stringify(traces))}">
        <div class="ar-head"><span>Player comparison</span><span>Unity 6.7 · SPECS 27</span></div>
        <div class="run-picker" role="group" aria-label="Choose a recording">
            <button type="button" data-run-tab="3" aria-pressed="true">Match 3</button>
            <button type="button" data-run-tab="0" aria-pressed="false">Brick game</button>
            <button type="button" data-run-tab="1" aria-pressed="false">Undo &amp; redo</button>
            <button type="button" data-run-tab="2" aria-pressed="false">Health bar</button>
        </div>
        <div class="run-grid">
            <div class="run-plane">
                <svg viewBox="0 0 310 227" role="img" data-run-plot aria-label="Recorded path"></svg>
                <div class="run-legend"><span>Unity player</span><span>Simulator</span></div>
            </div>
            <div class="run-side">
                <div class="run-summary"><span data-run-subtitle></span><strong data-run-title></strong></div>
                <dl>
                    <div><dt>Unity player</dt><dd data-run-player></dd></div>
                    <div><dt>Simulator</dt><dd data-run-lens></dd></div>
                    <div><dt data-run-label></dt><dd data-run-status></dd></div>
                    <div><dt data-run-key></dt><dd data-run-compare></dd></div>
                </dl>
            </div>
        </div>
        <div class="run-slider">
            <button type="button" data-run-prev aria-label="Previous observation">−</button>
            <input type="range" data-run-frame aria-label="Recorded observation" min="0" max="117" value="5">
            <button type="button" data-run-next aria-label="Next observation">+</button>
            <output aria-live="polite" data-run-count>6 / 118</output>
        </div>
        <p class="run-explainer" data-run-note></p>
    </section>`;
}
