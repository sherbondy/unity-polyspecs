import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from '../tools/probe-comparisons.mjs';
import {measureDifference} from '../tools/check-differences.mjs';

const read=path=>JSON.parse(readFileSync('Validation/'+path+'.json','utf8'));
const labels=['Unity player','Lens Simulator'];
const four=Array.from({length:4},(_,i)=>i);
const ramp=value=>value.toString(16).padStart(2,'0');
const color=pixel=>'#'+pixel.slice(0,3).map(ramp).join('');

function recordings(record,name,checks,count){
    const key=name.toLowerCase();
    assert.equal(record.signatureVerified,true);
    assert.equal(record.errors+record.warningCount,0);
    assert.equal(record.label,key);
    return ['desktop','lens'].map(side=>{
        const bytes=Buffer.from(record[key][side],'base64');
        assert.equal(bytes.length,24+16*count);
        assert.equal(bytes.readUInt32LE(0),4);
        assert.equal(bytes.readUInt32LE(4),checks);
        return four.map(i=>{
            assert.equal(bytes.readUInt32LE(8+4*i),(i+1)*count);
            return Array.from({length:count},(_,j)=>bytes.readFloatLE(24+4*(count*i+j)));
        });
    });
}

const bytes=values=>{
    assert(values.length%4===0&&values.every(x=>Number.isInteger(x)&&x>=0&&x<=255));
    return Array.from({length:values.length/4},(_,i)=>values.slice(i*4,i*4+4));
};

// Keep the two recordings independent. Each attachment is an actual
// horizontal scan, sampled at x = 2, 6, ... 94 and y = 32.
export function attachmentData(record){
    const stages=comparisons.reader('Trichrome').verify(record,'Validation');
    assert(stages.every(s=>s.count===291&&s.equal===291));
    const data=recordings(record,'Trichrome',12,291);
    return four.map(i=>data.map(side=>[0,1,2].map(channel=>{
        const start=97*channel;
        assert.equal(side[i][start],channel);
        const row=bytes(side[i].slice(start+1,start+97));
        assert(row.every(pixel=>pixel[3]===255&&[0,1,2].every(c=>c===channel||pixel[c]===0)));
        assert.equal(row.some(pixel=>pixel[channel]>240),channel!==i);
        return row.map(color);
    })));
}

function select(name,choices,selected,swatches=[]){
    return '<div class="pass-options">'+choices.map((label,i)=>
        `<label><input type="radio" name="${name}" value="${i}"${i===selected?' checked':''}>
        ${swatches.length?`<i style="background:${swatches[i]}" aria-hidden="true"></i>`:''}${label}</label>`).join('')+'</div>';
}

export function attachments(record=read('simulator/trichrome')){
    const frames=attachmentData(record);
    const names=['Cyan','Magenta','Yellow','White'];
    const bars=colors=>`<div class="pass-bands" aria-hidden="true">${colors.map(hex=>`<i style="background:${hex}"></i>`).join('')}</div>`;
    return `<fieldset class="pass-output" data-attachments><legend>Camera background</legend>
    ${select('pass-color',names,3,['#00ffff','#ff00ff','#ffff00','#fff'])}
    ${frames.map((sides,i)=>{
        const dark=Array.from({length:24},(_,j)=>j).filter(j=>sides[0].every(row=>row[j]==='#000000'));
        const range=(dark[0]+1)+'–'+(dark.at(-1)+1);
        assert.equal(dark.length,3);
        assert.equal(dark[2]-dark[0],2);
        return `<div class="pass-state" data-step="${i}">
        <div class="pass-rows">
        <span>Output</span><strong>Unity player</strong><strong>Lens Simulator</strong>
        ${['Red','Green','Blue'].map((name,k)=>`<span>${k} · ${name}</span>${sides.map(view=>bars(view[k])).join('')}`).join('')}
        </div><div class="pass-caption"><b>72 of 72 pixels match</b><span>Stripe at samples ${range}</span></div>
        <span class="pass-note">${i===3?'All three outputs carry the stripe.':'The '+['red','green','blue'][i]+' output stays black across the entire scan.'}</span></div>`;
    }).join('')}
    <div class="pass-source"><span>24 samples per target · 96 × 64</span><a href="/reports/trichrome.json">View recording</a></div>
    </fieldset>`;
}

// The heatmap renderer writes the same byte to all four channels. Show it
// directly as gray, ignoring opacity, and mark a pixel if ANY channel differs.
export function heatData(record){
    const entry=comparisons.open.find(e=>e.id==='furnace');
    const report=measureDifference(record,entry);
    const data=recordings(record,'Furnace',4,387);
    let channels=0;
    const steps=four.map(i=>{
        const width=128+32*i,height=80+8*i;
        const sides=data.map(side=>{
            assert.deepEqual(side[i].slice(0,3),[0,width,height]);
            return bytes(side[i].slice(3));
        });
        const changed=[];
        for(let j=0;j<96;j++){
            const [a,b]=sides.map(frame=>frame[j]);
            assert(a.every(v=>v===a[0])&&b.every(v=>v===b[0]));
            if(a[0]===b[0])continue;
            assert.equal(Math.abs(a[0]-b[0]),1);
            channels+=4;
            const x=Math.floor((j%12*2+1)*width/24);
            const y=Math.floor((Math.floor(j/12)*2+1)*height/16);
            changed.push({j,x,y,unity:a[0],lens:b[0]});
        }
        return {width,height,sides,changed};
    });
    assert.equal(channels,report.missed);
    return steps;
}

function heatGrid(frame,changed){
    const cells=frame.map((rgba,j)=>{
        const x=(j%12)*10,y=(7-Math.floor(j/12))*10;
        const mark=changed.some(entry=>entry.j===j)?
            `<rect x="${x+0.9}" y="${y+0.9}" width="7.2" height="7.2" fill="none" stroke="#15171f" stroke-width="1.8"/>
             <rect x="${x+0.9}" y="${y+0.9}" width="7.2" height="7.2" fill="none" stroke="#ffea43" stroke-width="1"/>`:'';
        return `<rect x="${x}" y="${y}" width="9" height="9" fill="${color(rgba)}"/>${mark}`;
    });
    return `<svg viewBox="0 0 119 79" aria-hidden="true">${cells.join('')}</svg>`;
}

export function heatmap(record=read('observations/furnace')){
    const steps=heatData(record);
    return `<fieldset class="pass-output" data-heatmap><legend>Render texture size</legend>
    ${select('pass-size',steps.map(s=>s.width+' × '+s.height),0)}
    ${steps.map(({sides,changed},i)=>`<div class="pass-state" data-step="${i}">
       <div class="pass-pair">${sides.map((frame,k)=>`<div><strong>${labels[k]}</strong>${heatGrid(frame,changed)}</div>`).join('')}</div>
       <div class="pass-caption"><b>${changed.length} of 96 pixels ${changed.length===1?"differs":"differ"}</b><span>Largest channel gap · 1 / 255</span></div>
       <div class="pass-values">${changed.map(p=>`<span><small>(${p.x}, ${p.y})</small> ${p.unity} → ${p.lens}</span>`).join('')}</div>
    </div>`).join('')}
    <div class="pass-source"><span>12 × 8 grid · RGBA8</span><a href="/reports/observations/furnace.json">View recording</a></div>
    </fieldset>`;
}
