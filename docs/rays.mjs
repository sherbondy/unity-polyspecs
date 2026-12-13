import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Orthographic side elevation along the horizontal component of the initial
// ray. Every point, including the impact, comes from a Play Mode capture.
const types=['Straight','Projectile','Bézier'];
const aims=['Down 24°','Up 17°','Level'];
function drawing(s,k){
    const {points,hit,origin:o,direction:d,collided,index}=s;
    assert.equal(points.length,s.count);
    assert.equal(s.lineType,k%3);
    const norm=Math.hypot(d.x,d.z);
    const project=p=>((p.x-o.x)*d.x+(p.z-o.z)*d.z)/norm;
    const xs=points.map(project),ys=[0,...points.map(p=>p.y)];
    const hi=Math.max(...ys),lo=Math.min(...ys);
    const span=Math.max(...xs);
    const zoom=Math.min(438/span,206/(hi-lo));
    const start=Math.round((600-span*zoom)/2);
    const marks=Array.from({length:Math.floor(span)+1},(_,i)=>Math.round(start+i*zoom));
    const baseline=Math.round(145+(hi+lo)*zoom*.5);
    const pos=p=>[start+project(p)*zoom,baseline-p.y*zoom].map(c=>+c.toFixed(2));
    const path=a=>a.map(p=>pos(p).join(',')).join(' ');
    const trail=collided?points.slice(0,index).concat(hit):points;
    let travel=0;
    for(let i=1;i<trail.length;i++){
        const p=trail[i-1],q=trail[i];
        travel+=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
    }
    const [x0,y0]=pos(o),[x,y]=pos(trail.at(-1));
    const tag=collided?'Hit · '+travel.toFixed(2)+' m':'Miss';
    const note=collided?'Hit on segment '+index+' of '+(s.count-1)+'. Distance within that segment '+s.distance.toFixed(3)+' m.':'No hit within '+travel.toFixed(2)+' m of travel.';
    const circle=(p,r,color)=>{const [a,b]=pos(p);return '<circle cx="'+a+'" cy="'+b+'" r="'+r+'" fill="'+color+'"/>'};
    return `<div data-ray-view="${k}"${k===1?'':' hidden'}>
        <svg role="img" aria-label="${types[k%3]} ray. ${aims[Math.floor(k/3)]}. ${tag}." viewBox="0 0 600 292">
          <rect y="${baseline}" width="600" height="${292-baseline}" fill="#364460" opacity=".3"/>
          ${marks.map(x=>'<path d="M'+x+' 0 V292" stroke="#8393ad" stroke-dasharray="2 6" opacity=".30"/>').join('')}
          <path d="M0 ${baseline} H600" stroke="#8393ad" stroke-width="1.2"/>
          ${marks.map(x=>'<path d="M'+x+' '+(baseline-3)+' v6" stroke="#8393ad"/>').join('')}
          <text x="15" y="${baseline-10}" fill="#becbe3">0 m</text>
          <polyline points="${path(points)}" fill="none" stroke="#8592a9" stroke-width="2" stroke-dasharray="5 6"/>
          <polyline points="${path(trail)}" fill="none" stroke="#7becc8" stroke-width="3.6"/>
          <g class="ray-nodes">${points.map((p,i)=>circle(p,3.4,!collided||i<index?'#ecfff9':'#8b9ab3')).join('')}</g>
          <circle cx="${x0}" cy="${y0}" r="7" fill="#101524" stroke="#7becc8" stroke-width="3"/>
          <text x="${x0-10}" y="${y0-19}" fill="#7becc8">Origin</text>
          ${circle(trail.at(-1),13,'#ffea4333')}${circle(trail.at(-1),6,'#ffea43')}
          <text x="${Math.min(590,x+146)}" y="${y-19}" text-anchor="end" fill="#ffea43">${tag}</text>
        </svg>
        <div class="ray-info"><strong>${s.count} points</strong><span>${note}</span></div>
    </div>`;
}
export function rayDemo(){
    const {strokes}=JSON.parse(readFileSync('Validation/Fixtures/rays/reference.json','utf8'));
    assert.equal(strokes.length,9);
    assert.equal(strokes.filter(s=>s.collided).length,6);
    return `<div class="ray-viewer" data-ray-lab>
        <div class="mapping-top">
          <div class="mapping-ratios" role="group" aria-label="Line type">${types.map((n,i)=>'<button type="button" aria-pressed="'+(i===1)+'" data-curve="'+i+'">'+n+'</button>').join('')}</div>
          <label>Aim <select data-aim>${aims.map((n,i)=>'<option value="'+i+'">'+n+'</option>').join('')}</select></label>
        </div>
        <div aria-live="polite" aria-atomic="true">${strokes.map(drawing).join('')}</div>
        <div class="ray-foot"><span>Unity Play Mode · Side view</span><label><input type="checkbox" checked data-points> Sample points</label></div>
    </div>`;
}
