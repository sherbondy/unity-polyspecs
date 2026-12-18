import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyCueSheet} from '../tools/cue-sheet.mjs';

// The three trees, clip positions and input steps in CueSheetFactory.
// Take reference values from Unity and require the Simulator receipt to
// agree before marking a measured position in the explorer.
export function blendExplorer(){
    const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));
    const proof=read('simulator/cue-sheet');
    const {values}=verifyCueSheet(proof);
    assert.equal(values,1294);
    const {trace}=read('Fixtures/cue-sheet/reference');
    const tracks=['Idle','Right','Forward','Left','Back','Fast right','Forward left'];
    const points=[[0,0],[1,0],[0,1],[-1,0],[0,-1],[2,0],[-.25,1.5]];
    const steps=[[0,0],[.5,0],[.25,.25],[1,0],[1.5,0],[0,1.25],[-.25,.75],[.75,-.5],[-.625,-1.125],[.5,1],[2.5,.75]];
    const modes=['Simple directional','Freeform directional','Freeform Cartesian'];
    const samples=modes.map((_,mode)=>steps.map((__,i)=>{
        const index=575+(mode*steps.length+i)*10;
        const weights=trace.slice(index+3,index+10);
        assert.equal(weights.length,7);
        assert(Math.abs(weights.reduce((v,a)=>v+a,0)-100000)<4);
        return weights;
    }));
    const shade=['#fff','#82f3c9','#ffdf55','#c3afff','#ffa580','#75cdfa','#ffaacd'];
    const data=JSON.stringify({points,steps,samples});
    const dots=tracks.map((label,i)=>`<g transform="translate(${120+points[i][0]*80} ${194-points[i][1]*80})" data-clip="${i}" style="color:${shade[i]}">
        <circle r="12" fill="currentColor" opacity=".15"/><circle r="5" fill="currentColor"/>
        <text y="${i===4||i===0?22:-16}">${label}</text></g>`).join('');
    const bars=tracks.map((name,i)=>`<div data-bar="${i}"><span>${name}</span><output></output>
        <i><b style="background:${shade[i]}"></b></i></div>`).join('');
    return `<div class="blend-study" data-blend-study role="group" aria-label="2D blend tree explorer">
        <script type="application/json" data-weights>${data}</script>
        <div class="bs-title"><label>Blend type <select aria-label="Blend type">${modes.map((m,i)=>`<option value="${i}"${i===1?' selected':''}>${m}</option>`).join('')}</select></label>
        <span data-match role="status"></span></div>
        <div class="bs-chart">
            <svg viewBox="0 0 340 330" role="img" aria-label="Motion positions on X and Y. Drag here or use the two sliders.">
                <defs><pattern id="blend-grid" x="0" y="34" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M0 40V0H40" fill="none" stroke="#343744"/></pattern></defs>
                <rect width="340" height="330" rx="8" fill="url(#blend-grid)"/>
                <path d="M0 194H340 M120 0V330" stroke="#484d5b"/>
                <g class="bs-rays"></g>${dots}
                <g class="bs-pointer"><circle r="9" stroke="white" stroke-width="2" fill="#10141c"/><circle r="3" fill="white"/></g>
            </svg>
            <div class="bs-bars">${bars}</div>
        </div>
        <div class="bs-controls">
            ${['X','Y'].map(axis=>`<label>${axis}<input type="range" aria-label="${axis} parameter" step=".025" min="-1.5" max="${axis==='X'?2.5:2.25}" value=".25"><output></output></label>`).join('')}
        </div>
        <div class="bs-picks"><span>Recorded inputs</span>
            <button type="button" data-point="0">Idle</button><button type="button" data-point="2">Diagonal</button>
            <button type="button" data-point="4">Fast</button><button type="button" data-point="8">Reverse</button>
        </div>
    </div>`;
}
