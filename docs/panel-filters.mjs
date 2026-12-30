import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from '../tools/probe-comparisons.mjs';

// Each capture traverses the same irregular grid, starting near the top
// left of a 128 × 80 render texture. Store only measured points. A browser
// doesn't need Unity's float buffer or an interpolation of the missing pixels.
export function grid(source){
    function axis(name,max){
        const body=source.match(new RegExp('int\\[\\] '+name+'=\\{([0-9,]+)\\}'));
        assert(body,'Check '+name+' in the panel readback');
        const a=body[1].split(',').map(Number);
        assert(a.every((x,i)=>x>=0&&x<max&&(!i||x>a[i-1])));
        return a;
    }
    assert(source.includes('pixels[(79-y)*128+x]'));
    return {columns:axis('columns',128),lines:axis('lines',80)};
}

export function swatches(summary,values,count,skip){
    const rgba=count*4;
    let offset=0;
    const rows=summary.map(({stage,count,missed,peak})=>{
        assert.match(stage,/^[A-Za-z0-9 ]+$/);
        assert.equal(count,rgba+skip+8);
        const first=offset+skip;
        offset+=count;
        const images=values.map(data=>{
            const pixels=data.slice(first,first+rgba);
            assert.equal(pixels.length,rgba);
            assert(pixels.every(n=>Number.isInteger(n)&&n>=0&&n<=255));
            return Buffer.from(pixels);
        });
        let errors=0,worst=0;
        for(let i=0;i<rgba;i++){
            const diff=Math.abs(images[0][i]-images[1][i]);
            if(diff)errors++;
            worst=Math.max(worst,diff);
        }
        // Never attribute a layout or parameter mismatch to a color.
        assert.equal(errors,missed,stage);
        assert.equal(worst,peak,stage);
        return {stage,images:images.map(x=>x.toString('base64'))};
    });
    for(const a of values)assert.equal(a.length,offset);
    return rows;
}

export function panelSamples(){
    const read=path=>readFileSync('Validation/'+path,'utf8');
    const data={runs:[]};
    for(const [name,title,skip] of [['Scrim','Built-in filters',0],['Damask','Custom materials',4]]){
        const id=name.toLowerCase(),open=comparisons.open.some(x=>x.id===id);
        const record=JSON.parse(read((open?'observations/':'simulator/')+id+'.json'));
        const summary=comparisons.reader(name).inspect(record);
        const {columns,lines}=grid(read('Players/'+name+'/Runtime/'+name+'Trial.cs'));
        if(data.columns){
            assert.deepEqual(columns,data.columns);
            assert.deepEqual(lines,data.lines);
        }else Object.assign(data,{columns,lines});
        const values=['desktop','lens'].map(k=>{
            const raw=Buffer.from(record[id][k],'base64');
            const head=4*(summary.length+2);
            return Array.from({length:(raw.length-head)/4},(_,i)=>raw.readFloatLE(head+i*4));
        });
        data.runs.push({title,report:'/reports/'+(open?'observations/':'')+id+'.json',
            rows:swatches(summary,values,columns.length*lines.length,skip)});
    }
    return data;
}

export function filterSamples(write){
    write('reports/panel-samples.json',JSON.stringify(panelSamples()));
    return panelViewer();
}

export function panelViewer(){
    return `<section class="sampled-panel color-lab" data-panel-samples aria-label="Panel color samples" aria-busy="true">
        <div class="color-tools">
            <label>Filter type<select data-run disabled></select></label>
            <label>Effect<select data-effect disabled></select></label>
        </div>
        <div class="color-desk">
            <div class="color-choices" role="group" aria-label="Displayed colors">
                ${['Unity','Simulator','Difference'].map((s,i)=>`<button data-image="${i}" type="button" aria-pressed="${i===1}" disabled>${s}</button>`).join('')}
            </div>
            <div class="filter-matrix">
                <canvas width="1080" height="468" tabindex="0" role="group" aria-label="Panel samples" aria-describedby="sample-help"></canvas>
                <i aria-hidden="true"></i>
            </div>
            <div class="sample-legend">
                <span data-sample-summary>Loading the two recordings…</span>
                <button data-next-pixel type="button" disabled>Next difference →</button>
            </div>
        </div>
        <div class="sample-detail" aria-live="polite" aria-atomic="true">
            <span data-coordinates></span>
            ${['Unity','Simulator'].map(k=>`<div><i aria-hidden="true"></i><span>${k}</span><output>—</output></div>`).join('')}
        </div>
        <p id="sample-help">Select a square or use the arrow keys. Each square represents one measured point. The spacing between points varies on the original panel.</p>
        <div class="color-foot"><span data-pixel-count></span><a data-panel-report hidden>View report ↗</a></div>
    </section>`;
}
