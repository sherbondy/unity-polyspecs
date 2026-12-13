import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {castRows2D} from '../tools/compare-physics.mjs';

const shapes=['circle','box','capsule'];
export function castViewer(write){
    const fixture=JSON.parse(readFileSync('Validation/Fixtures/slides/scene.json','utf8'));
    const targets=fixture.nodes.filter(n=>n.layer===27).map(({name,p,q,shapes:[s]})=>({
        name,p,angle:Math.atan2(q[2],q[3])*360/Math.PI,size:s.size,path:s.paths?.[0],kind:s.kind
    }));
    assert.equal(targets.length,6);
    const rows=[];
    let maxDelta=-1,largest;
    // Retain the exact inputs and both sets of distances. Keep runtime object
    // references and the remainder of the Unity scene out of the public site.
    for(const {r,queries} of castRows2D()){
        const {p,direction,radius,size,angle}=r;
        const target=targets[Math.floor(rows.length/60)];
        assert(Math.abs(target.p[1]-p[1])<1.3);
        const hits=shapes.map((key,shape)=>{
            const want=r[key],got=queries[key];
            assert.equal(got?.collider?.$node.name,want?.label);
            if(!want)return null;
            assert.equal(want.label,target.name);
            const delta=Math.abs(got.distance-want.distance);
            if(delta>maxDelta){maxDelta=delta;largest={i:rows.length,shape}}
            return {unity:want.distance,portable:got.distance,center:want.center,point:want.point,normal:want.normal};
        });
        rows.push({p,direction,radius,size,angle,hits});
    }
    assert.equal(rows.length,360);
    write('reports/casts.json',JSON.stringify({targets,rows,largest}));
    return `<section class="ray-viewer panel-demo cast-lab" aria-label="Compare two-dimensional shape casts" data-cast-lab>
        <div class="mapping-top">
            <div class="mapping-ratios" role="group" aria-label="Cast shape">${['Circle','Box','Capsule'].map((name,i)=>'<button type="button" data-cast="'+i+'" aria-pressed="'+(i===2)+'">'+name+'</button>').join('')}</div>
            <label>Target <select data-target>${targets.map(({name},i)=>'<option value="'+i+'"'+(i===2?' selected':'')+'>'+name+'</option>').join('')}</select></label>
        </div>
        <svg data-plot role="img" viewBox="0 0 624 364" aria-label="Cast test chart"></svg>
        <div class="mapping-values">
            <label>Height <output data-height></output><input aria-label="Cast height" type="range" min="0" max="11" value="5" data-row></label>
            <label>Preset <output data-preset></output><input aria-label="Cast preset" type="range" min="0" max="4" value="3" data-column></label>
        </div>
        <div class="ray-info" data-stats aria-live="polite" aria-atomic="true">Loading measurements…</div>
        <div class="ray-foot"><span data-specs></span><button type="button" data-largest>Show largest difference</button></div>
    </section>`;
}
