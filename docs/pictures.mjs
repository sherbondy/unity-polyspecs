import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const examples=[
    ['pictures','sweep','Fill','The center fills counterclockwise to 60%. Watch the diagonal cut and the last partial tiles on the left.'],
    ['pictures','slice','Slice','The border has an empty center. The middle uses the sprite mesh. The right card samples a region with reversed U coordinates.'],
    ['pictures','tint','Tint','The center combines a tint, 80% opacity and a partial radial fill. Compare the atlas on the right with linear transparency on and off.'],
    ['canvas-masks','nested','Nest','Two overlapping masks define the green area. The cyan and red circles reuse the same stencil bit. A rectangle and a circle clip the labels below.'],
    ['canvas-masks','visible','Reveal','The cyan mask is off. The middle shows the translucent mask itself. The red mask now uses a partial radial fill.'],
    ['canvas-masks','moved','Move','The inner mask now belongs to the left group. Look for an empty center and a narrower label under the cyan circle.']
];
const sum=(array,key)=>array.reduce((v,row)=>v+row[key],0);
const format=value=>value.toLocaleString('en-US');

export function pictureDemo(copy){
    const tabs=[],views=[];
    for(const [dir,key,title,caption] of examples){
        tabs.push(`<button type="button" data-chart="${key}" aria-pressed="${key==='sweep'}">${title}</button>`);
        for(const layer of [0,1]){
            const id=dir+(layer?'-layers':'');
            const report=JSON.parse(readFileSync('Validation/'+id+'.json','utf8'));
            const row=report.charts.find(c=>c.name===key);
            const [unity,lens]=['unity',layer?'layer':'simulator'].map(view=>{
                const file=key+'-'+view+'.png',path='Validation/Fixtures/'+dir+'/'+file;
                const hash=createHash('sha256').update(readFileSync(path)).digest('hex');
                assert.equal(hash,view==='unity'?row.unitySha256:row.simulatorSha256);
                if(!layer||view!=='unity')copy(path,'charts/'+file);
                return '/charts/'+file;
            });
            const count=sum(row.regions,'pixels');
            const mean=row.regions.reduce((v,r)=>v+r.pixels*r.meanAbsoluteChannelError,0)/count;
            const peak=Math.max(...row.regions.map(r=>r.max));
            const measurements=[
                ['Shape pixels',format(count)],['Coverage gaps',sum(row.regions,'coverageDisagreements')],
                ['Mean RGB error',mean.toFixed(3)],['Peak error',peak+' / 255']
            ];
            const interval=r=>r[0]+'–'+r[1];
            const labels=row.labels?.map(r=>`<span>${r.name} <b>${interval(r.unity)}</b> / <b>${interval(r.simulator)}</b></span>`).join('');
            views.push(`<div data-chapter="${key}" data-layer="${layer}"${key==='sweep'&&!layer?'':' hidden'}>
                <div class="diff-stack">
                    <img width="768" height="576" fetchpriority="low" alt="Unity. ${caption}" src="${unity}">
                    <div class="diff-crop"><img width="768" height="576" fetchpriority="low" src="${lens}" alt="Lens Studio, ${layer?'linear':'default'} blending. ${title} test."></div>
                    <span class="diff-rule" aria-hidden="true"></span>
                    <input type="range" min="0" max="100" value="50" aria-label="Reveal Unity on the left and Lens Studio on the right">
                    <a class="diff-source" href="${unity}">Unity ↗</a>
                    <a class="diff-source" href="${lens}">Lens Studio ↗</a>
                </div>
                <div class="picture-result">
                    <div class="paint-note">${caption}</div>
                    <dl>${measurements.map(([metric,value])=>`<div><dt>${metric}</dt><dd>${value}</dd></div>`).join('')}</dl>
                    ${labels?`<div class="picture-labels"><span>Text edges, Unity / Lens</span>${labels}</div>`:''}
                    <div class="picture-links">
                        <a href="/reports/${id}.json">Pixel measurements ↗</a>
                        <a href="/reports/${id}-simulator.json">Simulator log ↗</a>
                    </div>
                </div>
            </div>`);
        }
    }
    return `<section class="light-diff picture-demo" data-diff aria-label="Unity UI and Lens Studio comparisons">
        <div class="mapping-top">
            <div class="mapping-ratios" role="group" aria-label="UI example">${tabs.join('')}</div>
            <label class="blend-toggle"><input type="checkbox" data-blend> Linear transparency</label>
        </div>
        <div aria-live="polite">${views.join('')}</div>
    </section>`;
}
