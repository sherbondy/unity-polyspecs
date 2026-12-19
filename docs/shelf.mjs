import {readFileSync} from 'node:fs';
import {esc} from './design.mjs';
import {verifyShelf} from '../tools/shelf-evidence.mjs';

export function shelfViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/shelf.json'));
    verifyShelf(proof);
    // ShelfTrial stores a bit for each named prefab. Keep the two hosts
    // separate and use the actual locations, group and callback results.
    const fields=[
        ['Union',21],['Intersection',13],['UseFirst',28],['red',8],['blue',26]
    ];
    const hosts=['reference','simulator'].map(key=>{
        const data=Buffer.from(proof.comparison[key],'base64');
        return fields.map(([,offset])=>data.readFloatLE(offset*4));
    });
    const buttons=fields.map(([label],i)=>
        `<button type="button" data-merge="${i}" aria-pressed="${!i}">${label}</button>`).join('');
    const prefabs=['Apple','Berry','Cedar'].map((label,i)=>
        `<div class="shelf-item" data-bit="${1<<i}">
            <svg aria-hidden="true" viewBox="0 0 100 89" fill="none">
                <path d="M7 64 50 42 93 64 50 86Z" class="shelf-pad"/>
                <g transform="translate(50 43) scale(${[.62,.82,1][i]})">
                    <path d="M0 -37 32 -20 0 -3 -32 -20Z" fill="currentColor"/>
                    <path d="M-32 -20 0 -3 0 34 -32 17Z" opacity=".78" fill="currentColor"/>
                    <path d="M0 -3 32 -20 32 17 0 34Z" opacity=".5" fill="currentColor"/>
                </g>
            </svg>
            <b>${label}</b>
            <div class="shelf-tags">${i!==2?'<span>red</span>':''}${i!==0?'<span>blue</span>':''}</div>
            <span data-match></span>
        </div>`).join('');
    return `<figure class="action-record shelf-record" data-shelf="${esc(JSON.stringify(hosts))}" aria-label="Compare Addressables keys" hidden>
        <div class="ar-head"><span>Which prefabs match?</span><span>Addressables 4.2</span></div>
        <div class="ar-links" role="group" aria-label="Choose a merge mode or a single label">${buttons}</div>
        <div aria-live="polite" aria-atomic="true">
            <div class="shelf-items">${prefabs}</div>
            <div class="shelf-explain" data-why></div>
            <div class="shelf-runs"><div>Unity 6.7<b data-host="0"></b></div><div>Simulator<b data-host="1"></b></div></div>
        </div>
        <figcaption>Recorded results from Shelf. Cubes illustrate the three prefabs.</figcaption>
    </figure>`;
}
