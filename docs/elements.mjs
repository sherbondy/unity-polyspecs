import {readFileSync} from 'node:fs';
import {verifyAccessor} from '../tools/accessor-measures.mjs';
import {esc} from './design.mjs';

// These rectangles come directly from each engine's RecordGrid call.
// The browser never computes tracks or places a card using CSS Grid.
export function elementViewer(){
    const report=JSON.parse(readFileSync('Validation/simulator/accessor.json','utf8'));
    const summary=verifyAccessor(report),q=report.comparison;
    const read=field=>{
        const raw=Buffer.from(q[field],'base64'),values=[];
        let at=0;
        for(const [name,,n] of q.phases){
            if(name==='GridLayout'||name==='GridReplacement'){
                if(n!==33)throw Error('Review the grid recording format');
                const row=Array.from({length:n},(_,i)=>raw.readFloatLE((at+i)*4));
                values.push({tracks:row.slice(2,5),cards:Array.from({length:5},(_,i)=>row.slice(8+i*5,12+i*5))});
            }
            at+=n;
        }
        if(values.length!==2)throw Error('Expected two grid captures');
        return values;
    };
    const data=[read('reference'),read('simulator')];
    return `<section class="action-record card-lab" aria-label="Unity and Lens Studio grid comparison" data-card-lab="${esc(JSON.stringify(data))}">
        <div class="ar-head"><span>Inventory layout</span><span>360 × 240 pt</span></div>
        <div class="card-toggle" role="group" aria-label="Recorded layout">
            <button type="button" data-card-view="0" aria-pressed="true">Equal columns</button>
            <button type="button" data-card-view="1" aria-pressed="false">Mixed widths</button>
        </div>
        <div class="card-workbench">
            <div class="card-sheet">
                <svg viewBox="-5 -22 370 270" role="img" data-card-map aria-label="Recorded card bounds"></svg>
            </div>
            <div class="card-stats">
                <div class="card-pick" role="group" aria-label="Choose a card">
                    ${[...'ABCDE'].map((key,i)=>`<button type="button" data-card-key="${i}" aria-label="Card ${key}" aria-pressed="${i===1}">${key}</button>`).join('')}
                </div>
                <div class="card-measures" aria-live="polite">
                    <strong data-card-name>Card B</strong>
                    <div><span>Unity player</span><b data-card-player></b></div>
                    <div><span>Lens Studio</span><b data-card-lens></b></div>
                    <div><span>Largest difference</span><b data-card-diff></b></div>
                </div>
            </div>
        </div>
        <div class="card-note" data-card-note></div>
        <div class="card-links"><a href="/examples/AccessorTrial.cs.txt">C# measurements</a><a href="/reports/accessor.json">${summary.phases} test phases</a></div>
    </section>`;
}
