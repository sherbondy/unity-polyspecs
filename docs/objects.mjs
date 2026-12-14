// The diagram is derived by running the published local C# fixture at build
// time. Refuse to publish it if any frame differs from Unity Play Mode.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {icon,esc} from './design.mjs';

const steps=[
    ['Clone','Two scripts, one hierarchy','The clone keeps both components. Its first script has its own array. Editing that array leaves the source at 22. The private cache starts at 9.'],
    ['Remove scripts','Keep the siblings','Destroy removes B on the source by this boundary. DestroyImmediate has already removed A on the clone. Both GameObjects and both children remain.'],
    ['Remove source','Only the clone remains','The original hierarchy is gone. The second component and the child on the clone continue to run.'],
    ['Clean up','Return to the starting scene','The probe removes the clone and its child, the required component test object and the remaining runtime asset. The camera and factory remain.']
];
const status=s=>s.$dead?'Removed':s.$running?'Enabled':'Disabled';
function branch(name,owner,a,b,child){
    return `<div class="life-branch${owner.dead?' gone':''}">
        <div>${icon('cube')}<strong>${esc(name)}</strong><small>${owner.dead?'Removed':'Active'}</small></div>
        ${[['Token A',a],['Token B',b],['Child',child]].map(([label,item])=>`<div class="life-entry${item.$dead?' gone':''}"><span>${label}</span><small>${status(item)}</small></div>`).join('')}
    </div>`;
}
function values(a,b){
    const fields=[['value',s=>s.value],['items[0]',s=>s.items[0]],['transient',s=>s.transient],['cache',s=>s.cache]];
    return `<div class="life-values"><span>Token A</span><span>Source</span><span>Clone</span>
        ${fields.map(([name,get])=>`<span>${name}</span>${[a,b].map(s=>`<span>${s.$dead?'—':get(s)}</span>`).join('')}`).join('')}
        </div>`;
}
export function objectReplay(){
    const dir='../Validation/Fixtures/spawn';
    const {offsets,values:trace}=JSON.parse(readFileSync(new URL(dir+'/reference.json',import.meta.url)));
    const {state,tick,script}=play(dir),p=script('SpawnProbe');
    let child;
    const frames=steps.map(([,title,caption],i)=>{
        tick();
        if(i===0)child=state.childNodes(p.clone.$node)[0].scripts[0];
        assert.equal(p.used,offsets[i]);
        assert.deepEqual(Array.from(p.values).slice(0,p.used),trace.slice(0,p.used));
        return `<section class="life-frame frame-${i}" id="object-frame-${i}" aria-label="Frame ${i+1}">
            <div class="life-log"><small>After LateUpdate · ${i+1} / 4</small><small>${p.used} / ${trace.length} values checked</small></div>
            <div class="life-branches">${branch('Source',p.source.$node,p.first,p.second,p.child)}
                ${branch('Clone',p.clone.$node,p.other,p.clone,child)}</div>
            ${values(p.first,p.other)}
            <strong>${esc(title)}</strong><p>${esc(caption)}</p>
        </section>`;
    });
    assert.equal(state.nodes.length,2);
    return `<fieldset class="life"><legend>Compare frames</legend>
        ${steps.map(([label],i)=>`<input type="radio" id="object-step-${i}" name="object-frame" aria-controls="object-frame-${i}" ${i===0?'checked':''}><label for="object-step-${i}">${label}</label>`).join('')}
        ${frames.join('')}</fieldset>`;
}
