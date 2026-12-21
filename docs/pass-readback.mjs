import {readFileSync} from 'node:fs';
import {verifySamples} from '../tools/player-measures.mjs';
import {esc} from './design.mjs';

// Display samples from both recordings. Never reconstruct the expected
// answer from a depth rule or apply a CSS filter to the Unity picture.
function read(label,width,area,frames,tiles){
    const p=JSON.parse(readFileSync('Validation/simulator/'+label+'.json','utf8'));
    const {count,exact}=verifySamples(p);
    if(count!==frames.length*width*area*4||tiles.length!==width)throw Error('Unexpected camera readback');
    const decode=key=>{
        const bytes=Buffer.from(p.comparison[key],'base64');
        return Array.from({length:count/4},(_,k)=>{
            const channels=Array.from({length:4},(_,i)=>Math.round(255*bytes.readFloatLE(k*16+i*4)));
            if(!channels.every(v=>v>=0&&v<=255))throw Error('Expected RGBA8');
            return '#'+channels.map(v=>v.toString(16).padStart(2,'0')).join('');
        });
    };
    return {label,tiles,frames,area,count,exact,unity:decode('reference'),lens:decode('simulator')};
}

export function cameraReadback(){
    const captures=[
        read('occlusion',9,2,[
            'Tiles behind wall','Tiles in front','Front, wall off','Behind, wall off','Wall restored'
        ],['Disabled','Never','Less','Equal','LessEqual','Greater','NotEqual','GreaterEqual','Always']),
        read('inversion',8,1,[
            '100% intensity','0% intensity','25% intensity','75% intensity','100% restored'
        ],['Black','Red','Green','Yellow','Blue','Magenta','Cyan','White'])
    ];
    return `<section class="color-lab pass-reader" data-pass-reader="${esc(JSON.stringify(captures))}" aria-label="Compare recorded camera pixels">
        <div class="color-tools">
            <label>Renderer feature<select data-pass-feature><option>Render Objects</option><option>Full Screen Pass</option></select></label>
            <label>Recorded state<select data-pass-phase></select></label>
        </div>
        <div class="color-desk">
            <div data-pass-title></div>
            <div class="pass-strip" data-pass-strip></div>
            <div class="pass-readings" aria-live="polite" aria-atomic="true">
                <div>Sample<strong data-pass-sample></strong></div>
                <div>Unity player<strong data-pass-unity></strong></div>
                <div>Simulator<strong data-pass-lens></strong></div>
            </div>
        </div>
        <div class="pass-trace"><span data-pass-exact></span><a data-pass-link>View raw measurements</a></div>
    </section>`;
}
