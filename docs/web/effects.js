import {sitePath} from './site-path.js';
const root=document.querySelector('[data-billboards]');
if(root)load(root).catch(()=>{
    root.querySelector('[data-caption]').textContent='Could not load this comparison. Download the measurements below to inspect them offline.';
});

async function load(el){
    const file=await fetch(sitePath('/reports/billboards.json'));
    if(!file.ok)throw Error('Missing measurements');
    const data=await file.json();
    const $=s=>el.querySelector(s);
    const fields=['mode','location','speed','turn'].map(k=>$('[data-pick="'+k+'"]'));
    const angle=$('[type=range]');
    const captions=[
        'The view plane follows the camera. Try a rotation around X to tilt the top edge away.',
        'The horizontal plane stays parallel to the ground. Turn the view to see the front and back edges.',
        'The upright particle keeps its vertical orientation as the direction of travel changes.',
        'The leading edge stays at the particle position. The tail points against the velocity. Start rotation leaves this shape unchanged.',
        'The particle stretches along its velocity while its face keeps the authored spin.',
        'The sprite rotates into the projected direction of travel. Change the velocity and compare the marked corner.'
    ];
    const origins=[[0,0,0],[.8,0,0],[-.35,.6,.2]];
    const velocities=[[0,1,0],[1,0,0],[.7,1.1,0],[-1,.5,1]];
    const sign=n=>Math.abs(n)<.0000000005?'0.000000000':n.toFixed(9);
    const error=(a,b)=>a.map((x,i)=>1e6*Math.abs(x-b[i]));
    const index=()=>fields.reduce((id,f,i)=>[6,3,4,4][i]*id+Number(f.value),0);
    function pose(){
        const id=index(),a=data.unity[id],b=data.simulator[id];
        const gap=error(a,b),peak=Math.max(...gap);
        $('[data-case]').textContent=String(id+1).padStart(3,'0')+' / 288';
        $('[data-error]').textContent=peak.toFixed(4)+' µm';
        $('[data-caption]').textContent=captions[Number(fields[0].value)];
        $('tbody').innerHTML=gap.map((d,i)=>{
            const u=Math.floor(i/3);
            return `<tr${d===peak?' class="peak"':''}><td>${u%2}, ${u>>1}</td><td>${'XYZ'[i%3]}</td>
              <td>${sign(a[i])}</td><td>${sign(b[i])}</td><td>${d.toFixed(4)}</td></tr>`;
        }).join('');
        view();
    }
    function view(){
        const [,location,speed]=fields.map(f=>+f.value);
        const id=index(),origin=origins[location],velocity=velocities[speed];
        const theta=+angle.value*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
        const project=([x,y,z])=>[x*c-z*s,-y*.966-(x*s+z*c)*.259];
        $('.effect-angle output').textContent=angle.value+'°';
        // Keep both drawings at the same scale and camera, with one shared
        // origin. The pivot may be well outside a stretched sprite.
        const flatten=points=>[0,1,2,3].map(i=>project(origin.map((x,k)=>points[3*i+k]-x)));
        const a=flatten(data.unity[id]),b=flatten(data.simulator[id]);
        const tip=project(velocity.map(x=>.137*x));
        const group=[...a,...b,[0,0],tip];
        const bounds=[0,1].map(i=>{
            const v=group.map(p=>p[i]);return [Math.min(...v),Math.max(...v)];
        });
        const [[minX,maxX],[minY,maxY]]=bounds;
        const factor=Math.min(245/(maxX-minX),184/(maxY-minY),440);
        const offset=[150-factor*(minX+maxX)/2,128-factor*(minY+maxY)/2];
        function xy(p){return [p[0]*factor+offset[0],p[1]*factor+offset[1]]}
        function display(svg,corners,ink){
            const key=svg.dataset.shape;
            const pts=corners.map(xy);
            const [x,y]=xy([0,0]),[vx,vy]=xy(tip);
            const path=[0,1,3,2].map(i=>pts[i].join(',')).join(' ');
            const mix=(a,b,t)=>a.map((x,i)=>x*(1-t)+b[i]*t);
            const segment=(a,b)=>`<path d="M${a.join(' ')} L${b.join(' ')}"/>`;
            const inner=[.25,.5,.75].map(t=>segment(mix(pts[0],pts[1],t),mix(pts[2],pts[3],t))+
                segment(mix(pts[0],pts[2],t),mix(pts[1],pts[3],t))).join('');
            const bearing=Math.atan2(vy-y,vx-x)*180/Math.PI;
            svg.innerHTML=`<defs><linearGradient id="fill-${key}" x1="0" y1="1" x2=".8" y2="0">
                <stop stop-color="${ink}" stop-opacity=".08"/><stop offset="1" stop-color="${ink}" stop-opacity=".5"/>
            </linearGradient></defs>
            <path d="M0 ${y} H300 M${x} 8 V245" stroke="#6d7b9d" stroke-opacity=".38" stroke-dasharray="3 5"/>
            <polygon points="${path}" fill="url(#fill-${key})" stroke="${ink}" stroke-width="1.7" stroke-linejoin="round"/>
            <g stroke="${ink}" stroke-opacity=".55" stroke-width=".8">${inner}</g>
            <g fill="#0d1320" stroke="${ink}" stroke-width="1.6">${pts.map(([a,b],i)=>`<circle cx="${a}" cy="${b}" r="${i===0?4.4:3.5}" ${i===0?'fill="'+ink+'"':''}/>`).join('')}</g>
            <path d="M${x} ${y} L${vx} ${vy}" stroke="#ffea43" stroke-width="2"/>
            <circle cx="${x}" cy="${y}" r="3" fill="#ffea43"/>
            <path d="M-7 -4 L1 0 L-7 4Z" transform="translate(${vx} ${vy}) rotate(${bearing})" fill="#ffea43"/>`;
        }
        display($('[data-shape="unity"]'),a,'#b4beff');
        display($('[data-shape="simulator"]'),b,'#78edc8');
    }
    for(const f of fields)f.addEventListener('change',pose);
    angle.addEventListener('input',view);
    $('[data-worst]').onclick=()=>{
        const worst=data.perMode.reduce((a,b)=>a.maximumMicrometers>b.maximumMicrometers?a:b);
        [data.perMode.indexOf(worst),Math.floor(worst.pose/16),Math.floor(worst.pose/4)%4,worst.pose%4]
            .forEach((v,i)=>fields[i].value=String(v));
        pose();el.querySelector('details').open=true;
    };
    pose();
}
