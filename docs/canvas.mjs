import {compareFrames} from '../tools/compare-hands.mjs';

export function dragBoard(){
    return `<section class="drag-board" data-drag-board aria-label="Test a Unity drag">
        <div class="drag-top"><strong>Graphic hit area</strong><output data-drag-state>Ready</output></div>
        <div class="drag-stage">
        <svg viewBox="-145 -82 290 164" role="img" aria-label="A yellow marker on a blue panel. Dashes show the area where a drag can begin.">
            <defs>
                <pattern id="drag-grid" width="10" height="10" patternUnits="userSpaceOnUse"><circle r=".6" fill="#8c9ed9" opacity=".45"/></pattern>
                <linearGradient id="drag-blue" x1="0%" y1="0%" x2="88%" y2="100%">
                    <stop stop-color="#4058a9"/><stop offset="1" stop-color="#293770"/>
                </linearGradient>
            </defs>
            <rect x="-70" y="-45" width="140" height="90" rx="2" fill="url(#drag-blue)" stroke="#93aaff" stroke-width=".65"/>
            <rect x="-145" y="-82" width="290" height="164" fill="url(#drag-grid)"/>
            <path d="M-135 0h270M0-73V73" stroke="#b4c5ff" stroke-width=".3" opacity=".54"/>
            <path d="M127-2.3l4 2.3-4 2.3M-2.3-66l2.3-4 2.3 4" fill="none" stroke="#b5c4eb" stroke-width=".9"/>
            <g fill="#dce4fa" font-size="6" font-family="GeistMono,monospace"><text x="127" y="-6">x</text><text x="5" y="-66">y</text></g>
            <rect data-drag-bounds x="-80" y="-55" width="160" height="110" stroke="#78f1cb" stroke-width=".95" stroke-dasharray="3 2" fill="#78f1cb" fill-opacity=".035"/>
            <path data-drag-link stroke="#ffeb55" stroke-width=".7" stroke-dasharray="1.4 1.8" d="M0 0L14 -9" fill="none"/>
            <g data-drag-marker transform="translate(14 -9)">
                <circle r="8" stroke="#fff39a" stroke-width=".6" fill="#ffea43" fill-opacity=".16"/>
                <circle r="4.6" fill="#ffea43"/><circle r="1.5" fill="#251f06"/>
            </g>
            <circle data-drag-pointer r="3" fill="none" stroke="#fff" stroke-width=".8" opacity="0"/>
        </svg>
        <div class="drag-values"><span>Marker <output data-drag-local>(14, 9)</output></span><span>Target <output data-drag-size>160 × 110</output></span></div>
        </div>
        <div class="drag-tools">
            <label>Hit padding <output data-drag-units>−10</output><input data-drag-pad min="-24" max="24" type="range" value="-10" step="1" aria-label="Hit padding in canvas units"></label>
            <div><button type="button" data-drag-run>Play drag</button><button type="button" data-drag-reset>Reset</button></div>
        </div>
    </section>`;
}

export function frameChart(){
    const data=compareFrames();
    return `<section class="time-study" aria-label="Simulator CPU comparison">
        <div class="drag-top"><strong>Time per translated frame</strong><span>ms · lower is better</span></div>
        <div class="time-bars">`+Object.values(data).map(row=>`<div><div class="time-label"><strong>${row.scene==='HandGestures'?'Gestures':'HandVisualizer'}</strong><b>${row.reduction}% less time</b></div>
            `+['before','after'].map((k,i)=>`<div class="time-row"><span>${i?'0.10':'0.9'}</span><i><span style="width:${row[k].game.median/40*100}%"></span><b style="left:${row[k].game.p95/40*100}%"></b></i>
            <strong>${row[k].game.median.toFixed(1)}<small> / ${row[k].game.p95.toFixed(1)}</small></strong></div>`).join('')+'</div>').join('')+
        `</div><div class="time-key"><span>Median</span><span>95th percentile</span><a href="/reports/hand-frames.json">View raw timings</a></div></section>`;
}
