import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync as read} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,loadExample,polyScreenMapping} from '../tools/runtime.mjs';
import {editorOf} from '../tools/unity-version.mjs';
import {panelInput} from '../docs/web/sky-input.js';

test('Ferry Desk keeps all imported selectors, grouped declarations and per-element inline styles',()=>{
    const {doc}=loadExample('ferry-desk');
    const themes=doc.assets.filter(a=>a.type==='UIElements.ThemeStyleSheet');
    assert.deepEqual(themes.map(t=>t.name).sort(),['UnityDefaultRuntimeTheme','default']);
    const root=themes.find(t=>t.name==='UnityDefaultRuntimeTheme'),base=themes.find(t=>t.name==='default');
    assert.deepEqual(root.fields.imports,[{$asset:doc.assets.indexOf(base)}]);
    const button=base.fields.rules.find(r=>r.parts.length===1&&r.parts[0][1]==='.unity-button');
    assert(button&&Object.keys(base.fields.declarations[button.index]).length>0);
    const sheets=doc.assets.filter(s=>s.type==='UIElements.StyleSheet');
    assert.deepEqual(sheets.map(s=>s.name).sort(),['Daylight','Dusk']);
    for(const {fields:{rules,declarations}} of sheets){
        assert.equal(rules.length,22);
        assert.equal(declarations.length,20);
        assert.equal(new Set(rules.map(r=>r.index)).size,20);
        for(const {index} of rules)assert(Object.keys(declarations[index]).length);
        for(const index of [18,19])assert.equal(rules.filter(r=>r.index===index).length,2);
        const score=selector=>rules.find(r=>r.parts.map(a=>a.slice(1).join('')).join(' ')===selector).specificity;
        assert(score('#Desk Button')<score('#Desk .board'));
        assert(score('#Desk Button:disabled')<score('#Desk .board:disabled'));
        assert(score('#Desk #Party')>score('#Desk .entry .unity-base-text-field__input'));
        assert(declarations[19].backgroundColor);
    }
    const {tick,script}=play('ferry-desk');
    tick(2);
    const g=script('FerryDesk');
    assert(g.message.raw.inline.includes('fontSize'));
    assert(!g.message.raw.inline.includes('color'));
    assert(g.root.children.find(e=>e.name==='Title').raw.inline.includes('unityFontStyleAndWeight'));
    assert(!g.root.children.find(e=>e.name==='Schedule').raw.inline.includes('fontSize'));
    assert.equal(g.message.node.label.size,25);
    assert.equal(g.root.children.find(e=>e.name==='Schedule').node.label.size,21);
});

test('Ferry Desk matches four Editor palettes through ray, poke, keyboard, recycled rows and restart',()=>{
    const proof=JSON.parse(read('Validation/simulator/desk-trace.json','utf8'));
    const trace=read('Validation/Interop/FerryDeskTrace.js','utf8');
    assert.equal(proof.packageId,'dev.polyspecs.desk');
    assert.equal(proof.unity,editorOf());
    assert.equal(proof.errors,0);
    assert.equal(proof.warningCount,0);
    assert(!proof.diagnostics.includes('PS195'));
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    assert.equal(proof.comparison.trace,createHash('sha256').update(trace).digest('hex'));
    const ref=proof.comparison.palettes;
    assert.deepEqual(ref.dark,ref.again);
    assert.notEqual(ref.dark.bg,ref.light.bg);
    assert.notEqual(ref.light.caption,ref.ok.caption);
    for(const state of Object.values(ref))assert.equal(state.size,25);
    for(const rate of [15,30,60,90,120]){
        const {state,tick,script}=play('ferry-desk');
        const {submit}=panelInput(state,polyScreenMapping);
        const messages=[];
        const update=runInNewContext(trace+';polyExtension.beforeTick',{deskReference:ref,print:m=>messages.push(m)});
        for(let frame=0;frame<260;++frame){
            update(state,submit);
            tick(1,1/rate);
        }
        assert.equal(messages.length,1);
        assert.match(messages[0],/three passes and restart PASS$/);
        assert(proof.checkpoints.includes(messages[0].replace('[PolySpecs] ','')));
        assert.equal(script('FerryDesk')['<Restarts>k__BackingField'],1);
        assert.equal(state.exceptionCount,0);
    }
});
