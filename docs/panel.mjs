// A local, interactive explanation of panel coordinates. No tracking input.
export function panelDemo(){
    return `<section class="panel-demo" data-mapping aria-label="Panel coordinate simulator">
        <div class="mapping-top"><div class="mapping-ratios" role="group" aria-label="Screen aspect">
        ${[[16,9],[4,3],[1,1],[9,16]].map(([x,y],i)=>'<button type="button" data-ratio="'+x+'/'+y+'" aria-pressed="'+(i===0)+'">'+x+':'+y+'</button>').join('')}
        </div><output data-dim>60 × 33.8 cm</output></div>
        <div class="mapping-plane">
            <svg data-stage viewBox="0 0 92 62" role="img" aria-label="Game panel in front of the viewer. Move the pointer over the panel to see the normalized position.">
                <defs>
                    <linearGradient id="pane" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1c4546"/><stop offset="1" stop-color="#142936"/></linearGradient>
                    <pattern id="panel-dots" width="3" height="3" patternUnits="userSpaceOnUse"><circle r=".1" cx="1.5" cy="1.5" fill="#818aac" opacity=".62"/></pattern>
                </defs>
                <rect width="92" height="62" fill="url(#panel-dots)"/>
                <path d="M46 0V62M0 31H92" stroke="#7883a3" stroke-width=".13" stroke-opacity=".5"/>
                <g data-bounds transform="translate(16,14.125)">
                    <rect data-surface width="60" height="33.75" rx=".32" fill="url(#pane)" stroke="#6eedc7" stroke-width=".19"/>
                    <path data-grid stroke="#64e3cd" stroke-width=".08" stroke-opacity=".6"/>
                    <path data-dashes stroke="#fff" stroke-width=".12" fill="none" stroke-dasharray=".5 .45" opacity=".62"/>
                    <circle data-dot fill="#fff46b" stroke="#0b1220" stroke-width=".44" r=".9"/>
                    <circle data-ring stroke="#fff46b" stroke-width=".18" r="1.62" fill="none"/>
                    <text data-origin fill="#b4bbc8" x="0" y="37.4">0, 0</text>
                    <text data-end x="60" y="-1.8" text-anchor="end" fill="#b4bbc8">1, 1</text>
                </g>
                <line data-beam stroke="#fff17a" stroke-width=".26" stroke-linecap="round" opacity=".82"/>
                <g data-source transform="translate(70,60)"><circle r=".64" fill="#fff17a"/><circle r="1.12" fill="none" stroke="#fff17a" opacity=".4" stroke-width=".14"/></g>
            </svg>
        </div>
        <div class="mapping-values">
            <label>Viewport X <output data-x>0.68</output><input type="range" min="0" max="100" value="68" aria-label="Viewport X" /></label>
            <label>Viewport Y <output data-y>0.64</output><input type="range" min="0" max="100" value="64" aria-label="Viewport Y" /></label>
        </div>
        <div class="mapping-values">
            <label>Distance <output data-depth>112 cm</output><input data-distance type="range" min="25" max="150" value="112" aria-label="Panel distance in centimetres" /></label>
            <label>Tip gap <output data-gap>5 cm</output><input data-separation type="range" min="-1" max="5" step="0.1" value="5" aria-label="Tip gap in centimetres" /></label>
        </div>
        <p class="mapping-tip"><strong data-contact aria-live="polite">Ray</strong> · Move the pointer or adjust either axis. Decrease the gap to touch the panel. Pull back to release. The demo uses the Lens pointer code with a simulated index tip.</p>
    </section>`;
}
