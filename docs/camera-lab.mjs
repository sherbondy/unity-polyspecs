// Derive the viewer from the same signed reports as the release checks.
// Scene assets, captured images and Lens packages stay in the local lab.
import {readFileSync} from 'node:fs';
import {checks,views,compareCamera,verifyCamera} from '../tools/rig-evidence.mjs';
import {verifyViews} from '../tools/view-measures.mjs';
import {esc} from './design.mjs';

function sample(id,q){
    const name=q.scene.split('/').at(-1).replace(/\.unity$/,'');
    const moments=q.reference.map((row,i)=>row.views.map((a,j)=>{
        const b=q.simulator[i].views[j], {chosen,matched,errors:e}=compareCamera(a,b);
        return {
            name:a.name,unity:a.active||a.name,lens:b.active||b.name,chosen,matched,
            mm:+(1000*e.metres).toFixed(2),angle:+e.degrees.toFixed(3),
            optics:a.ortho?'Size':'FOV',value:+(a.ortho?e.size:e.fov).toFixed(4),
            clip:+e.clip.toFixed(5),aspect:+e.aspect.toFixed(5),viewport:+e.viewport.toFixed(5)
        };
    }));
    const measures=moments.flat();
    const selection=measures.filter(m=>m.chosen).length;
    const matched=measures.filter(m=>m.matched).length;
    return {name,id,selection,matched,count:measures.length,moments};
}

function continuous(shots){
    const proof=JSON.parse(readFileSync('Validation/simulator/relay.json'));
    const summary=verifyViews(proof);
    const {reference,rows}=proof.comparison;
    const series=reference.map((shot,i)=>{
        const order=shot.rows.map(r=>({views:r.enabled.map(name=>r.views.find(v=>v.name===name))}));
        const result=sample(proof.label,{scene:shot.file,reference:order,simulator:rows.filter(r=>r.index===i)});
        if(result.name!==shots[i].name||result.count!==shots[i].count)throw Error(shot.file);
        return result;
    });
    for(const field of ['selection','matched'])
        if(series.reduce((n,s)=>n+s[field],0)!==summary[field])throw Error('Check continuous '+field);
    return series;
}

const layouts=['Full screen','Side by side','Stacked','Four views','Inset','Lower depth','B only','A returns'];
const marks={R:'A',G:'B',B:'C',Y:'D'};
function dots(phase){
    return Array.from({length:32},(_,i)=>{
        const at=(3-Math.floor(i/8))*8+(i%8),color=phase[at];
        return `<span data-at="${at}" data-color="${color}">${marks[color]}</span>`;
    }).join('');
}
function pace(proof){
    const q=proof.comparison.intervals;
    const ms=q.reduce((n,t)=>n+t,0)/1000;
    const tail=q.slice().sort((a,b)=>a-b)[Math.ceil(q.length*.95)-1]/1000;
    const fps=1000*q.length/ms;
    return `<tr><th scope="row"><a href="/reports/${proof.label}.json">${proof.label==='drive'?'SplitScreenCar':'CameraMagnets'}</a></th>
        <td>${q.length}</td><td>${fps.toFixed(2)}</td><td>${tail.toFixed(2)} ms</td><td>${q.filter(v=>v>1e6/30).length}</td></tr>`;
}

export function cameraLab(){
    const data={};
    for(const key of checks){
        const p=JSON.parse(readFileSync('Validation/simulator/'+key+'.json'));
        if(key!==p.label)throw Error('Wrong scene for '+key);
        verifyCamera(p);
        data[key]=p;
    }
    const shots=views.map(key=>sample(key,data[key].comparison));
    const player=continuous(shots);
    const initial=shots.findIndex(s=>s.name==='SplitScreenCar');
    if(initial<0)throw Error('Missing SplitScreenCar');
    const tally=key=>shots.reduce((total,s)=>total+s[key],0);
    const ok=shots.filter(s=>s.matched===s.count).length;
    const count=tally('count');
    const boards=data.windows.comparison;
    const grid=(title,side)=>`<div><div class="cl-grid-title">${title}</div><div class="cl-grid" role="img" data-board="${side}">${dots(boards[side][4])}</div></div>`;
    const info=esc(JSON.stringify({shots,player,reference:boards.reference,simulator:boards.simulator}));
    return `<section class="action-record camera-lab" aria-label="Camera comparison" data-camera-lab="${info}">
        <div class="ar-head"><span>Which camera draws last?</span><span class="cl-badge">256 / 256 pixels agree</span></div>
        <div class="cl-boards">${grid('Unity','reference')}${grid('Simulator','simulator')}</div>
        <div class="cl-layouts" role="group" aria-label="Viewport layout">
            ${layouts.map((title,i)=>`<button type="button" data-layout="${i}" aria-pressed="${i===4}">${title}</button>`).join('')}
        </div>
        <div data-layout-detail aria-live="polite">Camera C covers the center of A and B. Choose Lower depth to move C behind them.</div>
        <div class="cl-scene">
            <div class="ar-head">Cinemachine <span class="cl-badge" data-cameras-ok>${ok} / ${shots.length} scenes within tolerance</span></div>
            <label>Reference <select data-cameras-source>
                <option value="shots">Editor · separate scenes</option>
                <option value="player">Player · continuous run</option>
            </select></label>
            <div class="cl-summary" data-cameras-summary>Same selection in ${tally('selection')} of ${count} views. ${tally('matched')} also meet the pose and lens limits.</div>
            <label>Scene <select data-shot>
                ${shots.map(({name,matched,count},i)=>`<option value="${i}"${i===initial?' selected':''}>${esc(name)} · ${matched}/${count}</option>`).join('')}
            </select></label>
            <div class="ar-row" role="group" aria-label="Compare at frame">
                ${[2,30,60].map((frame,i)=>`<button type="button" data-moment="${i}" aria-pressed="${i===2}">Frame ${frame}</button>`).join('')}
            </div>
            <div data-view-errors aria-live="polite"></div>
            <a data-camera-data href="/reports/${shots[initial].id}.json">Inspect the recorded values</a>
        </div>
    </section>
    <h3>Short gameplay runs</h3>
    <p>The table measures elapsed Simulator time with controls active. A frame taking more than 33.33 ms misses the 30 fps budget. These short runs do not measure sustained performance on SPECS.</p>
    <div class="table-wrap" role="region" tabindex="0" aria-label="Gameplay frame times"><table class="cl-pace"><thead><tr><th>Scene</th><th>Intervals</th><th>Mean fps</th><th>95th percentile</th><th>Over budget</th></tr></thead>
    <tbody>${pace(data.drive)}${pace(data.magnets)}</tbody></table></div>`;
}
