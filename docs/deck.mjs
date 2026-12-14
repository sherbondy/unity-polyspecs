export function raycastInspector(){
    return `<section class="hit-lab" data-hit-lab aria-label="Unity raycast inspector">
    <div class="hit-head"><strong>RaycastAll</strong><output data-hit-total aria-live="polite"></output></div>
    <div class="hit-field">
        <svg data-hit-pad viewBox="-180 -77 360 154" aria-label="Test panel. A mint and blue ribbon overlaps a larger gray background." role="img">
            <defs>
                <pattern id="hit-grid" width="10" height="10" patternUnits="userSpaceOnUse"><circle r=".54" fill="#8091b7" opacity=".48"/></pattern>
                <linearGradient id="hit-gradient"><stop stop-color="#6370ff"/><stop offset="1" stop-color="#59f6cd"/></linearGradient>
                <pattern id="hidden-stripes" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                    <line y2="4" stroke="#a1afff" stroke-width="1.15" opacity=".34"/>
                </pattern>
            </defs>
            <rect x="-180" y="-77" width="360" height="154" fill="url(#hit-grid)"/>
            <rect x="-147" y="-58" width="294" height="116" rx="3" fill="#26384c" stroke="#658098" stroke-width=".75"/>
            <rect x="-128" y="-31" width="256" height="62" fill="url(#hidden-stripes)"/>
            <rect data-hit-ribbon x="-70" y="-31" width="140" height="62" fill="url(#hit-gradient)"/>
            <rect x="-70" y="-45" width="140" height="90" fill="none" stroke="#b7eee4" stroke-width=".75" stroke-dasharray="2 2"/>
            <g data-hit-occluder opacity="0">
                <rect x="-30" y="-30" width="60" height="60" fill="#fd8241" fill-opacity=".4" stroke="#ffb48f"/>
                <rect x="-25" y="-25" width="50" height="50" fill="#28193d" fill-opacity=".54" stroke="#ffdeb8"/>
            </g>
            <path d="M-170 0H170" stroke="#fff" stroke-width=".5" opacity=".68"/>
            <g data-hit-cursor>
                <path d="M0 -67V67" stroke="#ffde36" stroke-width="1.1"/>
                <circle r="7.5" fill="#17203c" stroke="#ffe450" stroke-width="1.25"/>
                <circle r="3" fill="#ffe450"/>
            </g>
        </svg>
        <div class="hit-legend"><span>Background</span><span>Ribbon</span><span>Masked</span></div>
    </div>
    <div class="hit-controls">
        <label>Canvas X <output data-hit-unit>0</output><input type="range" min="-170" max="170" step="1" value="0" aria-label="Canvas X coordinate" data-hit-x></label>
        <div class="hit-choices"><button type="button" data-hit-move="0">Center</button><button type="button" data-hit-move="96">Masked edge</button><button type="button" data-hit-move="162">Outside</button></div>
        <div class="hit-options"><label><input type="checkbox" data-hit-group checked> Block raycasts on ribbon</label>
        <label><input type="checkbox" data-hit-physics> Add physics blockers</label></div>
    </div>
    <div class="hit-results">
        <div><span>Object</span><span>Module</span><span>Depth</span></div>
        <ol data-hit-rows></ol>
        <p data-hit-explain></p>
    </div>
</section>`;
}
