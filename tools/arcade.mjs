// Promote only reviewed local standalone scenes. Never copy Lens Studio's
// debug material, editor cache, live player, agent config or absolute paths.
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';
import {openDriver} from './compare-native.mjs';
const folder=readFileSync('Playground/Builds/latest-arcade.txt','utf8').trim();
const samples=['orbit-foundry','lantern-trail','cloud-post','signal-garden','tidepool','prism-relay','hand-lab','beacon-atlas','port-shift','dusk-rally','glasswing','sky-dial','ferry-desk','pocket-rail','glowbrook','field-notes','updraft','breakwater','stride-sync'];
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const results=[];
for(const slug of samples){
    const path=join(folder,slug);
    const report=JSON.parse(readFileSync(join(path,'report.json')));
    assert.ok(report.accepted&&report.signatureVerified&&report.packageBytes<=25000000);
    assert.equal(report.mode,'Standalone');
    assert.equal(hash(join(path,'PolySpecs.spk')),report.sha256);
    const runtime=fromProject(join(path,'Project'),report.physX?{native:openDriver()}:{});
    try{
        runtime.tick(60);
        if(report.physX)assert.ok(runtime.state.physics.world3D);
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
