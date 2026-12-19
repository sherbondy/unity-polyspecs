import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {esc} from './design.mjs';
import {verifyProjector} from '../tools/projector-evidence.mjs';
import {verifyReel} from '../tools/reel-evidence.mjs';

function measurements(name,verify){
    const proof=JSON.parse(readFileSync('Validation/simulator/'+name+'.json'));
    verify(proof);
    const bytes=Buffer.from(proof.comparison.simulator,'base64');
    return Array.from({length:proof.comparison.count},(_,i)=>bytes.readFloatLE(i*4));
}

// Generate the examples with the same UV and scale calculations as the
// signed runtime. Only fixed, numeric results go to the browser.
export function movieViewer(){
    const reel=measurements('reel',verifyReel);
    const projector=measurements('projector',verifyProjector);
    const code=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/video.js','utf8');
    const layout=runInNewContext(code+'\n;polyVideo({},{doc:{}}).layout',{},{timeout:250});
    const modes=['No scaling','Fit vertically','Fit horizontally','Fit inside','Fit outside','Stretch'];
    const sizes=[[160,144],[240,90],[90,160]];
    const data=[[projector[0],projector[1],projector[2],projector[3]],[reel[9],reel[10],reel[12],reel[11]]].map(
        ([width,height,frames,rate])=>({
            width,height,frames,rate,
            targets:sizes.map(([w,h])=>({w,h,
                modes:modes.map((name,aspectRatio)=>layout({width,height,aspectRatio},w,h,false))
            }))
        })
    );
    return `<figure class="action-record mv" aria-label="Video fit diagram" data-movie-fit="${esc(JSON.stringify(data))}" hidden>
        <div class="ar-head"><span>Fit a frame</span><span>VideoPlayer · RenderTexture</span></div>
        <div class="mv-select">
            <label>Movie<select aria-label="Movie">${data.map(({width,height,rate})=>`<option>${width} × ${height} · ${rate} fps</option>`).join('')}</select></label>
            <label>Target<select aria-label="Render target">${sizes.map(([w,h])=>`<option>${w} × ${h}</option>`).join('')}</select></label>
        </div>
        <div class="mv-stage">
        <svg viewBox="0 0 456 236" aria-hidden="true" focusable="false">
            <defs>
                <pattern id="mv-grid" width="12" height="12" patternUnits="userSpaceOnUse">
                    <circle cx="6" cy="6" r=".9" fill="#4c5e7a"/>
                </pattern>
                <linearGradient id="mv-sky" x2="0" y2="1">
                    <stop stop-color="#335698"/><stop offset=".46" stop-color="#da8791"/><stop offset=".67" stop-color="#ffc379"/>
                </linearGradient>
                <linearGradient id="mv-sea" x2="0" y2="1">
                    <stop stop-color="#7fc7c6"/><stop offset="1" stop-color="#244060"/>
                </linearGradient>
            </defs>
            <path fill="url(#mv-grid)" d="M0 0H456V236H0Z"/>
            <svg class="mv-window" overflow="hidden">
                <rect width="100%" height="100%" fill="#05070b"/>
                <svg class="mv-art" viewBox="0 0 320 180" preserveAspectRatio="none">
                    <path fill="url(#mv-sky)" d="M0 0H320V180H0Z"/>
                    <g fill="#fff9b4">
                        <circle class="mv-sun" cx="156" cy="73" r="29"/>
                        <path d="m56 31 1 4 4 1-4 1-1 4-1-4-4-1 4-1zM217 18l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2Z"/>
                    </g>
                    <path fill="#ffd6b4" d="m0 53 33-4 22 5 33 1H0Zm240-12 37-4 18 3 25-1v3Z"/>
                    <path fill="#836690" d="M0 100 45 66 59 73 78 64 127 105 201 84 222 72 233 79 284 51 320 80V132H0Z"/>
                    <path fill="#524f79" d="M0 47 21 70 65 91 92 92 135 118H0Zm182 64 48-18 14 1 26-18 20 6 30-13v49Z"/>
                    <path fill="url(#mv-sea)" d="M0 111H320V180H0Z"/>
                    <g stroke="#ffdc9a" stroke-width="1.6" stroke-linecap="round" class="mv-rays">
                        <path d="M122 113h64m-48 5h42m-65 6h41m13 2h21m-64 7h50m-27 7h15m-54 7h23m26 1h32m-73 11h54m-32 9h37"/>
                    </g>
                    <path fill="#243455" d="m0 86 23 12 16 4 15 14 26 3 8 5H0Zm249 33 25-6 13-13 33-10v34h-81Z"/>
                    <path fill="#ffd588" d="M22 84h10v6H22Z"/>
                    <path fill="#172841" d="M19 104 22 88H32L35 104ZM17 84l10-6 10 6Z"/>
                    <g class="mv-boat"><path fill="#fff5d9" d="M95 107v34H73Zm3 6 13 26H98Z"/>
                    <path fill="#252847" d="M68 143h48l-8 6H78Z"/></g>
                    <path fill="#192740" d="m0 126 27 7 9 13 27 6 24 20 42 8H0Zm320-7-29 8-11 12-36 8-17 20-27 13h120Z"/>
                    <path fill="#101e34" d="M285 159h24l-7-8h5l-7-11h4l-7-17-7 17h4l-7 11h5Zm-26 15h23l-8-11h4l-8-22-8 22h4Z"/>
                </svg>
            </svg>
            <rect class="mv-rim" fill="none" stroke="#ffe362" stroke-width="1.25" rx=".7"/>
        </svg></div>
        <div class="mv-time">
            <label>Frame <output></output><input aria-label="Movie frame" type="range" value="45" min="0"></label>
            <span></span>
        </div>
        <div class="mv-modes" role="group" aria-label="Aspect ratio mode">${modes.map(name=>`<button type="button">${name}</button>`).join('')}</div>
        <div class="mv-facts" aria-live="polite" aria-atomic="true">
            <div><span>Picture</span><b></b></div><div><span>Source visible</span><b></b></div>
            <p></p>
        </div>
        <figcaption>Scrub the illustration to preview a frame. The clip sizes and rates come from <a href="/reports/projector.json">Projector</a> and <a href="/reports/reel.json">Reel</a>. The yellow outline marks the render target.</figcaption>
    </figure>`;
}
