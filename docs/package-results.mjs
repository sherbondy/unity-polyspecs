import {esc,icon} from './design.mjs';
import {bytes,format,table} from './render.mjs';

const repo='https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/unity67-library/simulator/';
const amount=v=>v===0?'0':v<.001?'<0.001':String(Number(v.toFixed(3)));
const outcome=row=>row.blocked?'blocked':row.unavailable?'unavailable':row.matched?'matched':'different';
const label={matched:'Matched',different:'Difference',blocked:'Build blocked',unavailable:'No reference'};
function issues(codes,errors){
    const list=Object.entries(codes).map(([key,n])=>`<a href="/diagnostics/#${key}">${key}</a>${n>1?' × '+format(n):''}`);
    return list.length?`<div class="trial-codes">${errors?'Build errors':'Build notes'} · ${list.join(' · ')}</div>`:'';
}
function result(row,player){
    const compare=`<a href="#${player?'':'player-'}sample-${row.id}" data-other-run>${player?'See Play Mode':'See standalone player'} ${icon('arrow')}</a>`;
    if(row.unavailable)return `<div class="trial-detail">${esc(row.unavailable)} ${compare}</div>`;
    if(row.blocked)return `<div class="trial-detail"><div>Analysis stopped before signing. No frames were measured.</div>${issues(row.blocked,true)}${compare}</div>`;
    const p=row.positions,m=row.meshes,x=row.executed;
    const info=`<dl>
        <dt>Object poses within tolerance</dt><dd>${format(p.within)} / ${format(p.compared)}</dd>
        <dt>Unpaired Unity / Lens objects</dt><dd>${format(p.unmatchedUnity)} / ${format(p.unmatchedLens)}</dd>
        <dt>Peak position difference</dt><dd>${esc(amount(p.maxPosition*1000))} mm</dd>
        <dt>Peak rotation difference</dt><dd>${esc(amount(p.maxDegrees))}°</dd>
        <dt>Peak scale difference</dt><dd>${esc(amount(p.maxScale))}</dd>
        ${m?`<dt>Identical / paired meshes</dt><dd>${format(m.exact)} / ${format(m.compared)}</dd>
        <dt>Unpaired Unity / Lens meshes</dt><dd>${format(m.unity-m.compared)} / ${format(m.lens-m.compared)}</dd>
        <dt>Unity / Lens mesh samples</dt><dd>${format(m.unity)} / ${format(m.lens)}</dd>
        <dt>Position / UV matches</dt><dd>${format(m.position)} / ${format(m.uv)}</dd>
        <dt>Color / index matches</dt><dd>${format(m.color)} / ${format(m.topology)}</dd>`:''}
        <dt>Methods entered / compiled</dt><dd>${format(x.entered)} / ${format(row.methods)}</dd>
        <dt>Call and field sites reached / tracked</dt><dd>${format(x.reached)} / ${format(x.sites)}</dd>
        <dt>Signed Lens</dt><dd>${bytes(row.bytes)}</dd>
    </dl>`;
    const frames=row.frames.map(f=>`<div class="trial-frame"><span>${f.frame}</span><span>${f.differences}</span>${m?'<span>'+f.surfaces+'</span>':''}</div>`).join('');
    return `<div class="trial-detail">
        <div class="trial-samples"><div><span>Frame</span><span>Pose gaps</span>${m?'<span>Mesh gaps</span>':''}</div>${frames}</div>
        ${info}
        ${row.pipeline?`<div class="trial-codes">${esc(row.pipeline)} ${esc(row.pipelineVersion)} · ${format(row.pipelineComponents)} pipeline components loaded in Unity. ${row.diagnostics.PS103?'The Lens uses simplified shading. This comparison excludes lighting and pixels.':''}</div>`:''}
        ${issues(row.diagnostics,false)}
        <div class="trial-links">${compare}
            <a href="${repo}${player?'render':'source'}-${row.id}.json">View Simulator report ${icon('arrow')}</a>
        </div>
    </div>`;
}
function renderRow(row,player){
    const status=outcome(row);
    const frames=row.frames?.map(f=>`<i class="${f.differences||f.surfaces?'difference':''}"></i>`).join('')||'';
    return `<details class="trial" id="${player?'player-':''}sample-${row.id}" data-scene="${row.id}" data-library="${esc(row.library)}" data-result="${status}">
        <summary>${icon('arrow')}<span class="trial-name">${esc(row.name)}<small>${esc(row.library)}${!row.frames?'':row.meshes?' · Motion and mesh':' · Motion'}</small></span>
        <span class="trial-spark" aria-hidden="true">${frames}</span><span class="trial-outcome">${label[status]}</span></summary>
        ${result(row,player)}
    </details>`;
}

function runner({groups,rows,totals},player){
    const id=player?'player':'play';
    const title=player?'Standalone Player · macOS Metal':'Editor · Play Mode';
    const counters=groups.map(g=>`<div><span>${esc(g.library)}</span><span>${g.matched} / ${g.total}</span></div>`).join('');
    const list=[...rows].sort((a,b)=>a.library.localeCompare(b.library)||a.name.localeCompare(b.name,'en',{numeric:true}));
    const heading=`<div class="trial-reference" data-reference="${id}">
        <div class="trial-environment">${title}</div>
        <div class="trial-balance"><div><strong>${totals.percent}%</strong><span>${totals.matched} of ${totals.total} scenes matched</span></div>
            <div class="trial-groups">${counters}</div></div>
        <div class="trial-explain">${totals.ran} compared · ${totals.ran-totals.matched} differed · ${totals.blocked} blocked at export${totals.unavailable?' · '+totals.unavailable+' without a Unity build':''}</div>
    </div>`;
    const results=`<div class="trial-rows" data-reference="${id}" tabindex="0" role="region" aria-label="${title} comparisons">
        ${list.map(r=>renderRow(r,player)).join('')}
        <div data-empty hidden>No scenes match these filters. Try a different package or search.</div>
    </div>`;
    return {heading,results};
}
function extraResults(data){
    return data.player.supplement.map(player=>{
        const editor=data.editor.supplement.find(row=>row.id===player.id);
        const rows=[player,editor].map((r,i)=>[
            `<a href="${repo}${i?'source':'render'}-${r.id}.json">${i?'Play Mode':'Metal player'}</a>`,
            label[outcome(r)],format(r.positions.within)+' / '+format(r.positions.compared),
            format(r.executed.reached)+' / '+format(r.executed.sites),bytes(r.bytes)
        ]);
        return `<p><strong>${esc(player.library)} · ${esc(player.name)}</strong> is an additional comparison outside the ${format(data.editor.totals.total)} scenes above. Both builds use the same original scene with ${esc(player.pipeline)} ${esc(player.pipelineVersion)} in Unity. The Lens simplifies the shaders. The test measures motion only.</p>`+
            table(['Reference','Result','Poses within tolerance','Sites reached','Signed Lens'],rows);
    }).join('');
}

export function packageResults(data){
    const player=runner(data.player,true),play=runner(data.editor,false);
    const options=data.editor.groups.map(g=>`<option>${esc(g.library)}</option>`).join('');
    return `<section class="trial-browser" data-trials aria-label="Original scene results">
        <fieldset class="trial-switch" hidden><legend>Unity reference</legend>
            <label><input type="radio" name="runner" value="player" checked>Standalone Player</label>
            <label><input type="radio" name="runner" value="play">Play Mode</label>
        </fieldset>
        ${player.heading}
        <div data-trial-filters hidden>
            <form class="trial-filter">
                <label>Scene<input name="q" type="search" autocomplete="off" placeholder="Find a scene"></label>
                <label>Package<select name="library"><option value="">All packages</option>${options}</select></label>
                <label>Result<select name="result"><option value="">All results</option><option value="matched">Matched</option><option value="different">Difference</option><option value="blocked">Build blocked</option><option value="unavailable">No reference</option></select></label>
            </form>
            <div class="trial-key"><span role="status"></span><span>Frames 1 · 15 · 30 · 45 · 60</span><button type="button" data-clear hidden>Clear filters</button></div>
        </div>
        ${player.results}${play.heading}${play.results}
    </section>${extraResults(data)}`;
}

const tasks={
    Flight:'Move, scale, rotate, punch and shake UI Toolkit elements',
    Async:'Frame waits, cancellation, parallel waits and two HTTPS outcomes',
    AsyncFlow:'Conversions between Task and UniTask, faults and cancellation',
    Batch:'Task factories, continuations and completion ordering',
    Buffers:'Buffers, spans, generic types and reflection',
    Catalog:'Async joins, groups, lookups and rolling windows',
    Channels:'Two to fifteen reactive inputs with two subscribers',
    Dispatch:'Scheduler changes and synchronization contexts',
    Pipeline:'Jobs, GPU readback and async continuations',
    Signals:'Events, subscriptions and cancellation on destruction',
    Streams:'Filtering, mapping and cancelling async sequences',
    Widgets:'Runtime uGUI controls and async event listeners',
    Timeline:'Sequence playback, manual updates and callbacks',
    Curves:'Layout tweens and asynchronous waits',
    Hops:'Kinematic 2D movement, jumps and paths',
    Prism:'Camera, material, sprite and canvas values',
    Ribbons:'Trails, lighting, curves and line geometry',
    Ticker:'Rich text, unsigned scores and mixer parameters',
    Detail:'VRIK visibility, distance and detail levels',
    Gait:'Leg solver poses and offsets',
    Reach:'FABRIK and CCD targets, rotations and reach',
    Badges:'Sprite, text and material changes',
    Numbers:'World and UI number prefabs, motion, opacity and reuse',
    Focus:'Dropdown selection, dismissal and input field edits',
    Atlas:'Font creation, four to six pages, world and canvas meshes',
    Letter:'Preferred sizes, vertex animation and two text images',
    Panels:'Runtime creation and updates of TMP controls'
};
const taskNames=new Map(Object.keys(tasks).map(key=>[key.toLowerCase(),key]));
export function clients(data){
    const byLibrary=new Map();
    for(const row of data.clients){
        const name=taskNames.get(row.id);
        if(!name||!row.receipt||name!==row.name)throw Error('Unknown or unverified package test');
        if(!byLibrary.has(row.library))byLibrary.set(row.library,[]);
        byLibrary.get(row.library).push({...row,name});
    }
    const checks=data.clients.reduce((s,t)=>s+t.checks,0);
    const values=data.clients.reduce((s,t)=>s+t.count,0);
    const source=repo.replace('/unity67-library/simulator/','/Packages/Runtime/');
    const tests=[...byLibrary].sort(([a],[b])=>a.localeCompare(b)).map(([label,items])=>{
        const rows=items.sort((a,b)=>a.name.localeCompare(b.name)).map(r=>[
            `<a href="${source}${r.name}Trial.cs">${r.name}</a><br>${esc(tasks[r.name])}`,
            `${format(r.metrics.dependencyEntered)} / ${format(r.dependencyMethods)}`,
            format(r.checks),format(r.count),`<a href="/reports/pkg-${r.id}.json" aria-label="${r.name} Simulator report">${bytes(r.bytes)}</a>`]);
        return `<details class="trial-client"><summary>${esc(label)} <span>${items.length} tests</span></summary>
            ${table(['Client and exercise','Entered / built','Checks','Values','Lens'],rows)}</details>`;
    });
    return `<div class="trial-clients"><p>${data.clients.length} clients · ${format(checks)} checks · ${format(values)} recorded values</p>${tests.join('')}</div>`;
}

export function references(api){
    const rows=[...Object.entries(api.platformDependencies),['Distinct dependencies',api.unique]].map(([name,r])=>[
        esc(name),format(r.declarations),format(r.compiled),format(r.clients),
        format(r.scenes),format(r.observed),format(r.unseen)
    ]);
    return table(['Library','Required','Compiled','Clients','Scenes','Observed','Unseen'],rows);
}
export function trialNote(data){
    const p=data.player.totals,t=data.editor.totals;
    return `<p class="trial-lead">The <a href="/packages/#compare-the-scenes">Unity ${esc(data.unity)} scene survey</a> compares two Unity references. <strong>${p.matched} of ${p.total} scenes (${p.percent}%)</strong> matched the standalone player. <strong>${t.matched} of ${t.total} scenes (${t.percent}%)</strong> matched Play Mode. Both counts keep unmeasured scenes in the denominator. These results measure motion and selected meshes separately from the release score.</p>`;
}
