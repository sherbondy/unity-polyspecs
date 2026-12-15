import {esc,icon} from './design.mjs';
import {bytes,format,table} from './render.mjs';

const repo='https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/';
const units=(count,singular)=>format(count)+' '+singular+(count===1?'':'s');
const amount=v=>v===0?'0':v<.001?'<0.001':String(Number(v.toFixed(3)));
const outcome=row=>row.blocked?'blocked':row.matched?'matched':'different';
const label={matched:'Matched',different:'Difference',blocked:'Build blocked'};
function issues(codes,errors){
    const list=Object.entries(codes).map(([key,n])=>`<a href="/diagnostics/#${key}">${key}</a>${n>1?' × '+format(n):''}`);
    return list.length?`<div class="trial-codes">${errors?'Build errors':'Build notes'} · ${list.join(' · ')}</div>`:'';
}
function result(row){
    if(row.blocked)return `<div class="trial-detail"><div>Analysis stopped before signing. No frames were measured.</div>${issues(row.blocked,true)}</div>`;
    const p=row.positions,m=row.meshes;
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
        <dt>Methods / signed size</dt><dd>${format(row.methods)} / ${bytes(row.bytes)}</dd>
    </dl>`;
    const frames=row.frames.map(f=>`<div class="trial-frame"><span>${f.frame}</span><span>${f.differences}</span>${m?'<span>'+f.surfaces+'</span>':''}</div>`).join('');
    return `<div class="trial-detail">
        <div class="trial-samples"><div><span>Frame</span><span>Pose gaps</span>${m?'<span>Mesh gaps</span>':''}</div>${frames}</div>
        ${info}
        ${issues(row.diagnostics,false)}
        <a href="${repo}source-${row.id}.json">View Simulator report ${icon('arrow')}</a>
    </div>`;
}
function renderRow(row){
    const status=outcome(row);
    const frames=row.frames?.map(f=>`<i class="${f.differences||f.surfaces?'difference':''}"></i>`).join('')||'';
    return `<details class="trial" id="sample-${row.id}" data-library="${esc(row.library)}" data-result="${status}">
        <summary>${icon('arrow')}<span class="trial-name">${esc(row.name)}<small>${esc(row.library)}${row.blocked?'':row.meshes?' · Motion and mesh':' · Motion'}</small></span>
        <span class="trial-spark" aria-hidden="true">${frames}</span><span class="trial-outcome">${label[status]}</span></summary>
        ${result(row)}
    </details>`;
}
export function packageResults(data){
    const {groups,rows,totals}=data;
    const counters=groups.map(g=>`<div><span>${esc(g.library)}</span><span>${g.matched} / ${g.total}</span></div>`).join('');
    const options=groups.map(g=>`<option>${esc(g.library)}</option>`).join('');
    const list=[...rows].sort((a,b)=>a.library.localeCompare(b.library)||a.name.localeCompare(b.name,'en',{numeric:true}));
    return `<section class="trial-browser" data-trials aria-label="Original scene results">
        <div class="trial-balance"><div><strong>${totals.percent}%</strong><span>${totals.matched} of ${totals.total} scenes matched</span></div>
            <div class="trial-groups">${counters}</div></div>
        <div class="trial-explain">${totals.ran} ran in Simulator · ${totals.ran-totals.matched} differed · ${totals.blocked} blocked during export</div>
        <form class="trial-filter" hidden>
            <label>Scene<input name="q" type="search" autocomplete="off" placeholder="Find a scene"></label>
            <label>Package<select name="library"><option value="">All packages</option>${options}</select></label>
            <label>Result<select name="result"><option value="">All results</option><option value="matched">Matched</option><option value="different">Difference</option><option value="blocked">Build blocked</option></select></label>
        </form>
        <div class="trial-key"><span role="status">${units(rows.length,'scene')}</span><span>Frames 1 · 15 · 30 · 45 · 60</span><button type="button" data-clear hidden>Clear filters</button></div>
        <div class="trial-rows" tabindex="0" role="region" aria-label="Scene comparisons">${list.map(renderRow).join('')}
            <div data-empty hidden>No scenes match these filters. Try a different package or search.</div>
        </div>
    </section>`;
}
export function references(api){
    const rows=Object.entries(api.platformDependencies).map(([name,r])=>[
        esc(name),format(r.referencedByLibrary),format(r.alsoInClients),format(r.alsoInScenes),format(r.outsideBoth)
    ]);
    return table(['Library','Dependencies','In clients','In scenes','In neither'],rows);
}
export function trialNote(data){
    const t=data.totals;
    return `<p class="trial-lead">In <a href="/packages/#compare-the-scenes">${data.version} package tests</a>, <strong>${t.matched} of ${t.total} scenes (${t.percent}%)</strong> matched the measured Unity behavior. ${t.ran-t.matched} had differences and ${t.blocked} stopped at export. The scene survey has its own denominator.</p>`;
}
