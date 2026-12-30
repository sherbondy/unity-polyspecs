import {dependencyStats} from './web/dependency-index.js';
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

export function references(api,index){
    const labels=[...index.packages,'Distinct dependencies'];
    const rows=labels.map((name,i)=>{
        const installed=i===index.packages.length?api.unique:api.platformDependencies[name];
        const entries=installed===api.unique?index.entries:index.entries.filter(r=>r[1].includes(i));
        const s=dependencyStats(entries,api.packages);
        if(s.required!==installed.declarations || s.calls!==installed.observed || s.built<installed.compiled ||
            s.original>s.calls || s.original>s.total || s.total>s.built)
            throw Error('Inconsistent package coverage for '+name);
        return [esc(name), ...[s.required,s.built,s.original,s.total,s.unseen].map(format)];
    });
    const details=labels.map(name=>{
        const s=name==='Distinct dependencies'?api.unique:api.platformDependencies[name];
        return [esc(name),...[s.compiled,s.clients,s.scenes,s.observed].map(format)];
    });
    return table(['Library','Required','Compiled','Package runs','All runs','Unseen'],rows)+
        '<details class="dependency-survey"><summary>Calls in installed packages and original scenes</summary>'+
        '<p>The installed-package survey also counts attempts that dispatch to another method. An abstract getter can receive a call even when only its override runs. These columns count each signature once within their group.</p>'+
        table(['Library','Compiled','Test clients','Scenes','Either'],details)+'</details>';
}

export function dependencyLookup(api,index,links,version){
    const select=index.packages.map(s=>`<option>${esc(s)}</option>`).join('');
    const docs={};
    for(const [key] of index.entries){
        const [owner,signature]=key.split('::');
        const target=links[owner];
        if(!target)continue;
        const member=signature.split(/[(#]/,1)[0].replace(/^(get|set|add|remove)_/,'');
        const suffix=target[1][member];
        if(!Object.hasOwn(docs,owner))docs[owner]=[target[0],{}];
        if(suffix)docs[owner][1][member]=/^[.-]/.test(suffix)?target[0]+suffix:suffix;
    }
    const pack=data=>esc(JSON.stringify(data));
    return `<div class="trial-browser dependency-browser" data-dependency="${esc(version)}" data-installed="${pack(Object.keys(api.packages))}" data-doc-links="${pack(docs)}" data-total="${index.entries.length}">
        <form hidden>
            <div class="trial-filter">
                <label>Method or field<input type="search" name="member" autocomplete="off" placeholder="Try Transform.position" maxlength="240" spellcheck="false"></label>
                <label>Required by<select name="package"><option value="">All libraries</option>${select}</select></label>
                <label>Evidence<select name="evidence">
                    <option value="">All evidence</option><option value="installed">Package runs</option><option value="other">Other runs only</option>
                    <option value="unseen">All unseen</option><option value="invoked">Call only</option><option value="built">Compiled only</option><option value="missing">No build</option>
                </select></label>
            </div>
            <div class="trial-key"><span role="status"></span><button type="button" data-clear>Clear filters</button></div>
            <div data-results></div>
            <div class="dependency-pages">
                <button type="button" data-prev>Previous</button><span data-range></span><button type="button" data-next>Next</button>
            </div>
        </form>
        <div data-load role="status"></div>
        <p class="dependency-source"><a href="/reports/package-api67.json" download>Download the signature index</a> · ${format(index.entries.length)} declarations</p>
    </div>`;
}
export function trialNote(data){
    const p=data.player.totals,t=data.editor.totals;
    return `<p class="trial-lead">The <a href="/packages/#compare-the-scenes">Unity ${esc(data.unity)} scene survey</a> compares two Unity references. <strong>${p.matched} of ${p.total} scenes (${p.percent}%)</strong> matched the standalone player. <strong>${t.matched} of ${t.total} scenes (${t.percent}%)</strong> matched Play Mode. Both counts keep unmeasured scenes in the denominator. These results measure motion and selected meshes separately from the release score.</p>`;
}
