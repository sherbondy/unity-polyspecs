import {sitePath} from './site-path.js';
async function casts(root){
    const find=k=>root.querySelector('[data-'+k+']');
    const select=find('target'),height=find('row'),preset=find('column'),plot=find('plot');
    const buttons=Array.from(root.querySelectorAll('[data-cast]'));
    const res=await fetch(sitePath('/reports/casts.json'));
    if(!res.ok)throw Error('Physics fixture unavailable');
    const {targets,rows,largest}=await res.json();
    let shape=2;
    const rect=([w,h],radius=0)=>`<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${radius}"/>`;
    const point=([x,y],r,fill)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`;
    function refresh(){
        buttons.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===shape)));
        const target=targets[select.value];
        const r=rows[60*Number(select.value)+5*Number(height.value)+Number(preset.value)];
        const hit=r.hits[shape];
        const [cx,cy]=target.p,[x,y]=r.p,[dx,dy]=r.direction;
        const last=[x+dx*5,y+dy*5];
        const end=hit?.center||last;
        const targetSVG=target.path
            ? '<path d="M'+target.path.join(' ')+(target.kind==='EdgeCollider2D'?'" fill="none"':'Z"')+'/>'
            : rect(target.size,target.kind==='BoxCollider2D'?0:target.size[0]/2);
        const obj=shape===0?'<circle r="'+r.radius+'"/>':rect(r.size,shape===2?r.radius:0);
        const grid=Array.from({length:13},(_,i)=>'M'+(-1+i/2)+' -2v4').join('')+Array.from({length:9},(_,j)=>'M-1 '+(-2+j/2)+'h6').join('');
        const contact=hit?hit.point.map((v,i)=>v+hit.normal[i]*.48):null;
        const delta=hit?Math.abs(hit.unity-hit.portable)*1000:0;
        const accuracy=delta<.0005?'&lt;0.001':delta.toFixed(3);
        const label=hit?'Contact at '+hit.unity.toFixed(3)+' m':'Clear for 5 m';
        const color=hit?'#ffe258':'#b9c9ea';
        // All coordinates below come from the numeric test fixture. A single
        // signed scale preserves the XY orientation and positive rotation.
        plot.innerHTML=`<g transform="translate(138 182) scale(87 -87)" stroke-linecap="round" stroke-linejoin="round">
              <path d="${grid}" fill="none" stroke="#506281" opacity=".4" stroke-width=".008"/>
              <path d="M-1 0h6" stroke="#7488aa" stroke-width=".009"/>
              <g transform="translate(0 ${-cy})" stroke-width=".024" stroke="#81eed1" fill="#61dbbf24">
                  <g transform="translate(${cx} ${cy}) rotate(${target.angle})" stroke="#bdbeff" fill="#9ea4ff4d">${targetSVG}</g>
                  <path d="M${r.p} L${last}" stroke="#95aac9" stroke-dasharray=".06 .07" stroke-width=".017"/>
                  <path d="M${r.p} L${end}" stroke-width=".019"/>
                  <g transform="translate(${r.p}) rotate(${r.angle})">${obj}</g>
                  ${point(r.p,.035,'#81eed1')}
                  <g transform="translate(${end}) rotate(${r.angle})" fill="#6af2c750">${obj}</g>
                  ${point(end,.035,'white')}
                  ${hit?`<path d="M${hit.point}L${contact}" stroke="#ffe258" stroke-width=".035"/>${point(hit.point,.06,'#ffe258')}`:''}
              </g>
           </g>
           <text x="19" y="29" fill="#7becc8">${['Circle','Box','Capsule'][shape]}Cast</text>
           <text x="604" y="29" fill="${color}" text-anchor="end">${label}</text>
           <path d="M20 332v8m0 -4h87m0 -4v8" stroke="#bccbe3" stroke-width="1.4"/><text x="118" y="342" fill="#bccbe3">1 m</text>`;
        plot.setAttribute('aria-label',buttons[shape].textContent+' cast toward '+target.name+'. '+label+'.');
        find('height').value=(y-cy).toFixed(2)+' m';
        find('preset').value=String(Number(preset.value)+1)+' / 5';
        const spec=shape===0?'Radius '+r.radius.toFixed(3)+' m':r.size.map(v=>v.toFixed(3)).join(' × ')+' m · '+r.angle+'°';
        find('specs').textContent=spec;
        find('stats').innerHTML=hit
            ?`<span>Unity <strong>${hit.unity.toFixed(5)} m</strong></span><span>PolySpecs <strong>${hit.portable.toFixed(5)} m</strong></span><span>Δ <strong>${accuracy} mm</strong></span>`
            :'<strong>Both clear</strong><span>No contact in the first 5 metres.</span>';
    }
    for(const el of [select,height,preset])el.addEventListener('input',refresh);
    buttons.forEach((el,i)=>el.addEventListener('click',()=>{shape=i;refresh()}));
    find('largest').addEventListener('click',()=>{
        select.value=Math.floor(largest.i/60);height.value=Math.floor(largest.i/5)%12;
        preset.value=largest.i%5;shape=largest.shape;refresh();
    });
    refresh();
}
for(const root of document.querySelectorAll('[data-cast-lab]'))casts(root).catch(()=>{
    root.querySelector('[data-stats]').textContent='No measurements loaded. Open the physics report below for the recorded results.';
});
