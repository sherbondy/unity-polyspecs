import {readFileSync} from 'node:fs';
import {esc} from './design.mjs';
import {verifyLookout,lookoutReadings} from '../tools/lookout-evidence.mjs';

export function lookoutViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/lookout.json'));
    verifyLookout(proof);
    const offsets={};
    lookoutReadings(offsets);
    // Use five fixed markers so the camera and reference can move independently.
    const markers=[[12,-2],[1,1],[4,2],[9,4],[10,8]];
    const steps=[['view','View'],['bands','Set bands'],['pan','Pan'],['anchor','Move origin'],['wide','Extend']];
    const readings=['reference','simulator'].map(source=>{
        const bytes=Buffer.from(proof.comparison[source],'base64');
        return steps.map(([key])=>markers.map(([id])=>bytes.readFloatLE((offsets[key]+id)*4)));
    });
    const controls=steps.map(([,caption],i)=>`<button type="button" data-view-step="${i}">${caption}</button>`).join('');
    const picker=markers.map(([,z],i)=>`<button type="button" data-depth="${i}">${z<0?'−2':z} m</button>`).join('');
    const spheres=markers.map(([,z],i)=>`<g data-sphere="${i}" transform="translate(119 ${202-z*18})">
        <circle class="lc-edge" r="9"/><circle class="lc-dot" r="3.2"/>
        <path class="lc-pointer" d="M-24 -4 L-15 0 -24 4 Z"/>
    </g>`).join('');
    return `<figure class="action-record lc" data-lookout="${esc(JSON.stringify(readings))}" aria-label="Visibility and distance replay" hidden>
        <div class="ar-head"><span>Which markers can you see?</span><span>Lookout · CullingGroup</span></div>
        <div class="ar-links lc-mode" role="group" aria-label="Camera and distance settings">${controls}</div>
        <div class="lc-grid">
          <div class="lc-window">
            <svg viewBox="0 0 418 270" aria-hidden="true">
                <defs>
                    <pattern id="lc-grid" width="18" height="18" x="11" y="4" patternUnits="userSpaceOnUse">
                        <path d="M18 0H0V18" fill="none" stroke="#28354a" stroke-width="1.2"/>
                    </pattern>
                    <linearGradient id="lc-fan" x2="0" y2="1">
                        <stop stop-color="#7da4ff" stop-opacity=".04"/>
                        <stop offset="1" stop-color="#7da4ff" stop-opacity=".23"/>
                    </linearGradient>
                </defs>
                <rect width="418" height="270" fill="url(#lc-grid)"/>
                <g data-viewer>
                    <path d="M47 -4V197.5H191V-4" stroke="#86b0ff" stroke-width="1.7" stroke-dasharray="5 4" fill="url(#lc-fan)"/>
                    <path d="M107 212 119 201 131 212" stroke-width="3" fill="none" stroke="#a5c3ff"/>
                </g>
                <g data-origin fill="none" stroke="#ffea75">
                    <circle data-limit stroke-dasharray="3 3"/><circle data-limit stroke-dasharray="3 3"/><circle data-limit stroke-dasharray="3 3"/>
                    <path d="M-6 0H6M0 -6V6" stroke-width="2.2"/>
                </g>
                ${spheres}
                <g data-tag>
                    <path d="M134 0H207" stroke="#ffea75" stroke-dasharray="4 3" stroke-width="1.6"/>
                    <rect x="206" y="-16" width="144" height="32" rx="7" stroke="#867950" fill="#2d291e"/>
                    <text x="278" y="5.5" text-anchor="middle" fill="#ffea75" data-tag-label></text>
                </g>
                <g class="lc-key">
                    <path d="M377 48V23m-5 6 5-7 5 7" stroke="currentColor" stroke-width="1.6" fill="none"/>
                    <text x="377" y="66" text-anchor="middle">+Z</text>
                    <path d="M360 239h36m-36-3v6m36-6v6" stroke="currentColor" fill="none"/>
                    <text x="378" y="259" text-anchor="middle">2 m</text>
                </g>
            </svg>
            <div class="lc-legend"><span>Camera</span><span>Distance bands</span><span>Visible</span><span>Hidden</span></div>
          </div>
          <div class="lc-meta">
            <div class="lc-kv"><span>Camera X</span><b data-camera-x></b></div>
            <div class="lc-kv"><span>Origin Z</span><b data-origin-z></b></div>
            <div class="lc-kv"><span>Limits (m)</span><b data-limits></b></div>
            <div data-description class="lc-description"></div>
          </div>
        </div>
        <div class="ar-links lc-depth" role="group" aria-label="Inspect a marker at this depth">${picker}</div>
        <div aria-live="polite" aria-atomic="true">
            <div class="lc-values"><div>Unity 6.7<b data-reading="0"></b></div><div>Simulator<b data-reading="1"></b></div></div>
            <div class="lc-detail" data-detail></div>
        </div>
        <figcaption>Top view of five test spheres. Each has a radius of 0.5 m. Readings come from the two recorded runs.</figcaption>
    </figure>`;
}
