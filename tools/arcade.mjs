// Promote only reviewed local standalone scenes. Never copy Lens Studio's
// debug material, editor cache, live player, agent config or absolute paths.
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';
import {hand} from './hands.mjs';
import {editorOf,matchingEditor} from './unity-version.mjs';
import {openDriver} from './compare-native.mjs';

// Exercise both halves of a tracked UI callback. The interactor supplies
// Unity's managed model, then the bridge projects the fingertip onto the
// moving graphic. At zero separation, dropping either half loses the press.
function checkHandLab({state,script,tick}){
    const game=script('HandLab');
    tick(2);
    for(const slot of [1,2]){
        const move=depth=>{
            const {x,y,z}=state.world(game.pad.$node).p;
            state.spatial.update(hand(slot,x,y,z-depth,false,{ray:[0,0,-2,0,1,0]}));
            tick(3);
        };
        for(const z of [.22,.12,.08,.05,.02])move(z);
        assert.equal(game.entered,slot,'Expected one hover entry per hand');
        assert.equal(game.taps,slot-1,'Hover must not press the button');
        move(0);
        assert.equal(game.taps,slot,'Expected a click on contact with the graphic plane');
        assert.equal(game.exited,slot-1,'Contact must keep the original hover');
        for(const z of [-.01,.05,.2])move(z);
        assert.equal(game.taps,slot,'Release must not repeat the click');
        assert.equal(game.exited,slot,'Expected one hover exit per hand');
    }
    tick(4);
}

const folder=readFileSync('Playground/Builds/latest-arcade.txt','utf8').trim();
const samples=['orbit-foundry','lantern-trail','cloud-post','signal-garden','tidepool','prism-relay','hand-lab','beacon-atlas','port-shift','dusk-rally','glasswing','sky-dial','ferry-desk','pocket-rail','glowbrook','field-notes','updraft','breakwater','stride-sync','wind-chimes','echo-keys','lightwell'];
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const results=[],editor=editorOf();
for(const slug of samples){
    const path=join(folder,slug);
    const report=JSON.parse(readFileSync(join(path,'report.json')));
    assert.ok(report.accepted&&report.signatureVerified&&report.packageBytes<=25000000);
    assert.equal(report.mode,'Standalone');
    matchingEditor([report],editor);
    assert.equal(hash(join(path,'PolySpecs.spk')),report.sha256);
    const adapter=report.physX?{native:openDriver()}:{};
    const {fabric,resources={},assets=[]}=JSON.parse(readFileSync(join(path,'scene.json')));
    if(['beacon-atlas','cloud-post','field-notes','glowbrook','hand-lab','pocket-rail'].includes(slug)){
        // Test the retained key and target, independent of warnings.
        assert.deepEqual(Object.keys(resources),['one:Object/xrinteractionruntimesettings'],slug);
        const index=resources['one:Object/xrinteractionruntimesettings'].$asset;
        assert(Number.isSafeInteger(index)&&index>=0&&index<assets.length,slug);
        assert.equal(assets[index].type,'XR.Interaction.Toolkit.XRInteractionRuntimeSettings',slug);
    }
    assert(!report.issues.some(issue=>issue.code==='PS325'),slug+' requested an open Resources search');
    assert(!report.issues.some(issue=>issue.code==='PS171'),slug+' contains a fallback material');
    if(fabric){
        const driver=resolve(process.env.POLYSPECS_CLOTH_DRIVER||'.work/cloth-sdk/host/cloth_driver.node');
        adapter.openCloth=createRequire(import.meta.url)(driver).openCloth;
        assert.equal(typeof adapter.openCloth,'function','Build the native cloth host driver');
    }
    const runtime=fromProject(join(path,'Project'),adapter);
    try{
        if(slug==='hand-lab')checkHandLab(runtime);
        else runtime.tick(60);
        assert.equal(runtime.state.exceptionCount,0,slug);
        if(report.physX)assert.ok(runtime.state.physics.world3D);
        if(fabric)assert.ok(runtime.state.fabric);
    }finally{runtime.state.physics.world3D?.close()}
    const result={slug,scriptSha256:hash(join(path,'Project/Assets/Bridge.js')),frames:60};
    for(const k of ['scene','unity','packageId','sha256','packageBytes','signatureVerified','nativeBytes','objects','meshes',
                     'triangles','textures','scripts','methods','issues'])result[k]=report[k];
    results.push(result);
    if(process.argv.includes('--write')){
        const out=join('Examples',slug);
        mkdirSync(out,{recursive:true});
        for(const f of ['scene.json','methods.js'])copyFileSync(join(path,f),join(out,f));
    }
    console.log(slug,report.packageBytes,report.issues.length);
}
if(process.argv.includes('--write'))writeFileSync('Validation/arcade.json',JSON.stringify(results,null,2)+'\n');
