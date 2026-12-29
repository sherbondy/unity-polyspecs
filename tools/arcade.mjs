// Promote only reviewed local standalone scenes. Never copy Lens Studio's
// debug material, editor cache, live player, agent config or absolute paths.
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';
import {editorOf,matchingEditor} from './unity-version.mjs';
import {openDriver} from './compare-native.mjs';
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
    if(fabric){
        const driver=resolve(process.env.POLYSPECS_CLOTH_DRIVER||'.work/cloth-sdk/host/cloth_driver.node');
        adapter.openCloth=createRequire(import.meta.url)(driver).openCloth;
        assert.equal(typeof adapter.openCloth,'function','Build the native cloth host driver');
    }
    const runtime=fromProject(join(path,'Project'),adapter);
    try{
        runtime.tick(60);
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
