import {esc,icon} from './design.mjs';
import {format} from './render.mjs';

const ratio=(n,total)=>(n*100/total).toFixed(1)+'%';
const repository='https://github.com/sherbondy/unity-polyspecs/blob/';
export function scoreboard(data){
    const {version,scope,releases,total,groups,priorities}=data;
    const ordered=Object.keys(releases).reverse(),row=releases[version];
    const selected=({id})=>row.passed.includes(id);
    const options=ordered.map(v=>`<option value="${v}">v${v}${v===version?' · Latest':''}</option>`).join('');
    const sections=Object.entries(groups).map(([title,cases])=>{
        const n=cases.filter(selected).length;
        const list=cases.map(item=>{
            // A pending scenario can name a future receipt. Only generate links
            // for visible evidence, including releases selectable in the page.
            const linked=item.id==='box'||ordered.some(v=>releases[v].passed.includes(item.id));
            const refs=(linked?item.reports:[]).map(file=>`<a data-report="${file}" href="${repository}main/Validation/${file}.json">${esc(file.split('/').at(-1))}</a>`);
            return `<li id="check-${item.id}" tabindex="-1" data-case="${item.id}" data-met="${selected(item)}">
                <span>${selected(item)?'Met':'Open'}</span>
                <div>${esc(item.name)}<div class="case-links" ${selected(item)||item.id==='box'?'':'hidden'}>${refs.join(' ')}</div></div>
            </li>`;
        }).join('');
        return `<details class="parity-area"><summary>${icon('arrow')}<span>${esc(title)}</span>
            <span class="parity-dots" aria-hidden="true">${cases.map(c=>`<i class="${selected(c)?'met':''}"></i>`).join('')}</span>
            <span data-ratio>${n}/${cases.length}</span></summary><ul>${list}</ul></details>`;
    });
    const count=(n,total)=>format(n)+' / '+format(total);
    const targets=Object.entries(priorities[version]).map(([key,name])=>`<a href="#check-${key}">${esc(name)}</a>`);
    return `<div class="parity" data-parity>
        <div class="parity-head">
            <div class="parity-line"><label for="benchmark-release">Parity v1</label><select id="benchmark-release">${options}</select></div>
            <div role="status" class="parity-total"><strong data-score>${row.score}%</strong><span data-passes>${row.passed.length} of ${total} checks met</span></div>
            <div class="parity-meter" aria-hidden="true">${Array.from({length:total},(_,i)=>`<i class="${i<row.passed.length?'met':''}"></i>`).join('')}</div>
            <div class="parity-line"><span data-delta></span><a data-release-link href="/archive/#v-${version.replaceAll('.','-')}">Release files ${icon('arrow')}</a></div>
            <div class="parity-focus" ${targets.length?'':'hidden'}><strong>Top priorities</strong> <span data-priorities>${targets.join(' · ')}</span></div>
        </div>
        <div class="parity-caption">Expand an area for evidence. <button type="button" aria-pressed="false" data-gaps hidden>Open checks only</button></div>
        ${sections.join('')}
        <div class="parity-static"><a href="#api-coverage">API names in the survey</a> · Excluded from score
            <dl>
                <div><dt>Distinct names</dt><dd data-names>${ratio(row.names,scope.names)}</dd><dd data-name-count>${count(row.names,scope.names)}</dd></div>
                <div><dt>Recorded uses</dt><dd data-sites>${ratio(row.sites,scope.sites)}</dd><dd data-site-count>${count(row.sites,scope.sites)}</dd></div>
            </dl>
        </div>
        <script type="application/json" data-results>${JSON.stringify({version,scope,releases,total,priorities}).replaceAll('<','\\u003c')}</script>
    </div>`;
}
