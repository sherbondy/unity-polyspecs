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

export function portViewer(){
    return `<section class="panel-demo port-replay" data-port-replay aria-label="Port Shift recorded deliveries">
        <div class="mapping-top">
            <div class="mapping-ratios" role="group" aria-label="Crane setup">
                <button type="button" data-crane="port" aria-pressed="true" disabled>Saved scene</button>
                <button type="button" data-crane="port-clone" aria-pressed="false" disabled>Clone</button>
            </div>
            <div class="mapping-ratios" role="group" aria-label="Release examples">
                <button type="button" data-at="3820" aria-pressed="false">Centre</button>
                <button type="button" data-at="2360" aria-pressed="true">Two docks</button>
                <button type="button" data-at="2340" aria-pressed="false">Miss</button>
            </div>
        </div>
        <svg viewBox="0 0 660 380" role="img" aria-label="Crate, path and contacts at dock 01" data-harbor>
            <defs>
                <linearGradient id="quayside" x2="0" y2="1">
                    <stop stop-color="#101529"/><stop offset=".76" stop-color="#283e61"/><stop offset="1" stop-color="#455675"/>
                </linearGradient>
                <pattern id="wharf-grid" width="50" height="50" patternUnits="userSpaceOnUse" x="5" y="0">
                    <path d="M50 0H0V50" stroke="#a6d4ee" stroke-opacity=".12" fill="none"/>
                    <circle cx="0" cy="0" r="2.25" fill="#84e0f6" opacity=".3"/>
                </pattern>
                <pattern id="port-ties" width="38" height="14" patternUnits="userSpaceOnUse">
                    <path d="M0 14 19 0 38 14" fill="none" stroke="#576683" stroke-width="3"/>
                </pattern>
                <g id="port-crate">
                    <rect x="-34.75" y="-26.5" width="69.5" height="53" rx="3" fill="#fa5c40" stroke="#feab85" stroke-width="1.6"/>
                    <path d="M-27-20v40m9-40v40m9-40v40m9-40v40m9-40v40m9-40v40m9-40v40" fill="none" stroke="#ae342f" stroke-width="4.5"/>
                    <path d="M-11 0 0-11 11 0 0 11Z" fill="#ffe7cd" stroke="#ff7154" stroke-width="2"/>
                    <rect x="-33" y="21" width="66" height="4" fill="#b03939"/>
                </g>
            </defs>
            <rect width="660" height="380" fill="url(#quayside)"/>
            <rect width="660" height="380" fill="url(#wharf-grid)"/>
            <path fill="#0a122b" opacity=".36" d="M0 255h14v-14h13v-12h14v39h24v-13h22v-19h16v26h41v-15h19v18h21v-22h15v-9h14v31h49v-18h25v17h15v-9h38v16h71v-24h28v17h76v-34h12v-14h13v53h6v-9h18v-7h22v9h26v-6h17v-31h9v-16h10v53h12v118H0Z"/>
            <g stroke="#8b9bb6" fill="url(#port-ties)" stroke-width="3.5"><path d="M0 14h660v14H0Z"/></g>
            <rect y="304" width="660" height="76" fill="#0a1329"/>
            <path d="M0 308h660M24 322h35m538 0h35M5 346h36m560-5h52M33 359h67m431 0h55" stroke="#355773" stroke-width="2"/>
            ${[1,2,3].map((n,i)=>`<g transform="translate(${330+161.5*(i-1)} 326)">
                <rect x="-74" y="-17.25" width="148" height="34.5" rx="3" fill="${i?'#304164':'#185053'}"/>
                <path d="M-74-17.25H74" stroke="${i?'#a0b4d7':'#63e6c0'}" stroke-width="5"/>
                <text fill="${i?'#d8e5ff':'#83ffde'}" y="10" text-anchor="middle">0${n}</text>
            </g>`).join('')}
            <path data-trajectory fill="none" stroke="#fff1dc" stroke-dasharray="4 7" stroke-width="3" stroke-linecap="round"/>
            <g data-hint fill="#6eebc9"><path d="M-10 354H10L0 345Z"/><rect x="-2" y="353" width="4" height="18"/></g>
            <path data-cable stroke="#f9c765" stroke-width="5"/>
            <g data-trolley>
                <rect x="-27" y="-15" width="54" height="27" rx="5" fill="#fbc348"/>
                <path d="M-24 8h48" stroke="#b97130" stroke-width="5"/>
                <circle r="9" fill="#1c2943" stroke="#fff1cb" stroke-width="3"/>
            </g>
            <g data-hook>
                <path d="M0-7V6Q0 14 9 10" stroke="#ffd177" stroke-width="5" stroke-linecap="round" fill="none"/>
                <circle r="9" fill="#2d3651" stroke="#ffcf75" stroke-width="5"/>
            </g>
            <use href="#port-crate" data-ghost opacity=".26"/>
            <use href="#port-crate" data-crate/>
            <rect x="-34.75" y="-26.5" width="69.5" height="53" rx="3" data-unity-pose fill="none" stroke="#72dbff" stroke-width="1.8"/>
            <g data-impacts stroke="#101825" stroke-width="1.8" fill="#ffe370"></g>
        </svg>
        <div class="mapping-values">
            <label>Release time <output data-time>2.36 s</output>
                <input type="range" min="0" max="239" value="113" data-release disabled>
            </label>
            <button type="button" data-drop disabled>Replay drop</button>
        </div>
        <div class="port-result" role="status" aria-atomic="true">
            <p data-summary>Loading recorded poses…</p>
            <dl>
                <div><dt>Dock offset</dt><dd data-offset>–</dd></div>
                <div><dt>Position gap</dt><dd data-gap>–</dd></div>
                <div><dt>Angle gap</dt><dd data-angle-gap>–</dd></div>
            </dl>
        </div>
        <div class="ray-foot"><button type="button" data-largest-gap>Show largest gap</button><a data-port-file href="/reports/port-motion.json">240 releases ↗</a></div>
    </section>`;
}

export function rallyViewer(copy){
    // These are the unmodified Unity-generated textures. Sprite rectangles
    // below use the same pixels-per-unit and pivots as the scene builder.
    for(const [file,slug] of [['Sunset pass.png','pass'],['Dusk rally.png','atlas']])
        copy('Playground/Assets/PolySpecs Arcade/Dusk Rally/'+file,'assets/rally-'+slug+'.png');
    const tire=key=>`<g data-${key}><svg x="-22.5" y="-22.5" width="45" height="45" viewBox="388 341 160 160"><use href="#rally-page"/></svg></g>`;
    return `<section class="panel-demo rally-lab" data-rally aria-label="Dusk Rally recorded braking trials">
        <div class="mapping-top">
            <div class="mapping-ratios" role="group" aria-label="Unity setup">
                <button type="button" data-mode="loaded" aria-pressed="true">Scene</button>
                <button type="button" data-mode="instantiated" aria-pressed="false">Clone</button>
            </div>
            <button type="button" data-drive disabled>Play approach</button>
        </div>
        <svg viewBox="21 126 705 425" role="img" aria-label="The buggy, its braking point and the first parking zone" data-course>
            <defs>
                <image id="rally-page" href="/assets/rally-atlas.png" width="768" height="512"/>
                <linearGradient id="rally-light" x2="0" y2="1"><stop stop-color="#ffdc73" stop-opacity="0"/><stop offset="1" stop-color="#ffdc73" stop-opacity=".25"/></linearGradient>
            </defs>
            <image href="/assets/rally-pass.png" width="1280" height="720"/>
            <path fill="url(#rally-light)" d="M354 249h112V402H354z"/>
            <path stroke="#ffd571" fill="none" stroke-width="3" stroke-dasharray="5 6" d="M354 320v82m112-82v82"/>
            <rect data-zone x="354" y="412" width="112" height="10" rx="3" fill="#ffca63"/>
            <path data-stop-line stroke="#fff3d4" stroke-width="2.5" stroke-dasharray="4 5"/>
            <g fill="#14203d" font-size="21" text-anchor="middle">
                <circle cx="410" cy="263" r="28" stroke="#ffca63" stroke-width="4"/>
                <text x="410" y="270" fill="white">01</text>
            </g>
            <g data-marker transform="translate(370 181)">
                <rect x="-53" y="-18" width="106" height="37" rx="18.5" fill="#17233c"/>
                <text y="7" fill="#fce6bd" text-anchor="middle" font-size="20">Brake</text>
                <path d="M-6 18h12L0 25z" fill="#17233c"/>
            </g>
            <g data-body><svg x="-81.8" y="-54.53" width="163.6" height="109.06" viewBox="0 256 384 256"><use href="#rally-page"/></svg></g>
            ${tire('front')}${tire('rear')}
            <path data-position d="M-5 -5H5L0 4z" fill="white"/>
        </svg>
        <div class="mapping-values">
            <label>Brake after <output data-brake-time>2.18 s</output>
            <input type="range" min="1200" max="3000" step="20" value="2180" aria-label="Brake time in milliseconds" disabled></label>
        </div>
        <div class="port-result">
            <p data-summary aria-live="polite" aria-atomic="true">Loading the recorded positions…</p>
            <dl><div><dt>Speed</dt><dd data-speed>—</dd></div><div><dt>Stop offset</dt><dd data-offset>—</dd></div>
                <div><dt>Unity gap</dt><dd data-difference>—</dd></div></dl>
        </div>
        <div class="rally-examples" role="group" aria-label="Braking examples">
            <button type="button" data-brake="1840">Too early</button>
            <button type="button" data-brake="1860">First success</button>
            <button type="button" data-brake="2180">Centre</button>
            <button type="button" data-brake="2500">Too late</button>
        </div>
    </section>`;
}
