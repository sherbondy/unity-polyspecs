import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from '../tools/probe-comparisons.mjs';

// The same trial drives desktop key events and a scripted mobile keyboard.
// Lengths come from the onValueChanged listener. The nine trailing readings
// in each edit are the field state and the three cumulative callback counts.
export function keyboardSteps(record){
    const sample=record.palmtop;
    assert.equal(record.signatureVerified,true);
    assert.deepEqual(sample.targets,{reference:'StandaloneOSX',scriptTarget:'Android'});
    const summary=comparisons.reader('Palmtop').verify(record,'Validation');
    assert.deepEqual(summary.map(s=>s.count),[4,2,13,14,3]);
    assert(summary.every(s=>s.count===s.equal));
    const data=Buffer.from(sample.lens,'base64');
    assert(data.equals(Buffer.from(sample.desktop,'base64')));
    let offset=(2+summary.length)*4;
    const sections=summary.map(({count})=>Array.from({length:count},()=>{
        const value=data.readFloatLE(offset);
        offset+=4;
        return value;
    }));
    assert.equal(data.length,offset);
    assert.deepEqual(sections[1],[1,0]); // Luna, set without notifying listeners
    let changes=0;
    const edits=sections.slice(2,4).map((part,i)=>{
        const lengths=part.slice(0,-9),totals=part.slice(-3);
        const [length,accepted,duplicate,saved,canceled,focused]=part.slice(-9);
        assert.deepEqual([length,accepted,duplicate,saved,canceled,focused],[8,1,0,1,i,0]);
        changes+=lengths.length;
        assert.deepEqual(totals,[changes,i+1,1]);
        assert.equal(lengths.at(-1),length);
        return {lengths,value:'Lunación',canceled:Boolean(canceled),totals};
    });
    assert.deepEqual(edits[1].totals,sections[4]);
    return edits;
}

export function keyboardTrace(){
    const record=JSON.parse(readFileSync('Validation/simulator/palmtop.json','utf8'));
    const edits=keyboardSteps(record);
    const count=record.palmtop.summary.reduce((n,x)=>n+x.count,0);
    const events=['onValueChanged','onEndEdit','onSubmit'];
    return `<fieldset class="keyboard-trace">
        <legend>TextMesh Pro input replay</legend>
        <div class="key-choice">
            ${edits.map(({canceled},i)=>`<label><input type="radio" name="key-edit" value="${i}" aria-controls="key-step-${i}"${canceled?' checked':''}>${canceled?'2 · Cancel':'1 · Submit'}</label>`).join('')}
        </div>
        ${edits.map(({lengths,value,canceled,totals},i)=>`<div class="key-step" id="key-step-${i}">
            <div class="key-field">
                <span>${canceled?'Second edit':'First edit'}</span>
                <div class="key-string" lang="es">${canceled?value:'Luna'}${canceled?'<s>ción</s>':'<em>ción</em>'}</div>
                <div class="key-lengths" aria-label="Text length after each change">${lengths.map(n=>`<span>${n}</span>`).join('<i aria-hidden="true">→</i>')}</div>
                <span>Characters after each change</span>
            </div>
            <div class="key-outcome"><b>${canceled?'Restored':'Saved'} · ${value}</b>
                <span>${canceled?'Cancel restores the saved value. That change counts, and the submit count stays at one.':'Four letters trigger four changes. Submit saves the value and ends the edit.'}</span></div>
            <dl aria-label="Total callbacks after this edit">${events.map((name,j)=>`<div><dt>${name}</dt><dd>${totals[j]}</dd></div>`).join('')}</dl>
        </div>`).join('')}
        <div class="key-foot"><span>Unity and Simulator matched on ${count} measurements.</span> <a href="/reports/palmtop.json">View report ↗</a></div>
    </fieldset>`;
}
