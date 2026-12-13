import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const charts=[
    ['lights','Layer masks','Global and local lights, a red-channel mask and an unlit row'],
    ['normals','Normals','Four normal directions on the left beside a flat reference surface'],
    ['shadows','Shadows','Full and partial shadows, self shadows and a disabled control']
];
export function lightsDemo(copy){
    const options=[],panels=[];
    for(const [key,title,caption] of charts){
        const file=key==='lights'?'lighting':key;
        const result=JSON.parse(readFileSync('Validation/'+file+'.json','utf8'));
        const errors=result.rows.flatMap(row=>row.unity.map((x,i)=>Math.abs(x-row.simulator[i])));
        assert.equal(result.channels,errors.length);
        assert.equal(Math.max(...errors),result.maxChannelError);
        assert.equal(errors.reduce((a,b)=>a+b)/errors.length,result.meanAbsoluteChannelError);
        const paths=['unity.png','simulator.jpg'].map(name=>{
            const dest='charts/'+key+'-'+name;
            copy('Validation/Fixtures/'+key+'/'+name,dest);
            return '/'+dest;
        });
        options.push('<button type="button" data-chart="'+key+'" aria-pressed="'+(key==='lights')+'">'+title+'</button>');
        panels.push(`<div data-chapter="${key}"${key==='lights'?'':' hidden'}>
            <div class="diff-stack">
                <img fetchpriority="low" alt="Unity. ${caption}." width="768" height="512" src="${paths[0]}">
                <div class="diff-crop"><img fetchpriority="low" alt="Lens Studio. ${caption}." width="512" height="384" src="${paths[1]}"></div>
                <span class="diff-rule" aria-hidden="true"></span>
                <input type="range" min="0" max="100" value="50" aria-label="Reveal Unity on the left and Lens Studio on the right">
                <a class="diff-source" href="${paths[0]}">Unity ↗</a>
                <a class="diff-source" href="${paths[1]}">Lens Studio ↗</a>
            </div>
            <div class="diff-meta">
                <strong>${caption}</strong>
                <div><span>Mean error <b>${result.meanAbsoluteChannelError.toFixed(2)}</b></span>
                <span>Peak <b>${result.maxChannelError} / ${result.scale}</b></span>
                <a href="/reports/${file}.json">${result.samples} samples ↗</a></div>
            </div>
        </div>`);
    }
    return `<section class="light-diff" data-diff aria-label="Lighting comparisons">
        <div class="mapping-top"><div class="mapping-ratios" role="group" aria-label="Light setup">${options.join('')}</div>
        <span>Drag to compare</span></div>${panels.join('')}</section>`;
}

// Use the measured positions and colors. The overlays are a guide to where
// the two captures disagree, never synthetic replacements for the images.
export function surfaceDemo(copy){
    const charts=['forward','forward-layers'].flatMap(name=>{
        const d=JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));
        assert.equal(d.linearTransparency,name==='forward-layers');
        return d.charts.map(c=>({...c,layer:+d.linearTransparency}));
    });
    const captions=[
        ['Material instance','The renderer owns this finish. Red controls metal content and alpha controls gloss.'],
        ['Property block','The second renderer shares the starting material. A local override adds a blue emission stripe.'],
        ['Transparent','A teal surface at 45% opacity sits above a navy background. This is where the blend difference is most visible.'],
        ['Cutout','The checkerboard discards pixels below the alpha threshold. Check the edges and the dark gaps.'],
        ['Red and green','This normal map stores horizontal and vertical tilt in red and green.'],
        ['Alpha and green','This map stores horizontal tilt in alpha. Its four faces should match the previous panel.'],
        ['Generated tangent','The exported mesh had no tangent data. Compare the derived directions with Unity’s recalculation.'],
        ['Mirrored UVs','Both the texture direction and the tangent change sign on the horizontal axis.'],
        ['Occlusion','Green controls the strength of indirect illumination. Direct light remains visible.'],
        ['HDR emission','The warm stripe stays visible even when the spotlight points away.'],
        ['Albedo gloss','Smoothness comes from the alpha channel of the base texture. The material stays opaque.'],
        ['Plain finish','This control uses the same scene lights without auxiliary maps.']
    ];
    const choices=[],sections=[];
    for(const {light,patches,samples,layer,meanAbsoluteChannelError:mean,maxChannelError:max} of charts){
        assert(['directional','point','spot'].includes(light));
        assert.equal(patches.length,captions.length);
        assert.equal(samples,patches.reduce((n,row)=>n+row.samples,0));
        assert.equal(max,Math.max(...patches.map(row=>row.max)));
        let total=0;
        const label=light[0].toUpperCase()+light.slice(1);
        const [unity,lens]=['unity',layer?'layer':'simulator'].map(engine=>{
            const file=light+'-'+engine+'.png';
            if(!layer||engine!=='unity')copy('Validation/Fixtures/lit/'+file,'charts/'+file);
            return '/charts/'+file;
        });
        const metrics=[['All surfaces','Twelve materials under a '+light+' light.',samples,mean,max]];
        let dots='';
        for(const [i,p] of patches.entries()){
            const [title,tip]=captions[i];
            metrics.push([title,i===2&&layer?'The shader blends teal with the previous navy layer in linear light, then encodes the result for display.':tip,p.samples,p.mean,p.max]);
            const columns=Math.sqrt(p.samples);
            assert(Number.isInteger(columns));
            const errors=p.unity.flatMap((rgb,i)=>rgb.map((v,k)=>Math.abs(v-p.simulator[i][k])));
            assert.equal(errors.length,3*p.samples);
            const sum=errors.reduce((a,b)=>a+b,0);
            assert.equal(p.mean,sum/errors.length);
            total+=sum;
            assert.equal(Math.max(...errors),p.max);
            for(let j=0;j<p.samples;j++){
                const e=Math.max(...errors.slice(3*j,3*j+3));
                if(e<=4)continue;
                const x=384+177.6*(i%4-1.5)+164*((j%columns+.5)/columns-.5);
                const y=288+177.6*(Math.floor(i/4)-1)+164*((Math.floor(j/columns)+.5)/columns-.5);
                dots+='<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(e>10?'5.2':'3.6')+'"/>';
            }
        }
        assert.equal(mean,total/(3*samples));
        if(!layer)choices.push(`<button type="button" data-chart="${light}" aria-pressed="${light==='directional'}">${label}</button>`);
        const readings=metrics.map(([title,hint,n,avg,peak],i)=>`<div data-reading="${i}"${i?' hidden':''}>
            <strong>${title}</strong><div class="paint-note">${hint}</div>
            <span>${n} positions</span><span>Mean <b>${avg.toFixed(2)}</b></span><span>Peak <b>${peak} / 255</b></span></div>`).join('');
        sections.push(`<div data-chapter="${light}" data-layer="${layer}"${!layer&&light==='directional'?'':' hidden'}>
            <div class="diff-stack">
                <img alt="Unity Mobile URP under a ${light} light" src="${unity}" width="768" height="576" fetchpriority="low">
                <div class="diff-crop"><img alt="Lens Studio Simulator under the same ${light} light" src="${lens}" width="768" height="576" fetchpriority="low"></div>
                <svg viewBox="0 0 768 576" aria-hidden="true" class="paint-errors">${dots}</svg>
                <span class="paint-focus" aria-hidden="true" hidden></span>
                <span class="diff-rule" aria-hidden="true"></span>
                <input type="range" min="0" max="100" value="50" aria-label="Reveal Unity on the left and Lens Studio on the right">
                <a class="diff-source" href="${unity}">Unity ↗</a>
                <a class="diff-source" href="${lens}">Simulator ↗</a>
            </div>
            <div class="paint-read" aria-live="polite">${readings}</div>
        </div>`);
    }
    const list=captions.map(([title],i)=>'<option value="'+(i+1)+'">'+String(i+1).padStart(2,'0')+' · '+title+'</option>').join('');
    return `<section class="light-diff paint-demo" data-diff aria-label="Unity and Lens Studio material captures">
        <div class="mapping-top"><div class="mapping-ratios" role="group" aria-label="Light type">${choices.join('')}</div>
        <span>Drag to compare</span></div>${sections.join('')}
        <div class="paint-tools">
            <select aria-label="Inspect a material"><option value="0">All surfaces</option>${list}</select>
            <label class="blend-toggle"><input type="checkbox" data-blend> Linear transparency</label>
            <button type="button" aria-pressed="false" data-errors>Mark differences</button>
        </div>
    </section>`;
}
