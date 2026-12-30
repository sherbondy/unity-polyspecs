import {readFileSync} from 'node:fs';
import {esc} from './design.mjs';

const count=n=>n.toLocaleString('en-US');
const ratio=(n,d)=>(100*n/d).toFixed(1)+'%';
const sum=rows=>rows.reduce((a,r)=>({methods:a.methods+r.methods,compiled:a.compiled+r.compiled,
    observed:a.observed+r.observed}),{methods:0,compiled:0,observed:0});

export function enginePage(page,index,kit,numbers){
    const {modules,programs}=JSON.parse(readFileSync('Validation/bindings67.json'));
    const library=Object.keys(JSON.parse(readFileSync('Validation/unity67-library/declarations.json')).packages);
    const rows=Object.entries(modules).map(([name,counts])=>[name.slice(12,-6),counts]);
    const totals=sum(Object.values(modules));
    const list=rows.map(([name,r])=>{
        const url='/engine/?module='+name;
        index(name+' Module','Unity 6.7',url,'UnityEngine.'+name+'Module');
        return `<a class="ea-module" href="${url}" data-module="${name}">
            <span>${esc(name)}</span>
            <span aria-hidden="true" class="ea-bar"><i style="width:${r.observed/r.methods*100}%"></i><b style="width:${(r.compiled-r.observed)/r.methods*100}%"></b></span>
            <span>${count(r.observed)} / ${count(r.methods)}</span><span>${ratio(r.observed,r.methods)}</span>
        </a>`;
    }).join('');
    const title='Unity engine API coverage';
    const description='Find an overload, see where it ran in the Simulator and open its Unity 6.7 reference.';
    const n=Object.keys(programs).length;
    page('/engine/',title,description,'Reference',`<h1>${title}</h1>
    <p>${description}</p>
    <section class="ea" aria-label="Unity 6.7 player methods" data-measurements="${esc(JSON.stringify(numbers))}" data-engine="${esc(kit.version)}" data-library="${esc(library.join(' '))}">
        <div class="ea-head">
            <div class="ea-version"><span>Unity 6000.7.1f1</span> <span>PolySpecs ${esc(kit.version)}</span> <span>${count(n)} replays</span></div>
            <div class="ea-stats">${[
                ['Observed',totals.observed,'ran'],['Compiled only',totals.compiled-totals.observed,'built'],
                ['No evidence',totals.methods-totals.compiled,'none']].map(([label,num,state])=>
                `<div class="ea-${state}"><small><i></i>${label}</small><strong>${count(num)}</strong></div>`).join('')}
            </div>
            <div class="ea-bar" aria-hidden="true"><i style="width:${totals.observed*100/totals.methods}%"></i><b style="width:${(totals.compiled-totals.observed)*100/totals.methods}%"></b></div>
            <div class="ea-meta">${ratio(totals.observed,totals.methods)} of ${count(totals.methods)} methods ran at least once. <a href="#interpret-a-result">What does that prove?</a></div>
        </div>
        <div class="ea-build" aria-label="Local comparison" role="region" hidden>
            <div class="ea-file">
                <div><strong>Compare your build</strong>
                    <p>Open a Unity 6.7 <code>report.json</code>. The file stays in this tab.</p>
                </div>
                <input type="file" accept=".json,application/json" hidden aria-label="PolySpecs build report">
                <button type="button" class="ea-open">Open report</button>
                <button type="button" class="ea-remove" hidden>Remove</button>
            </div>
            <div role="status" class="ea-notice"></div>
            <div class="ea-filters" hidden>
                <div role="group" aria-label="Your build">
                    <button type="button" data-outcome="">All methods <b></b></button>
                    <button type="button" data-outcome="match">Same path ran <b></b></button>
                    <button type="button" data-outcome="test">Needs a test <b></b></button>
                    <button type="button" data-outcome="inspect">Check report <b></b></button>
                </div>
                <p class="ea-help"></p>
                <p class="ea-outside"></p>
            </div>
        </div>
        <form class="ea-controls" name="engine" role="search" aria-label="Search engine methods" hidden>
            <input aria-label="Type, method or signature" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="Try Camera.Render or PhysicsWorld">
            <div>
                <select name="module" aria-label="Module"><option value="">All ${rows.length} modules</option>${rows.map(([name])=>`<option>${name}</option>`).join('')}</select>
                <select name="state" aria-label="Evidence"><option value="">All evidence</option><option value="ran">Observed</option><option value="built">Compiled only</option><option value="none">No evidence</option></select>
                <button type="reset">Clear</button>
            </div>
        </form>
        <div class="ea-summary" role="status">${rows.length} modules</div>
        <div class="ea-list">
            <div class="ea-module"><span>Module</span><span></span><span>Observed / total</span><span>Share</span></div>${list}
        </div>
        <div class="ea-results" hidden></div>
        <noscript><p>Enable JavaScript to filter methods or download the method inventory below.</p></noscript>
    </section>
    <h2>Interpret a result</h2>
    <p>For <a href="/numerics/">numeric methods</a>, choose <strong>Compare inputs</strong> to inspect recorded Unity and Lens values. Try <a href="/engine/?q=Vector3.Slerp">Vector3.Slerp</a> or <a href="/engine/?q=math.normalize">math.normalize</a>.</p>
    <p>Choose <strong>Open report</strong> and select <code>report.json</code> from your Lens export. The browser matches exact Unity 6.7 overloads and keeps your file and filters local. <strong>Needs a test</strong> lists compiled calls without a public replay on the same path. <strong>Check report</strong> lists calls that lack a compiled path in this build. Read the issues in the report, then <a href="/usage/#record-calls-in-a-running-lens">record your own build</a>.</p>
    <p>These results combine signed replays across SDK releases. Each replay identifies the Unity version and the package hash.</p>
    <p><strong>Observed</strong> means a signed Simulator replay reached a bound call site or entered a translated C# method. Open a replay to inspect its measurements. Reaching a call does not prove the result was correct for every input.</p>
    <p><strong>Compiled only</strong> means the build included that declaration and none of the recorded runs reached it. <strong>No evidence</strong> means these builds did not include it. Test your own project before drawing conclusions about support.</p>
    <p>The denominator covers the public method declarations in ${rows.length} UnityEngine player modules on macOS. Overloads and property accessors count separately. A method with two implementation paths counts once. Fields, individual generic specializations and separately installed packages are outside this count.</p>
    <p>Use <a href="/bindings/">standalone Unity bindings</a> to look up supported calls by namespace and <a href="/usage/">API usage</a> for demand across sample projects. The <a href="/benchmark/">release benchmark</a> tracks complete scenarios.</p>
    <h2>Inspect the evidence</h2>
    <p>Open the <a href="/reports/engine-api67.json">method inventory</a> and <a href="/reports/bindings67.json">module totals</a>. Each row starts with the exact method signature. On compiled rows, the next two numbers select a replay and bit for the binding. The last two describe the managed body. Replay numbers start at one in <code>programs</code>. Zero means that path is absent. Bit −1 means compiled only.</p>
    <p>For an observed method, decode the replay’s <code>usage.bits</code> as Base64. Read bit zero from the low bit of the first byte. The first <code>usage.slots</code> bits describe call sites, followed by method bodies. The linked example shows one hit for each observed path.</p>`,true);
}
