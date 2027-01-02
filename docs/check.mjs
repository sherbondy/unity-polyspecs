// Validate the generated static output without accessing any private host.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {catalog,apiPath,diagnosticIds,bindings,hooks} from './reference.mjs';
import {tree,namespaces} from './binding-tree.mjs';
import {bindingPath,reference} from './bindings.mjs';
import {memberName,splitCall,namespace,namespaceReference,unityReference,sourceRoot} from './symbols.mjs';
import {samples,tabletop} from './content.mjs';
import {surfaceResults} from '../tools/ar-placement.mjs';
import {verifyTideBell,verifyImportedTide} from '../tools/tide-bell.mjs';
import {recordedFilters} from '../tools/compare-filters.mjs';
import {editorOf} from '../tools/unity-version.mjs';
import {checkSummary} from '../tools/release-summary.mjs';
import {clothFrames} from '../tools/cloth-traces.mjs';
import {verifyHingeFrames} from '../tools/hinge-frames.mjs';
import {numericFiles} from './numeric-files.mjs';
import {checkManual} from './check-manual.mjs';
import {recordings} from './recordings.mjs';
import {verifyFlight} from '../tools/particle-trails.mjs';
import {verifyShot} from '../tools/rebinding-shot.mjs';
import {verifyRemapping,verifyInputValues} from '../tools/remapping.mjs';
import {verifyComposition,verifyKeyLayout} from '../tools/composition.mjs';
import {verifyBadge} from '../tools/badge.mjs';
import {verifyControls} from '../tools/managed-controls.mjs';

for(const t of catalog.types)for(const member of t.members){
    assert(member.note.trim(),t.name+'.'+member.name+' has no reference note');
}
const base='docs/dist',routes=new Map(),links=[],files=new Set(),host='https://polyspecs.dev';
let screenshots=0,htmlCount=0,siteBytes=0;
const get=p=>readFileSync(join(base,p),'utf8');
const json=p=>JSON.parse(get(p));
// Rebuild the signed numerical comparisons to verify every published chunk.
// An arbitrary .bin file cannot bypass the public output checks.
const valueChunks=new Map();
const valueCatalog=numericFiles((name,bytes)=>{
    assert(!valueChunks.has(name),name);
    if(name.endsWith('.bin'))valueChunks.set(name,bytes);
    else assert.equal(get(name),bytes,name);
});
assert.equal(valueCatalog.lattice.length,9311);
assert.equal(valueCatalog.compass.length,1060);
function enumerate(relative=''){
    for(const item of readdirSync(join(base,relative),{withFileTypes:true})){
        assert(!item.name.startsWith('.'),item.name);
        const name=join(relative,item.name),url='/'+name;
        if(item.isDirectory()){enumerate(name);continue}
        assert(item.isFile()&&!item.isSymbolicLink(),name);
        if(/^reports\/cloth\/sheet-[0-5]\.bin$/.test(name)){
            assert.equal(statSync(join(base,name)).size,110*143*18);
            siteBytes+=110*143*18;
            continue;
        }
        if(valueChunks.has(name)){
            const bytes=readFileSync(join(base,name));
            assert(bytes.equals(valueChunks.get(name)),'Check '+name);
            valueChunks.delete(name);
            siteBytes+=bytes.length;
            continue;
        }
        assert(/\.(woff2|js|svg|html|txt|css|json|zip|tgz|png|jpg)$/.test(name),'unexpected file '+name);
        files.add(url);
        assert(statSync(join(base,name)).size>0,name);
        siteBytes+=statSync(join(base,name)).size;
        if(/\.(jpg|png|woff2|zip|tgz)$/.test(url))continue;
        const data=get(name);
        assert(!/(?:\/Users\/|\.mcp\.json|trycloudflare\.com|-----BEGIN [A-Z ]*PRIVATE KEY|POLYSPECS_(?:KEY|LAN_KEY)=[a-z0-9]{12,})/i.test(data),'unexpected local data in '+url);
        if(!url.endsWith('.html'))continue;
        const path=url.replace(/index\.html$/,'');
        assert.equal((data.match(/<h1(?:\s[^>]*)?>/g)||[]).length,1,path);
        assert.match(data,/<title>.+?<\/title>/);
        assert(!data.includes('[object Object]')&&!data.includes('href="undefined"'),path);
        assert(!/<a [^>]*>(?:(?!<\/a>)[\s\S])*?<a [^>]*>/i.test(data),'nested link '+path);
        const ids=[...data.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
        assert.equal(new Set(ids).size,ids.length,'duplicate ID '+path);
        routes.set(path,new Set(ids));htmlCount++;
        for(const [,ref] of data.matchAll(/\s(?:href|src)="([^"]+)"/g)){
            assert(/^(\/|#|https:\/\/)/.test(ref),path+' '+ref);
            links.push([path,ref]);
        }
        for(const [image] of data.matchAll(/<img [^>]+src=[^>]+>/g)){
            assert.match(image,/alt="[^"]+"/);screenshots++;
        }
    }
}
enumerate();
assert.equal(valueChunks.size,0,'Missing numerical results');
const recordedCloth=clothFrames(JSON.parse(readFileSync('Validation/simulator/cloth-50.json')));
assert.equal(recordedCloth.length,6);
for(const [index,raw] of recordedCloth.entries()){
    const name='reports/cloth/sheet-'+index+'.bin';
    assert(readFileSync(join(base,name)).equals(raw),'Check '+name);
}
assert(!get('/assets/orbit.js').includes('LensStudio:InternetModule'));
assert(siteBytes<950_000_000,'Leave space below the 1 GB GitHub Pages limit');
const search=json('/assets/search.json');
for(const [title,tag,url] of search){assert(title&&tag&&url);links.push(['/',url])}
assert.equal(search.length,new Set(search.map(row=>row[2])).size);
const broken=[];
for(const [from,to] of links){
    const url=new URL(to,host+from);
    if(url.origin!==host)continue;
    const {pathname:path,hash}=url;
    if(!routes.has(path)&&!files.has(path)||hash&&!routes.get(path)?.has(decodeURIComponent(hash.slice(1))))broken.push([from,to]);
}
assert.deepEqual(broken.slice(0,20),[],'broken links '+JSON.stringify(broken.slice(0,20)));
checkManual(routes,files,links);
for(const type of catalog.types){
    const ids=routes.get(apiPath(type.name));assert(ids,type.name);
    assert(links.some(([from,to])=>from===apiPath(type.name)&&to===type.github),'Missing source link for '+type.name);
    for(const m of type.members)assert(ids.has(m.id),type.name+'.'+m.id);
}
for(const code of diagnosticIds)assert(routes.get('/diagnostics/').has(code),code);
for(const key of ['game-analysis','cockpit','pairing','playerdata','actors','ambient']){
    const file='Validation/'+(key==='game-analysis'?'':'simulator/')+key+'.json';
    assert.deepEqual(json('/reports/'+key+'.json'),JSON.parse(readFileSync(file,'utf8')),file);
}
const projectEvidence=json('/reports/library-results67.json');
assert.deepEqual(projectEvidence,JSON.parse(readFileSync('Validation/unity67-library/results.json','utf8')));
assert.deepEqual(json('/reports/library-imports67.json'),JSON.parse(readFileSync('Validation/unity67-library/imports.json','utf8')));
const coverage=json('/reports/library-declarations67.json');
assert.deepEqual(coverage,JSON.parse(readFileSync('Validation/unity67-library/declarations.json','utf8')));
assert.equal(coverage.player.unity,projectEvidence.unity);
assert.equal(projectEvidence.schema,3);
assert(projectEvidence.unity.startsWith('6000.7.'));
assert.equal(projectEvidence.clients.length,27);
const dependencyPage=get('/packages/index.html');
assert(dependencyPage.includes('Distinct dependencies'));
assert.equal((dependencyPage.match(/<details class="trial"/g)||[]).length,168);
for(const [run,prefix] of [[projectEvidence.editor,''],[projectEvidence.player,'player-']]){
    assert.equal(run.rows.length,84);
    for(const row of run.rows){
        assert(routes.get('/packages/').has(prefix+'sample-'+row.id));
        if(row.blocked||row.unavailable)continue;
        assert.deepEqual(row.frames.map(x=>x.frame),[1,15,30,45,60]);
        assert(row.frames.every(x=>x.differences===0&&!x.surfaces)===row.matched);
        assert(row.executed.entered>0&&row.executed.entered<=row.methods);
        assert(row.executed.reached>0&&row.executed.reached<=row.executed.sites);
        assert(dependencyPage.includes('Validation/unity67-library/simulator/'+(prefix?'render-':'source-')+row.id+'.json'));
    }
    assert(get('/benchmark/index.html').includes(run.totals.matched+' of 84 scenes'));
}
assert.equal((dependencyPage.match(/<details class="trial-client"/g)||[]).length,5);
for(const client of projectEvidence.clients){
    const id='pkg-'+client.id,path='/reports/'+id+'.json',p=json(path);
    assert(dependencyPage.includes('href="'+path+'"'));
    assert.equal(p.label,id);
    assert.equal(createHash('sha256').update(get(path)).digest('hex'),client.receipt);
    assert.equal(p.comparison.metrics.dependencyEntered,client.metrics.dependencyEntered);
    assert(p.comparison.metrics.dependencyEntered>0&&client.metrics.dependencyEntered<=client.dependencyMethods);
}
for(const key of ['webOrigins','webAdapterOrigins','allowInsecureWeb','webResponseBytes','playerProfile'])
    assert(routes.get('/api/buildoptions/').has(key),key);
for(const key of ['apiReferences','managedMethods','playerTarget','callSites'])
    assert(routes.get('/api/buildreport/').has(key),key);
const arcade=json('/reports/arcade.json');
assert.equal(arcade.length,samples.length);
for(const sample of samples){
    assert(routes.has('/samples/'+sample.slug+'/'),sample.slug);
    const build=arcade.find(r=>r.slug===sample.slug);
    const run=json('/reports/arcade/'+sample.slug+'.json');
    assert(run.signatureVerified&&build.signatureVerified&&!run.errors&&build.packageBytes>0&&build.packageBytes<=25_000_000);
    assert.equal(build.packageBytes,run.packageBytes,sample.slug);
    assert.equal(build.sha256,run.packageSha256,sample.slug);
    assert.equal(build.scriptSha256,run.scriptSha256,sample.slug);
    assert(run.checkpoints.some(line=>line.startsWith('60 frames |')),sample.slug);
}
assert.equal((get('/samples/index.html').match(/class="sample-tile"/g)||[]).length,samples.length+1);
for(const dir of ['/','/samples/']){
    const page=get(dir+'index.html');
    assert(page.includes('href="'+tabletop.path+'" data-item="Tide Bell'));
}
{
    const page=get('/tabletop/index.html');
    assert(page.includes('data-tide')&&page.includes('src="/assets/tide-bell.js"'));
    assert(page.includes('/images/tide-unity.png')&&page.includes('/images/tide-lens.jpg'));
    const tide=verifyTideBell(json('/reports/tide-bell.json'));
    assert.deepEqual(tide,verifyTideBell());
    const second=verifyImportedTide(json('/reports/tide-import.json'));
    assert.deepEqual(second,verifyImportedTide());
    assert(page.includes(second.comparison.play.fps.toFixed(3)+' fps')&&page.includes(second.comparison.play.frameMs.p95.toFixed(2)+' ms'));
    const {play}=tide.comparison;
    assert(page.includes(play.fps.toFixed(3)+' fps')&&page.includes(play.frameMs.p95.toFixed(2)+' ms'));
    const surfaces=surfaceResults(kind=>json('/reports/surface-'+kind+'.json'));
    assert.deepEqual(surfaces,surfaceResults());
    assert.deepEqual(json('/reports/tide-session.json'),JSON.parse(readFileSync('Validation/tide-session.json')));
}
const panel=get('/2d/index.html');
assert.ok(panel.includes('data-diff')&&panel.includes('data-mapping'));
assert(panel.includes('data-distance')&&panel.includes('data-separation')&&panel.includes('data-contact'));
assert(get('/input/index.html').includes('data-ray-lab'));
assert(get('/input/index.html').includes('data-pointer-record')&&get('/input/index.html').includes('src="/assets/interactions.js"'));
{
    const page=get('/local-assets/index.html');
    assert(page.includes('data-shelf=')&&page.includes('/assets/shelf.js'));
    assert(page.includes('/reports/shelf.json'));
    const shelf=json('/reports/shelf.json');
    assert.equal(shelf.catalog.version,'4.2.0');
    assert.equal(shelf.comparison.checks,34);
    assert.equal(shelf.comparison.reference,shelf.comparison.simulator);
}
{
    for(const [name,guide,n,count] of [['landfall','local-assets',116,88],['lookout','cameras',368,380],['lifeline','async',18,26],['reel','video',54,120],['projector','video',28,59],['digitizer','input-recording',162,347]]){
        const path='/reports/'+name+'.json',evidence=json(path);
        assert(get('/'+guide+'/index.html').includes(path));
        assert.equal(evidence.unity,'6000.7.1f1');
        assert.equal(evidence.comparison.checks,n);
        assert.equal(evidence.comparison.count,count);
        assert.equal(evidence.comparison.reference,evidence.comparison.simulator);
    }
    assert(get('/cameras/index.html').includes('data-lookout='));
    const fingerPage=get('/touch/index.html'),sample=json('/reports/contact.json');
    assert.equal(sample.comparison.checks,31);
    assert.equal(sample.comparison.count,39);
    assert(fingerPage.includes('/reports/contact.json')&&fingerPage.includes('/reports/touch-samples.json'));
    assert.equal(fingerPage.split('class="touch-tail"').length-1,5);
    assert(get('/input-recording/index.html').includes('/examples/DigitizerTrial.cs.txt'));

    const movies=get('/video/index.html');
    assert(movies.includes('data-movie-fit=')&&movies.includes('/assets/movies.js'));
    assert(movies.includes('/examples/ProjectorTrial.cs.txt')&&movies.includes('/examples/ReelTrial.cs.txt'));
    const page=get('/input-recording/index.html');
    assert(page.includes('data-recording=')&&page.includes('/assets/recording.js'));
    assert(page.includes('InputEventTrace.ReplayController.html'));
    for(const [name,checks,count] of [['recorder',11,112],['playback',119,130]]){
        const path='/reports/'+name+'.json',proof=json(path);
        assert(page.includes(path));
        assert.equal(proof.inputRecorder.version,'6.7.0');
        assert.equal(proof.comparison.checks,checks);
        assert.equal(proof.comparison.count,count);
    }
}
{
    const page=get('/requests/index.html');
    const {runs}=json('/reports/http-evidence.json');
    let count=0;
    for(const [label,record] of Object.entries(runs)){
        const name=label==='protocol'?label:'transport-'+label;
        const receipt=json('/reports/'+name+'.json');
        assert.equal(receipt.label,name);
        assert.equal(receipt.packageSha256,record.packageSha256);
        assert.equal(receipt.unity,record.unity);
        count+=record.checks;
    }
    assert.equal(Object.keys(runs).length,6);
    assert(page.includes('data-protocol=')&&page.includes('/assets/protocol.js'));
    assert(page.includes('/reports/protocol.json'));
    assert(page.includes(count.toLocaleString('en-US')+' checks'));
    assert(page.includes('/reports/transport-transfer.json'));
}
assert(get('/rebinding/index.html').includes('data-picker'));
assert(get('/ui/index.html').includes('data-drag-board'));
assert(get('/volumes/index.html').includes('data-volume-lab'));
assert(get('/volumes/index.html').includes('/assets/volumes.js'));
assert(get('/renderer-features/index.html').includes('data-color-grid'));
{
    const trial=json('/reports/harbor.json');
    assert(trial.signatureVerified&&trial.packageBytes<25_000_000&&!trial.errors);
    for(const text of ['60 frames on the viewfinder and game screen PASS','three distinct captures and reset PASS'])
        assert(trial.checkpoints.some(x=>x.endsWith(text)));
}
assert(get('/renderer-features/index.html').includes('/assets/filters.js'));
{
    const page=get('/renderer-features/index.html');
    for(const id of ['reader','phase','feature','strip','unity','lens'])assert(page.includes('data-pass-'+id));
    for(const id of ['inversion','occlusion'])assert(page.includes('href="/reports/'+id+'.json"'));
}
assert(get('/bindings/unityengine-rendering-rendergraphmodule/index.html').includes('/renderer-features/'));
{
    const comparisons=recordedFilters(),grid=json('/reports/renderer-colors.json');
    assert.equal(Object.keys(comparisons).length,31);
    assert.equal(Object.keys(grid).length,17);
    for(const [key,item] of Object.entries(comparisons)){
        const report=json('/reports/urp-'+key+'.json');
        assert.deepEqual(report.colors.unity,item.unity);
        assert.deepEqual(report.colors.simulator,item.simulator);
        if(grid[key]){
            const {unity,simulator,images,points,peaks}=item;
            assert.deepEqual(grid[key],images?{unity,simulator,images,points,peaks}:{unity,simulator});
            assert.equal(item.colors,images?144:72);
            assert.equal(item.pixels,images?18432:0);
        }
    }
}
assert(get('/terrain/index.html').includes('data-breakwater'));
assert(get('/terrain/index.html').includes('/assets/breakwater.js'));
for(const control of ['Compare your build','aria-label="PolySpecs build report"','Open report','Same path ran','Needs a test','Check report','/usage/#record-calls-in-a-running-lens'])
    assert(get('/engine/index.html').includes(control),control);
assert(get('/bindings/unityengine/index.html').includes('Terrain and heightmaps'));
assert(get('/bindings/unityengine/index.html').includes('TerrainData.SetHeights.html'));
assert(get('/bindings/unityengine-xr-interaction-toolkit-interactors/index.html').includes('Groups and membership'));
assert(get('/bindings/unityengine-xr-interaction-toolkit-interactors/index.html').includes('XRInteractionGroup_focusInteractable'));
assert(get('/controls/index.html').includes('data-updraft'));
assert(get('/controls/index.html').includes('/assets/updraft.js'));
{
    const page=get('/trails/index.html');
    assert(page.includes('data-trail-study')&&page.includes('src="/assets/ribbon-flight.js"'));
    assert(get('/index.html').includes('href="/renderer-features/#split-a-camera-image" aria-label="Render Graph · Compare three color outputs in Unity and Lens Studio"'));
    const output=get('/renderer-features/index.html'),heat=get('/gpu/index.html');
    assert(routes.get('/renderer-features/').has('split-a-camera-image')&&output.includes('data-attachments'));
    assert.equal((output.match(/name="pass-color"/g)||[]).length,4);
    assert(output.includes('href="/reports/trichrome.json"'));
    assert(routes.get('/gpu/').has('inspect-a-compute-heatmap')&&heat.includes('data-heatmap'));
    assert.equal((heat.match(/name="pass-size"/g)||[]).length,4);
    assert(heat.includes('href="/reports/observations/furnace.json"'));
    const keyboard=get('/build/index.html');
    assert(routes.get('/build/').has('trace-a-keyboard-edit')&&keyboard.includes('class="keyboard-trace"'));
    assert.equal((keyboard.match(/name="key-edit"/g)||[]).length,2);
    assert(keyboard.includes('href="/reports/palmtop.json"'));
    assert(routes.get('/input/').has('follow-two-touches')&&get('/input/index.html').includes('data-touch-trace'));
    assert(routes.get('/hands/').has('trace-a-poke')&&get('/hands/index.html').includes('data-poke'));
    assert(routes.get('/animation/').has('compare-a-jump')&&get('/animation/index.html').includes('data-movement'));
    assert(routes.get('/playables/').has('inspect-a-timeline')&&get('/playables/index.html').includes('data-timeline'));
    assert(routes.get('/numerics/').has('follow-the-flock')&&routes.get('/physics-core-2d/').has('compare-pinball'));
    const pane=get('/projects/index.html');
    assert(pane.includes('data-run-lab=')&&pane.includes('data-run-plot'));
    assert(pane.includes('data-run-tab="3" aria-pressed="true">Match 3</button>'));
    for(const id of ['matchmoves','matchglass','matchtouch'])assert(pane.includes('href="/reports/'+id+'.json"'));
    const elements=get('/elements/index.html');
    assert(elements.includes('data-card-lab=')&&elements.includes('data-card-map'));
    assert(elements.includes('href="/reports/accessor.json"')&&elements.includes('href="/examples/AccessorTrial.cs.txt"'));
    const jobs=get('/jobs/index.html');
    assert(jobs.includes('data-seek-lab=')&&jobs.includes('data-seek-stage')&&jobs.includes('data-seek-step'));
    assert(jobs.includes('href="/reports/jobs101.json"')&&jobs.includes('href="/examples/StreamTrial.cs.txt"'));
    for(const id of ['stream','seek1','seek2','seek3','seek4'])assert(jobs.includes('href="/reports/'+id+'.json"'));
    const stations=get('/xr-examples/index.html');
    assert(stations.includes('data-xr-lab=')&&stations.includes('data-xr-selected')&&stations.includes('data-xr-plane'));
    for(const id of ['01','02','03','04','08','09'])assert(stations.includes('href="/reports/station'+id+'.json"'));
    const games=get('/games/index.html');
    assert(games.includes('data-game-lab')&&games.includes('data-game-json'));
    assert(games.includes('data-reference')&&games.includes('data-accuracy'));
    for(const source of ['scene-order','simulator/sequence','simulator/hierarchy','simulator/duration',
        'simulator/bodies-native','simulator/bodies-script','simulator/relay']){
        const path=source.split('/').at(-1);
        assert.deepEqual(json('/reports/'+path+'.json'),JSON.parse(readFileSync('Validation/'+source+'.json')));
    }
    assert(games.includes('Ticks to first point')&&games.includes('Foosball'));
    for(const id of ['stars','barrage','pitch','merchant','descent','labyrinth','matchroom']){
        assert(games.includes('/reports/'+id+'.json'));
        assert.deepEqual(json('/reports/'+id+'.json'),JSON.parse(readFileSync('Validation/simulator/'+id+'.json')));
    }
    const lab=get('/multiplayer/index.html');
    assert(lab.includes('data-camera-lab')&&lab.includes('data-camera-data'));
    assert.equal(lab.match(/data-moment="/g).length,3);
    assert.equal(lab.match(/data-layout="/g).length,8);
    assert(lab.includes('256 / 256 pixels agree')&&lab.includes('SplitScreenCar'));
    assert(lab.includes('/reports/axle.json')&&lab.includes('/reports/magnets.json'));
    const bundles=get('/asset-bundles/index.html');
    assert(bundles.includes('data-gantry')&&bundles.includes('data-g-step=\"5\"'));
    const physics=get('/physics/index.html');
    assert(physics.includes('data-pose-study')&&physics.includes('data-pose-step'));
    for(const name of ['planar-player','planar-simulator']){
        assert.deepEqual(json('/reports/'+name+'.json'),JSON.parse(readFileSync('Validation/'+name+'.json','utf8')));
    }
    const data=JSON.parse(page.match(/<script type="application\/json" data-frames>(.*?)<\/script>/)[1]);
    const ref=json('/reports/ribbon-flight-reference.json');
    assert.deepEqual(ref,JSON.parse(readFileSync('Validation/ribbon-flight.json','utf8')));
    assert(get('/audio/index.html').includes('href="/examples/ToneGenerator.cs.txt"'));
    assert.equal(get('/examples/RibbonFlight.cs.txt'),readFileSync('Validation/Runtime/RibbonFlight.cs','utf8'));
    const run=verifyFlight(json('/reports/ribbon-flight.json'));
    verifyShot(json('/reports/rebinding-shot.json'));
    assert.equal(data.length,12);
    assert.equal(run.comparison.observed.length,data.length*2);
    for(const [i,row] of data.entries()){
        const f=ref.frames[i];
        assert.equal(row.tick,f.tick);
        assert.equal(row.particles,f.jetCount+f.ribbonCount);
        assert.equal(row.vertices,f.jet.v.length+f.ribbon.v.length);
        for(const [j,mesh] of [f.ribbon,f.jet,f.heads].entries()){
            const m=row.meshes[j];
            assert.deepEqual(m.indices,mesh.i);
            assert.equal(m.points.length,mesh.v.length);
            m.points.forEach((p,k)=>{
                assert.equal(p.length,8);
                const expected=[...mesh.v[k].slice(0,2),...mesh.c[k],...mesh.uv[k]];
                assert(p.every((x,axis)=>Math.abs(expected[axis]-x)<.000001));
            });
        }
    }
}
{
    const page=get('/interactions/index.html');
    assert(page.includes('data-action-record')&&page.includes('src="/assets/interactions.js"'));
    for(const key of ['CompositeBindingsTrial','InteractionQueueTrial'])
        assert.equal(get('/examples/'+key+'.cs.txt'),readFileSync('Validation/Runtime/'+key+'.cs','utf8'));
    for(const key of ['controlpaths','compositebindings','interactionqueue','shortcut','rayvalues'])
        assert.deepEqual(json('/reports/'+key+'.json'),JSON.parse(readFileSync('Validation/simulator/'+key+'.json')));
}
{
    const page=get('/input-menus/index.html');
    assert(page.includes('data-control-demo')&&page.includes('src="/assets/input-menus.js"'));
    const demo=JSON.parse(page.match(/<script type="application\/json" data-samples>(.*?)<\/script>/)[1]);
    const game=verifyRemapping(json('/reports/remapping.json'));
    verifyInputValues(json('/reports/parameters.json'));
    for(const name of ['remapping','parameters']){
        assert(page.includes('/reports/'+name+'-reference.json')&&page.includes('/reports/'+name+'.json'));
        assert.deepEqual(json('/reports/'+name+'-reference.json'),JSON.parse(readFileSync('Validation/'+name+'.json','utf8')));
    }
    assert.equal(demo.length,25);
    assert.deepEqual(demo.map(s=>s.unity),json('/reports/remapping-reference.json').frames);
    assert.deepEqual(demo.map(s=>s.lens),game.comparison.observed.frames);
}
{
    const page=get('/composition/index.html');
    assert(page.includes('data-typing')&&page.includes('data-keys')&&page.includes('src="/assets/composition.js"'));
    assert.equal((page.match(/<option value="\d+" data-name=/g)||[]).length,126);
    assert(page.includes('/reports/composition-reference.json')&&page.includes('/reports/composition.json'));
    assert.deepEqual(json('/reports/composition-reference.json'),JSON.parse(readFileSync('Validation/composition.json','utf8')));
    assert.equal(get('/examples/BadgeValidator.cs.txt'),readFileSync('Validation/Runtime/BadgeValidator.cs','utf8'));
    verifyComposition(json('/reports/composition.json'));
    verifyKeyLayout(json('/reports/keylayout.json'));
    verifyBadge(json('/reports/badge.json'));
    for(const name of ['ui-selection','ui-choices','ui-keycaps'])verifyControls(name,json('/reports/'+name+'.json'));
    const live=json('/reports/live-entry.json');
    assert.deepEqual(live,JSON.parse(readFileSync('Validation/live-entry.json','utf8')));
    assert.equal(live.unity,editorOf());
    assert.equal(live.hardware,false);
    assert.equal(live.signatureVerified,true);
    assert.deepEqual(live.cases.map(c=>[c.mode,c.sceneCount,c.opened]),[['keyboard',1,3],['multiline',1,1],['badge',1,2]]);
    assert(live.cases[0].linked===3&&live.cases[0].replay&&live.cases[0].validated);
    assert(live.cases[1].selection&&live.cases[1].filtered&&live.cases[1].newline&&live.cases[1].composition);
    assert(live.cases[2].readOnly&&live.cases[2].validations===10&&live.cases[2].submits===1);
}
assert(get('/performance/index.html').includes('FrameTimingManager'));
{
    const page=get('/performance/index.html');
    const records=page.match(/<script type="application\/json" data-timing>(.*?)<\/script>/);
    assert(records,'Recordings are missing from the performance guide');
    const sets=JSON.parse(records[1]);
    assert.deepEqual(sets,JSON.parse(JSON.stringify(recordings().sets)));
    assert.deepEqual(sets.map(s=>s.rows.length),[8,8,6,6,7,10,6,4,94,5,12]);
    assert.equal((page.match(/data-flight data-series=/g)||[]).length,2);
    const reports=new Map();
    for(const {rows} of sets)for(const {report,first,entries,summary} of rows){
        if(!reports.has(report))reports.set(report,json('/reports/'+report+'.json').comparison);
        const source=reports.get(report);
        assert.deepEqual(entries,source.entries.slice(first-1,first-1+entries.length));
        assert.equal(summary.count,entries.length);
        assert(summary.slowest>=1&&summary.slowest<=entries.length);
    }
    assert.equal(reports.size,36);
}
assert(get('/bindings/unityengine/index.html').includes('Quality and diagnostics'));
for(const [slug,poses,size,bound] of [['controls',46,59,1.2e-7],['sockets',10,26,0],['focus',25,28,0]]){
    const a=json('/reports/xri-'+slug+'.json'),b=json('/reports/'+slug+'.json');
    assert.equal(a.packageSha256,b.packageSha256);
    assert.equal(a.scriptSha256,b.scriptSha256);
    assert.equal(a.inputs,poses);assert.equal(a.fields,size);
    assert.equal(a.comparisons,poses*size);assert.equal(a.snapshots.length,poses);
    assert.equal(a.schedules.length,4);
    assert(a.schedules.every(r=>r.peak>=0&&r.peak<=bound));
    assert(a.schedules.some(r=>r.hz.length>1));
}
assert(get('/cameras/index.html').includes('data-field-notes'));
assert(get('/cameras/index.html').includes('/assets/fieldnotes.js'));
assert(get('/bindings/unityengine/index.html').includes('Projection and clipping'));
assert(get('/bindings/unityengine-rendering/index.html').includes('Render targets and copies'));
assert(get('/navigation/index.html').includes('data-brook'));
assert(get('/navigation/index.html').includes('/assets/brook.js'));
assert(get('/navigation/index.html').includes('id="play-glowbrook"'));
assert.equal(json('/reports/navigation-motion.json').frames,3590);
assert(get('/animation/index.html').includes('data-blend-study'));
assert(get('/animation/index.html').includes('id="choose-a-blend-tree"'));
assert(get('/animation/index.html').includes('/reports/cue-sheet.json'));
assert(get('/humanoid/index.html').includes('data-stride'));
assert(get('/humanoid/index.html').includes('/assets/stride.js'));
assert(get('/humanoid/index.html').includes('id="race-the-walkers"'));
assert.deepEqual(json('/reports/stride.json').rigs.map(r=>r.frames),[121,121]);
assert(get('/samples/stride-sync/index.html').includes('stride-lens.jpg'));
assert(get('/playables/index.html').includes('data-rail'));
assert(get('/playables/index.html').includes('/assets/rail.js'));
assert(get('/playables/index.html').includes('id="drive-pocket-rail"'));
assert(get('/toolkit/index.html').includes('data-sky'));
assert(get('/toolkit/index.html').includes('data-panel-samples'));
assert(get('/toolkit/index.html').includes('id=\"compare-panel-filters\"'));
const filterSamples=JSON.parse(get('/reports/panel-samples.json'));
assert.deepEqual(filterSamples.runs.map(set=>set.rows.length),[15,14]);
for(const trial of filterSamples.runs){
    assert(get(trial.report));
    for(const row of trial.rows)assert.deepEqual(row.images.map(code=>Buffer.from(code,'base64').length),[1560,1560]);
}
assert(get('/toolkit/index.html').includes('/assets/sky.js'));
assert(get('/toolkit/index.html').includes('id="play-sky-dial"'));
assert(get('/forms/index.html').includes('id="play-ferry-desk"'));
assert(get('/forms/index.html').includes('data-ferry-desk'));
for(const [slug, guide] of [
    ['networking','/requests/'],['audio','/audio/'],['jobs','/compute/#move-a-group-of-transforms']
]){
    const page=get('/bindings/unityengine-'+slug+'/index.html');
    assert(page.includes('href="'+guide+'"'),slug);
    assert(page.includes('data-namespace-doc href="https://docs.unity3d.com/'),slug);
}
assert(get('/requests/index.html').includes('href="/api/buildoptions/#webOrigins"'));
assert(routes.get('/api/buildoptions/').has('webOrigins'));
for(const [name, expected] of [
    ['requests','GET, completion order, 404 and abort'],
    ['cues','20 playback checks, four original scripts, two silent tracks'],
    ['muted','20 playback checks, four original scripts, metadata only'],
    ['transform-jobs','invalid transforms and dependencies'],
    ['guide-read','two shifted transforms, one shot and public icon']
]){
    const run=json('/reports/'+name+'.json');
    assert.equal(run.label,name);
    assert.equal(run.mode,'Standalone');
    assert.equal(run.runner,'Lens Studio Simulator');
    assert(run.signatureVerified&&run.packageBytes>0&&run.packageBytes<=25_000_000,name);
    assert.equal(run.errors,0,name);
    assert.equal(run.warningCount,0,name);
    assert(run.checkpoints.some(line=>line.startsWith('60 frames |')),name);
    assert(run.checkpoints.some(line=>line.endsWith(expected+' PASS')),name);
}
assert(get('/bindings/unityengine-uielements-experimental/index.html').includes('/forms/'));
assert(get('/bindings/unityengine-uielements/index.html').includes('/forms/'));
const gallery=get('/ui/index.html');
assert(gallery.includes('data-hit-lab')&&gallery.includes('data-hit-physics'));
assert.equal((gallery.match(/data-chapter=/g)||[]).length,12);
for(const name of ['pictures','canvas-masks'])for(const option of ['','-layers']){
    const report=json('/reports/'+name+option+'.json');
    assert.equal(report.linearTransparency,!!option);
    const run=json('/reports/'+name+option+'-simulator.json');
    assert(run.signatureVerified&&!run.errors&&run.checkpoints.some(line=>line.endsWith(' PASS')));
    for(const chart of report.charts){
        assert(gallery.includes('data-chapter="'+chart.name+'" data-layer="'+Number(!!option)+'"'));
        assert(chart.regions.every(r=>r.coverageDisagreements===0));
    }
}
for(const name of ['scroll','transitions','choices']){
    const run=json('/reports/'+name+'.json');
    assert(run.signatureVerified&&!run.errors&&run.checkpoints.some(line=>line.endsWith(' PASS')));
}
assert(get('/ui/index.html').includes('/assets/canvas.js'));
assert(!get('/rigs/index.html').includes('/assets/canvas.js'));
const rigPage=get('/rigs/index.html');
assert(rigPage.includes('class="rig-study"'));
for(const name of ['visualizer','gestures']){
    const rig=json('/reports/xr-'+name+'.json');
    for(const key of ['objects','triangles','scripts'])
        assert(rigPage.includes('<strong>'+rig[key].toLocaleString('en-US')+'</strong>'),name+' '+key);
}
const handFrames=json('/reports/hand-frames.json');
for(const scene of Object.values(handFrames.scenes)){
    const {before,after}=scene;
    assert.equal(before.sceneSha256,after.sceneSha256);
    assert.equal(before.runs.length,3);
    assert.equal(after.runs.length,3);
    for(const entry of [...before.runs,...after.runs]){
        assert.equal(entry.game.count,120);
        assert.equal(entry.hands.count,240);
    }
}
for(const [name,marker] of [['graphics','nested canvas alpha PASS'],['canvas-space','native drag outside board PASS']]){
    const report=json('/reports/'+name+'.json');
    assert(report.signatureVerified&&report.checkpoints.some(line=>line.includes(marker)));
}
assert(get('/physics/index.html').includes('data-cast-lab'));
assert(get('/physics/index.html').includes('data-port-replay'));
verifyHingeFrames(json('/reports/hingeframes.json'),get('/reports/hinge-frames.json'));
assert(get('/physics/index.html').includes('data-rally'));
const rally=json('/reports/rally-motion.json');
for(const [field,file] of [['sceneSha256','scene.json'],['methodsSha256','methods.js']])
    assert.equal(rally[field],createHash('sha256').update(readFileSync('Examples/dusk-rally/'+file)).digest('hex'));
for(const [key,file] of [['loaded','rally-unity'],['instantiated','rally-clone-unity']]){
    const {stats,forward,stops,drive,braking}=rally[key];
    const original=get('/reports/'+file+'.json'),reference=JSON.parse(original);
    assert.equal(stats.sha256,createHash('sha256').update(original).digest('hex'));
    assert.equal(reference.instantiated,key==='instantiated');
    assert.equal(forward.length,151);
    assert.equal(drive.length,151);
    assert.equal(stops.length,91);
    assert.equal(braking.length,91);
    assert.equal(stats.contactsMatched,484);
    assert.equal(stats.matchingArrival,91);
    assert.equal(stats.matchingStation,91);
    assert.equal(stats.matchingZone,91);
    assert.equal(stats.passes,32);
    for(const [i,row] of stops.entries()){
        const u=reference.stops[i];
        assert.equal(row[0],1200+i*20);
        assert.equal(row[2],Math.round(u.rest.chassis.x*1000));
        assert.equal(row[3],u.arrival*20);
        assert.equal(row[4],row[3]);
        assert.equal(row[5],+u.inZone);
        assert.equal(row[6],row[5]);
        assert.equal(row[7],u.station);
        assert.equal(row[8],u.station);
        assert.equal(!!u.station,row[0]>=1860&&row[0]<=2480);
        assert.equal(braking[i].length,60);
        assert.equal(braking[i].at(-1)[0],row[1]);
        assert(row[9]<=stats.maxChassisMm);
    }
    for(const pose of drive.concat(braking.flat()))
        assert(pose.length===9&&pose.every(Number.isInteger));
}
const portText=get('/physics/index.html');
for(const cloned of [false,true]){
    const stem=cloned?'port-clone':'port';
    assert(portText.includes('data-crane="'+stem+'"'));
    const motion=json('/reports/'+stem+'-motion.json');
    assert.equal(motion.instantiated,cloned);
    for(const [field,file] of [['sceneSha256','scene.json'],['methodsSha256','methods.js']]){
        assert.equal(motion[field],createHash('sha256').update(readFileSync('Examples/port-shift/'+file)).digest('hex'));
    }
    assert.equal(motion.rows.length,240);
    assert.equal(motion.hz,50);
    const comparison=motion.comparison;
    const unityPort=json('/reports/'+stem+'-unity.json');
    assert.equal(comparison.sha256,createHash('sha256').update(get('/reports/'+stem+'-unity.json')).digest('hex'));
    assert.equal(comparison.unity,unityPort.version);
    assert.equal(unityPort.instantiated,cloned);
    assert.equal(comparison.matchingScore,motion.rows.length);
    assert.equal(comparison.matchingGuide,motion.rows.length);
    assert.equal(comparison.matchingContactStep,motion.rows.length);
    assert(comparison.maxLaunchMm<1&&comparison.maxGuideMm<1);
    assert(comparison.maxArrivalMm<=5&&comparison.maxAngleDegrees<=3);
    for(const [k,row] of motion.rows.entries()){
        assert.equal(row.t,100+20*k);
        const unity=unityPort.rows[k];
        assert.equal(row.t,unity.step*20);
        assert.equal(row.aligned,unity.aligned);
        assert.equal(row.result==='Delivered',!!unity.score);
        assert.equal(row.contacts[0][0],unity.contact);
        assert.deepEqual(row.unity,[Math.round(unity.arrival.x*1000),Math.round(unity.arrival.y*1000),Math.round(unity.finalAngle*10)].map(n=>n||0));
        assert(row.errorMm<=comparison.maxArrivalMm&&row.angleErrorDegrees<=comparison.maxAngleDegrees);
        assert(row.contacts.length);
        const step=row.contacts[0][0],x=row.path[step][3];
        assert.equal(row.path.length,step+2);
        for(const p of row.path)assert(p.length===6&&p.every(Number.isInteger));
        for(const c of row.contacts)assert(c.every(Number.isInteger)&&c[0]<=step+1&&[1,2,3].includes(c[1]));
        const hit=row.contacts.some(c=>c[0]===step&&c[1]===1);
        if(hit&&Math.abs(x+323)<108)assert.equal(row.result,'Delivered');
        if(!hit||Math.abs(x+323)>108)assert.equal(row.result,'Missed');
        if(row.aligned)assert.equal(row.result,'Delivered');
    }
    assert.equal(motion.rows.filter(r=>r.aligned).length,37);
    assert.equal(motion.rows.filter(r=>r.result==='Delivered').length,40);
    const twoDocks=motion.rows.find(r=>r.t===2360);
    const order=[[9,1,-175,-278],[9,2,-148,-278]];
    assert.deepEqual(twoDocks.contacts,cloned?order.reverse():order);
    assert.deepEqual(motion.rows.find(r=>r.t===2240).contacts.map(c=>c.slice(0,2)),[[9,2],[10,1]]);
    assert.equal(comparison.within1mm,motion.rows.filter(r=>r.errorMm<=1).length);
    assert.equal(comparison.within1deg,motion.rows.filter(r=>r.angleErrorDegrees<=1).length);
    const start=portText.lastIndexOf('href="/reports/'+stem+'-motion.json"');
    assert(start>=0);
    const line=portText.slice(start,portText.indexOf('</tr>',start));
    const cells=[...line.matchAll(/<td>([^<>]+)<\/td>/g)].map(m=>m[1]);
    assert.deepEqual(cells,[comparison.within1mm+' of 240',comparison.within1deg+' of 240',
        comparison.maxArrivalMm.toFixed(3)+' mm',comparison.maxAngleDegrees.toFixed(3)+'°']);
    assert.equal(twoDocks.result,'Delivered');
    assert.equal(motion.rows.find(r=>r.t===2340).result,'Missed');
}
const casts=json('/reports/casts.json'),physics=json('/reports/physics.json');
assert.equal(casts.targets.length,6);
assert.equal(casts.rows.length,360);
const deltas=casts.rows.flatMap(row=>row.hits.filter(Boolean).map(hit=>Math.abs(hit.unity-hit.portable)*1000));
const worst=casts.rows[casts.largest.i].hits[casts.largest.shape];
assert.equal(Math.max(...deltas),Math.abs(worst.unity-worst.portable)*1000);
assert.equal(deltas.length,Object.values(physics.casts2D).reduce((s,item)=>s+item.hits,0));
assert.equal(deltas.filter(x=>x<=1).length,Object.values(physics.casts2D).reduce((s,item)=>s+item.distancesWithin1mm,0));
const sheets=json('/reports/billboards.json');
assert.equal(sheets.scriptSha256,json('/reports/sheets.json').scriptSha256);
assert.equal(sheets.unity.length,288);
assert.equal(sheets.simulator.length,288);
for(let i=0;i<288;i++){
    assert.equal(sheets.unity[i].length,12);
    assert.equal(sheets.simulator[i].length,12);
    assert(sheets.unity[i].every((x,j)=>Math.abs(x-sheets.simulator[i][j])<.000001));
}
assert(get('/effects/index.html').includes('data-billboards'));
for(const [name,count] of [['gem-scenes',23],['gem-swipe',23],['harvest-scenes',30],['harvest-walk',30]]){
    const {diagnostics}=json('/reports/'+name+'.json');
    assert(!diagnostics.includes('PS154'),name+' needs a fresh effect bake');
    assert.equal(diagnostics.filter(id=>id==='PS155').length,count,name+' baked effects');
}
const effects=json('/reports/gem-effects.json');
assert.equal(effects.scriptSha256,json('/reports/gem-swipe.json').scriptSha256);
assert.equal(effects.packageSha256,json('/reports/gem-swipe.json').packageSha256);
assert(Number.isSafeInteger(effects.cycles)&&effects.cycles>=6);
assert.equal(effects.runs.length,effects.cycles*2);
assert.equal(effects.successfulSwipes,effects.runs.length);
for(const backend of ['portable','NDK'])
    assert.deepEqual(effects.runs.filter(r=>r.backend===backend).map(row=>row.cycle),
        Array.from({length:effects.cycles},(_,i)=>i+1));
assert(effects.runs.every(r=>[r.holdFrames,r.refractionFrames,r.legalMoves].every(n=>Number.isSafeInteger(n)&&n>0)));
for(const {progress} of effects.runs){
    assert.deepEqual(progress[0],[0,0,0]);
    assert(progress.every(([step],i)=>!i||step>=progress[i-1][0]));
    assert.deepEqual([...new Set(progress.map(row=>row[0]))],[0,1,2,3,4,5,6,7]);
    assert(progress.every(([step,frame,ms],i)=>[step,frame,ms].every(Number.isInteger)&&ms>=0&&ms<36000&&
        (!i||frame>progress[i-1][1]&&ms>=progress[i-1][2])));
}
const delta=json('/reports/live-material.json');
assert.equal(delta.acknowledged,27);assert.equal(delta.steps.length,27);
assert.deepEqual([delta.contactDown,delta.contactMove,delta.contactUp,delta.contactCanceled],[4,1,1,3]);
assert(get('/touch/index.html').includes('data-touch-view'));
assert(get('/usage/index.html').includes('data-usage-view'));
const contacts=json('/reports/touch-reference.json');
assert.equal(contacts.frames.length,29);
assert.equal(contacts.frames.reduce((sum,f)=>sum+f.actions.length,0),105);
const touchFields=['active','fingers','controls','changes','actions'];
assert.equal(contacts.frames.flatMap(f=>touchFields.flatMap(k=>f[k])).reduce((count,row)=>count+row.values.length,0),3980);
assert.equal((get('/objects/index.html').match(/class="life-frame frame-/g)||[]).length,4);
for(const [name,marker] of [
    ['primitive','66 Unity values PASS'],['kit-pulse','both scripts removed PASS'],
    ['spawn','211 Unity script and asset lifecycle values PASS'],
    ['factory','Required Box2D body, disabled receiver and repeated script references PASS'],
    ['workshop','12 scripts removed | 4116 indices | 8400 scalars'],
    ['touches','3980 Unity values PASS'],['touchlab','marker reuse and canvas timeout PASS'],
    ['graph','1781 clock and callback comparisons PASS'],['clocks','210 lifecycle checks PASS'],
    ['clips','192 transforms, peak'],['overrides','overrides, 24 positions and runtime component PASS'],
    ['machine','461 state, blend and pose checks PASS'],['director','402 timeline observations PASS'],
    ['layers','320 masked values, 18 marker and track checks PASS'],['tracks','1968 values, peak'],
    ['mix','1040 mixer values, clip advanced PASS'],['lever','hover, pinch, scrub, signal, release and tracking loss PASS'],
    ['pose','215 type and rotation checks, peak'],['palette','157 colors, 1102 checks, peak'],
    ['nav','898 queries and route values, peak'],['walk','six metres, acceleration, brake and arrival PASS'],
    ['bake','133 values, remove bridge, rebuild and reconnect PASS'],
    ['sources','149 values, mesh, collider and modifier rebuild PASS'],
    ['crossing','two agents, moving gate, carved detour and open route PASS'],
    ['islands','custom link, Timeline, roaming and surface reactivation PASS'],
    ['kit-brook','four crossings, three fireflies, home and reset PASS'],
    ['kit-photo','ray, poke, zoom out, three distinct captures and reset PASS'],
    ['channel','two brush strokes, raycasts and restored asset PASS'],
    ['stride-motion','two Avatars, one clip, cancel, pinch, poke, finish and reset PASS'],
    ['kit-well','3 circuits, 15 ray and 15 poke choices, hint, undo, reset and replay PASS'],
    ['kit-echo','3 rounds, 12 answers, retry, replay, spectrum, ray and poke reset PASS'],
    ['kit-chimes','3 cloth contacts, ray, calm and poke reset PASS'],
    ['kit-stride','two Avatars, one clip, cancel, pinch, poke, finish and reset PASS'],
    ['kit-breakwater','focus, hint, cancelled pinch, two hands, poke, reset and three crossings PASS'],
    ['highland','elevations, layers, holes, raycasts, resize and neighbors PASS'],
    ['granite','16 mesh recooks, convex clone and native landing PASS'],
    ['ridge','211 Unity values, terrain edits, Recast and PhysX PASS'],
    ['summit','source tags, display, wheel, 750 mesh coordinates'],
    ['focus','25 transitions, 700 comparisons, peak 0 PASS'],
    ['kit-updraft','hover, cancelled drag, two hands, ray, poke, midair reset and 3 deliveries PASS'],
    ['controls','46 poses, 2714 comparisons'],['sockets','10 steps, 260 comparisons, peak 0 PASS'],
    ['tiers','8 original scripts, 19 checks, per-camera detail, culling, orbit and pinch PASS'],
    ['profile','61 Unity settings, 28 checks, timed scopes, focus and quit veto PASS'],
    ['detail','12 Unity pixels, quality bias, maximum LOD, scale and restore PASS'],
    ['sketch','22 span values, selection, solids, duration and depth PASS'],
    ['matrixboard','39 matrixboard values, peak'],
    ['optics','3249 camera values, peak'],['targets','601 target values, peak'],
    ['commands','76 command values, peak'],['paletteinfo','210 paletteinfo values, peak'],
    ['pipeline','15 pipeline values, peak'],['batch','50 pixels, ten draws, instances, property blocks and removal PASS'],
    ['stack','30 pixels, overlay order, disable, depth, clear and restore PASS'],
    ['aperture','175 pixel samples, two targets, depth, layers and perspective'],
    ['shift','two physical gates, frustum and orthographic offset PASS'],
    ['mosaic','six source components, resize, crop, point sampling and overlays PASS'],
    ['looking','mirror matrices, five color samples, mesh cut and release PASS'],
    ['rail-play','pinch, poke, five parcels, win and reset PASS'],['kit-rail','pinch, poke, five parcels, win and reset PASS'],
    ['desk-trace','three passes and restart PASS'],['kit-desk','three passes and restart PASS'],
    ['entry','10 events, two typed fields, ray, poke and ticket PASS'],
    ['metro','36 animation values, focus, confirm and timed dismissal PASS'],
    ['manifest','144 rows, 7 elements, 15 binds, 8 unbinds, pin by ray and poke PASS'],
    ['manifest','64 pixel steps, Unity viewport and callback positions PASS'],
    ['sky-trace','three links and restart PASS'],['kit-sky','three links and restart PASS'],
    ['views','630 binding comparisons PASS'],['paint','120 bars, 4 shapes, 6 paints, 150 frames PASS'],
    ['paint','four projected corners in view PASS'],
    ['glasswing-trace','five blooms and reset PASS'],['kit-wing','60 frames |']]){
    const report=json('/reports/'+name+'.json');
    assert(report.signatureVerified&&!report.errors&&report.checkpoints.some(line=>line.includes(marker)));
}
{
    const p=json('/reports/painting.json'),run=json('/reports/paint.json');
    assert.equal(p.packageSha256,run.packageSha256);
    assert.equal(p.scriptSha256,run.scriptSha256);
    assert.equal(p.schedules.length,4);
    assert(p.schedules.every(s=>s.frames===150&&s.callbacks===6));
    assert.deepEqual(p.frames.map(x=>x.frame),[1,6,34,46,150]);
    for(const {frame,shapes,graph} of p.frames){
        assert(graph.inkOverlap>.9985&&graph.unionPixels>=1600&&graph.meanByteError<1.5);
        if(frame===34||frame===46)assert.equal(shapes.unionPixels,0);
        else assert(shapes.inkOverlap>.9978&&shapes.unionPixels>60000);
        assert(shapes.meanByteError<.5);
    }
}
for(const [label,count,triangles] of [['kit-pulse',1,12],['primitive',6,1894]]){
    const proof=json('/reports/'+label+'.json');
    assert(!proof.warningCount&&!proof.diagnostics.length&&proof.meshCount===count&&proof.triangles===triangles,label);
}
// Match the plotted positions to the signed export and check all channels,
// including Z and the two curves that can overlap in the projected replay.
for(const [key,marker] of [
    ['remap','45 binding checks, 28 labels and 4 operations'],['routes','4 notification modes and 120 comparisons'],
    ['actions','5 presses | 5 releases | right pinch'],['kit-picker','save, restore, cancel and disable'],
    ['kit-pick','ScreenPick and Signal examples, triangle and two queries'],
    ['deck','Indexed gradient, five stream checks and ten UI and physics queries'],
    ['typepanel','Wayfinding layout, font and shadow checks with 1296 Unity labels'],
    ['menu','Menu selection, submit, ray, poke and frame geometry'],
    ['buffers','184 Unity values PASS'],['numeric','178 Unity values'],
    ['jobs','182 job observations'],['path','1024 baked values, 60 follower positions, 3 job-driven particles'],
    ['courier','crouch, release, jumps and reversal PASS'],['precision','560 loop exits and samples PASS'],
    ['seed','64 seeded poses | 571 values | 153 words | 6 strings'],['kit-field','64 poses and scales PASS'],
    ['table','126 Unity integers PASS'],['fixed','132 integers and 18 Unity strings PASS'],
    ['kit-triangle','three vertices and four outline points PASS']]){
    const report=json('/reports/'+key+'.json');
    assert(report.signatureVerified&&!report.errors&&!report.warningCount,key);
    // The job probe runs in Playground with the stock PC renderer.
    assert.deepEqual(report.diagnostics,key==='jobs'?['PS329']:[],key);
    assert(report.checkpoints.some(line=>line.includes(marker)&&line.endsWith(' PASS')),key);
    assert(report.checkpoints.some(line=>line.startsWith('60 frames |')),key);
}
const rebind=json('/reports/rebinding.json'),actions=json('/reports/actions.json');
assert.equal(rebind.packageSha256,actions.packageSha256);
assert.equal(rebind.scriptSha256,actions.scriptSha256);
assert.equal(rebind.schedules.length,4);
for(const row of rebind.schedules){
    assert.equal(row.observations,17);assert.equal(row.fields,10);
    assert(row.saveMatched&&row.presses===3&&row.releases===3);
}
const pathRecording=json('/reports/path-motion.json');
const pathProof=json('/reports/path.json');
for(const key of ['unity','packageSha256','scriptSha256'])assert.equal(pathRecording[key],pathProof[key],key);
assert.equal(pathRecording.frameCount,128);
assert.equal(pathRecording.frameCount,pathRecording.frames.length);
assert.equal(pathRecording.particles,3);
assert.equal(pathRecording.frameRate,60);
assert.equal(pathRecording.scale,1e8);
assert(get('/compute/index.html').includes('data-series="'+JSON.stringify(pathRecording.frames)+'"'));
let peak=[0,0];
for(const frame of pathRecording.frames){
    assert.equal(frame.length,8);
    for(const p of frame)assert(p.length===3&&p.every(Number.isSafeInteger));
    for(let i=0;i<8;i+=2){
        const error=Math.hypot(...frame[i].map((v,k)=>v-frame[i+1][k]))/pathRecording.scale;
        const group=i===0?0:1;
        peak[group]=Math.max(peak[group],error);
    }
}
for(const [i,key] of ['maxFollower','maxParticle'].entries()){
    assert(Math.abs(peak[i]-pathRecording[key])<=Math.sqrt(3)/pathRecording.scale,key);
    assert(pathRecording[key]<1e-5,key);
}
assert(pathRecording.maxVelocity>=0&&pathRecording.maxVelocity<.0002);
for(const [slug,kit] of [['dusk-rally','rally'],['port-shift','port']]){
    const record=json('/reports/installed-'+kit+'.json'),proof=json('/reports/kit-'+kit+'.json');
    assert(proof.signatureVerified&&!proof.errors&&!proof.warningCount);
    for(const field of ['unity','packageSha256','scriptSha256'])assert.equal(record[field],proof[field]);
    const methods=readFileSync('Examples/'+slug+'/methods.js');
    assert.equal(record.methodsSha256,createHash('sha256').update(methods).digest('hex'));
    if(kit==='rally'){
        for(const trial of [record.loaded,record.instantiated]){
            for(const key of ['matchingZone','matchingStation','matchingArrival'])assert.equal(trial[key],91);
            assert.equal(trial.contactsMatched,484);
            assert.equal(trial.poseCount,242);
            assert(trial.maxChassisMm<2&&trial.maxTireMm<3&&trial.maxAngleDegrees<.2);
        }
    }else for(const trial of [record.loaded,record.instantiated]){
        for(const key of ['matchingScore','matchingGuide','matchingContactStep'])assert.equal(trial[key],240);
        assert(trial.maxLaunchMm<1&&trial.maxGuideMm<1);
        assert(trial.maxArrivalMm<=5&&trial.maxAngleDegrees<=3);
    }
}
const courierData=json('/reports/courier-motion.json'),courierProof=json('/reports/courier.json');
for(const key of ['unity','packageSha256','scriptSha256'])assert.equal(courierData[key],courierProof[key],key);
assert.equal(courierData.frameCount,240);
assert.equal(courierData.frames.length,courierData.frameCount);
assert.equal(courierData.physics.length,181);
assert.equal(courierData.steps,180);
assert.equal(courierData.scale,1e8);
assert.equal(courierData.frameRate,60);
assert.equal(courierData.fixedRate,50);
assert.equal(courierProof.methods,95);
assert.deepEqual(courierData.changes,[1,14,24,39,59,84,104,124]);
assert.deepEqual(courierData.physics.at(-1).slice(4),[-1,5,1,1]);
assert(get('/projects/index.html').includes('data-series="'+JSON.stringify(courierData.frames)+'"'));
assert(get('/projects/index.html').includes('data-physics="'+JSON.stringify(courierData.physics)+'"'));
for(const [rows,n,key] of [[courierData.frames,3,'maxPath'],[courierData.physics,2,'maxBody']]){
    let error=0;
    for(const row of rows){
        assert(row.length===8&&row.every(Number.isSafeInteger));
        error=Math.max(error,Math.hypot(...row.slice(0,n).map((v,i)=>v-row[i+n]))/courierData.scale);
    }
    assert(Math.abs(error-courierData[key])<=Math.sqrt(n)/courierData.scale);
    assert(courierData[key]>=0&&courierData[key]<(n===3?6e-7:4e-7));
}
assert(courierData.maxAngle>=0&&courierData.maxAngle<.00027);
assert(courierData.maxKnot<1e-5&&courierData.maxBasis<.0001&&courierData.maxLength<1e-5);
const seenSteps=new Set(courierData.frames.map(row=>row[7]));
for(let i=1;i<=180;i++)assert(seenSteps.has(i));
const boundaries=json('/reports/box-boundaries.json');
assert.equal(boundaries.inputs.length,480);
for(const name of ['left','right','up','down'])assert(/^[01]{480}$/.test(boundaries[name]));
const random=json('/reports/random.json');
assert.equal(random.streams,128);assert.equal(random.overloads,57);
assert.equal(random.draws,random.streams*random.overloads);
assert.equal(random.matchedStates,random.streams+random.draws);
assert.equal(random.maximum.floats,0);assert.equal(random.maximum.doubles,0);
assert(random.maximum.orientations>=0&&random.maximum.orientations<9e-8);
assert(get('/generation/index.html').includes('data-byte-lab'));
const numbers=json('/reports/numerics.json');
assert(numbers.cases>=13751&&numbers.memberNames>=4364&&numbers.scalars>=91280);
assert(numbers.maxScaled>=0&&numbers.maxScaled<=numbers.tolerance&&numbers.tolerance<=1e-5);
assert.equal(Object.values(numbers.byType).reduce((n,row)=>{
    assert(row.cases>0&&row.cases===row.matched);
    return n+row.cases;
},0),numbers.cases);
const liveWing=json('/reports/live-wing.json');
assert(liveWing.signatureVerified&&liveWing.restarted&&!liveWing.errors);
assert.equal(liveWing.score,5);assert.equal(liveWing.unexpectedSnapshots,0);
assert.equal(liveWing.acknowledged,28);
assert.equal(liveWing.trace.filter(name=>name==='positions').length,5);
const usage=json('/reports/usage.json');
assert.equal(usage.format,1);assert.equal(usage.samples.length,41);
assert.equal(usage.samples.reduce((sum,s)=>sum+s.files,0),4222);
assert.equal(usage.samples.reduce((sum,s)=>sum+s.errors,0),1808);
assert.equal(usage.members.length,3536);
// Keep the first-run guide in sync with the exact compiler entries used by the explorer.
{
    const listed=usage.members.filter(([call])=>{
        const [type,name]=splitCall(call);
        return bindings[type]?.split(' ').includes(name);
    });
    const sites=rows=>rows.reduce((total,row)=>total+row[2],0);
    const fmt=n=>n.toLocaleString('en-US');
    const usagePage=get('/usage/index.html');
    for(const [a,b] of [[listed.length,usage.members.length],[sites(listed),sites(usage.members)]])
        assert(usagePage.includes(fmt(a)+' of '+fmt(b)),'Update the public name survey in Manual/Usage.md');
    for(const path of ['/index.html','/arcade/index.html','/samples/index.html','/install/index.html','/releases/index.html'])
        assert(get(path).includes(samples.length+' '),'Update the sample count on '+path);
}
const usageLinks=json('/reports/unity-links.json'),surveyNamespaces=new Set();
const editor=editorOf();
assert.equal(usageLinks.version,editor.split('.').slice(0,2).join('.'));
for(const path of ['/start/','/install/','/arcade/','/usage/','/releases/','/support/']){
    assert(get(path+'index.html').includes(editor),'Missing Unity target on '+path);
}
assert(get('/index.html').includes('Unity 6.7 LTS'));
assert(get('/bindings/index.html').includes('Unity 6.7 LTS Scripting API'));
assert(reference('Transform','position')[1].includes('/'+usageLinks.version+'/Documentation/ScriptReference/'));
let linked=0;
for(const [call] of usage.members){
    const [type,key]=splitCall(call),name=memberName(key);
    assert.equal(type+'.'+key,call);
    surveyNamespaces.add(namespace(type));
    const link=unityReference(usageLinks,type,name)||unityReference(usageLinks,type);
    if(!link)continue;
    const target=new URL(link[1]);
    if(link[0]==='Unity C# reference'){
        assert(target.href.startsWith(sourceRoot)&&target.pathname.endsWith('.cs'));
        assert.match(target.hash,/^#L[1-9]\d*$/);
    }else{
        assert.equal(target.origin,'https://docs.unity3d.com');
        assert(target.pathname.endsWith('.html'));
    }
    linked++;
}
// An extension package can publish a page called UnityEngine or
// UnityEngine.UIElements. It must not displace Unity's own module index.
for(const [group,module] of [['UnityEngine','Core'],['UnityEngine.UIElements','UIElements']]){
    const [label,url]=namespaceReference(usageLinks,group);
    assert.equal(label,'Unity '+module+' module');
    assert.equal(url,'https://docs.unity3d.com/'+usageLinks.version+'/Documentation/ScriptReference/UnityEngine.'+module+'Module.html');
}
assert.equal(surveyNamespaces.size,73);
assert.equal(linked,usage.members.length,'Missing Unity documentation or source for a surveyed member');
for(const group of namespaces){
    const html=get(group.path+'index.html');
    const source=namespaceReference(usageLinks,group.name);
    if(source){
        const url=new URL(source[1]);
        assert(['https://docs.unity3d.com','https://learn.microsoft.com'].includes(url.origin));
        assert(html.includes('data-namespace-doc href="'+source[1]+'"'),group.name);
    }else assert(!html.includes('data-namespace-doc'),group.name);
    assert.equal(html.includes('/usage/?namespace='+encodeURIComponent(group.name)+'#explore-member-names'),
        surveyNamespaces.has(group.name),group.name);
}
assert.equal(unityReference(usageLinks,'__proto__','toString'),undefined);
assert(unityReference(usageLinks,'Gizmos','DrawLine')[1].endsWith('Gizmos.DrawLine.html'));
assert(get('/usage/index.html').includes('data-namespace'));
// Every compiler key must be reachable by its original bookmark, by namespace,
// by site search and via the usage explorer's member-level links.
const listing=json('/reports/catalog.json'),indexPage=get('bindings/index.html');
assert.equal(listing.length,Object.keys(bindings).length);
const published=new Map();
for(const {nodes,id} of tree){
    assert(routes.get('/bindings/').has('group-'+id));
    for(const {name,path,types} of nodes){
        assert(indexPage.includes('href="'+path+'"'),name);
        const html=get(path.slice(1)+'index.html');
        for(const {key} of types){
            assert(!published.has(key),key);
            published.set(key,html);
        }
    }
}
assert.equal(published.size,Object.keys(bindings).length);
const palette=get('bindings/unityengine/index.html');
const coreGroups=palette.split('class="ns-topic"').slice(1);
for(const [key,heading] of [['Texture2D','Cameras and rendering'],['Rigidbody2D','2D physics'],
    ['ScriptableObject','Objects and scripts'],['SpriteRenderer','Sprites and grids'],['Font','Input and UI']]){
    const group=coreGroups.find(g=>g.includes('data-type="'+key+'"'));
    assert(group?.includes('>'+heading+'<a class="anchor"'),key+' under '+heading);
}
assert.equal([...palette.matchAll(/ data-swatch="/g)].length,157);
assert.equal([...palette.matchAll(/ data-swatch="(#[A-F0-9]{6}(?:[A-F0-9]{2})?)" [^>]*>.*?data-copy="\1"/g)].length,157);
assert(get('bindings/unityengine-playables/index.html').includes('Build a graph'));
assert(get('bindings/unityengine-timeline/index.html').includes('Signals and markers'));
assert.equal(new Set(namespaces.map(n=>n.path)).size,namespaces.length);
const urls=new Set(search.map(row=>row[2]));
const bindings67=json('/reports/bindings67.json'),bindingUsage=bindings67.bindingUsage;
assert.deepEqual(bindings67,JSON.parse(readFileSync('Validation/bindings67.json','utf8')));
const previousUsage=json('/reports/api-surface.json').bindingUsage;
for(const inventory of [bindingUsage,previousUsage])assert(inventory&&Object.keys(inventory).length>1000);
const undocumented=new Set(['XR.Hands.Analytics.XRHandAnalyticsData','XR.Interaction.Toolkit.Utilities.ComponentLocatorUtility\x601']);
for(const [key,slug,methods] of listing){
    const target=bindingPath(key),html=published.get(key);
    assert.equal(methods,bindings[key]);
    assert(indexPage.includes('id="'+slug+'" href="'+target+'"'),key);
    assert(urls.has(target),target);
    const [route,id]=target.split('#');
    const ids=routes.get(route);
    assert(ids.has(slug)&&id===slug);
    const memberList=methods.split(' ');
    const body=html.split('data-type="'+key+'">')[1]?.split('</section>')[0];
    assert(body,key);
    const measured=bindingUsage[key],prior=previousUsage[key];
    assert(body.includes('data-methods="'+(measured?.totals.join(',')||'-')+'"'),key);
    assert(html.includes('data-evidence> Runtime evidence'),key);
    assert(html.includes('Unity 6000.2 reference player') && html.includes('/packages/#check-dependency-coverage'),key);
    assert(html.includes('data-profile aria-label="Unity test set"')&&html.includes('<option value="6.7">Unity 6.7 LTS</option>'),key);
    assert(body.includes('data-baseline="'+(prior?.totals.join(',')||'-')+'" data-methods='),key);
    const measurements=[...body.matchAll(/data-baseline="([^"]+)" data-measured="([^"]+)" id="[^"]+" data-calls="([^"]+)"/g)];
    assert.equal(measurements.length,body.match(/data-calls="/g)?.length,key);
    for(const [,old,stats,names] of measurements){
        for(const [map,actual] of [[measured,stats],[prior,old]]){
            const wanted=names.split(' ').map(k=>Object.hasOwn(map?.members||{},k)?map.members[k].join(','):'-');
            assert.deepEqual(actual.split('|'),wanted,key+' '+names);
        }
    }
    const raw=[...body.matchAll(/data-calls="([^"]+)"/g)].flatMap(m=>m[1].split(' '));
    assert.deepEqual(raw.sort(),memberList.sort(),key);
    const ref=reference(key);
    if(!ref)assert(undocumented.has(key),'Missing official type link for '+key);
    else {
        assert(ref[0]&&!ref[0].includes('undefined'),key+' reference label');
        assert(body.includes('href="'+ref[1]+'"'),key);
    }
    for(const method of memberList){
        const name=memberName(method);
        assert(ids.has(slug+'--'+name),key+'.'+name);
        const dest=reference(key,name);
        if(dest)assert(body.includes('href="'+dest[1]+'"'),key+'.'+name);
    }
}
for(const hook of hooks)assert(routes.get('/bindings/').has('message-'+hook),hook);
for(const [type,name,end] of [
    ['InputForUI.Event','From','/Event.cs#L141'],
    ['InputForUI.PointerEvent','eventSource','/PointerEvent.cs#L227'],
    ['InputForUI.EventProvider','Dispatch','/EventProvider.cs#L84'],
    ['UIElements.PointerDeviceState','GetTrackedState','/PointerDeviceState.cs#L317'],
    ['UIElements.WorldSpaceInput','PickDocument3D','/WorldSpaceInput.cs#L279'],
    ['SubsystemsImplementation.SubsystemDescriptorWithProvider\x602','Create','/SubsystemDescriptorWithProvider.cs#L32'],
    ['UIElements.UQueryState\x601+Enumerator','Current','/UQuery.cs#L452'],
    ['UIElements.UQueryState\x601+Enumerator','Dispose','/UQuery.cs#L470'],
    ['TextCore.Text.TextSettings','nativeTextSettings','/TextSettings.cs#L468'],
    ['TextCore.Text.TextEditingService','Backspace','/TextEditingService.bindings.cs#L28'],
    ['TextCore.Text.TextSelectionService','MoveLeft','/TextSelectionService.bindings.cs#L194'],
    ['TextCore.NativeTextGenerationSettings','SetTextBuffer','/NativeTextGenerationSettings.bindings.cs#L82'],
    ['GUI+Scope','Dispose','/GUI.cs#L6439'],
    ['GUI+ClipScope','.ctor','/GUI.cs#L6653'],
    ['UnityException','.ctor','/StackTrace.cs#L62'],
    ['MissingComponentException','.ctor','/StackTrace.cs#L95'],
    ['ParticleSystemJobs.IParticleSystemJobExtensions','ScheduleBatch','/IJobParticleSystem.cs#L924'],
    ['Experimental.Rendering.GraphicsDeviceSettings','waitForPresentSyncPoint','/Graphics.bindings.cs#L1694'],
    ['Unity.Profiling.ProfilerMarker','Auto','/Unity.Profiling.ProfilerMarker.Auto.html'],
    ['LODGroup','SetLODs','/LODGroup.SetLODs.html'],
    ['QualitySettings','SetQualityLevel','/QualitySettings.SetQualityLevel.html'],
    ['Unity.Collections.NativeArray\x601','Item','/Unity.Collections.NativeArray_1.Index_operator.html'],
    ['Unity.Collections.NativeList\x601','Length','/Unity.Collections.NativeList_1.Length.html'],
    ['Unity.Collections.NativeArray\x601+Enumerator',undefined,'/Unity.Collections.NativeArray_1.GetEnumerator.html'],
    ['SubsystemsImplementation.SubsystemWithProvider\x603','subsystemDescriptor','/SubsystemWithProvider.cs#L96'],
    ['Unity.Jobs.JobHandle','Complete','/Unity.Jobs.JobHandle.Complete.html'],
    ['MonoBehaviour','OnParticleUpdateJobScheduled','/MonoBehaviour.OnParticleUpdateJobScheduled.html'],
    ['Unity.Mathematics.math','mul','/Unity.Mathematics.math-mul.html'],
    ['AI.NavMeshBuilder',undefined,'/UnityEngine.AI.NavMeshBuilder.html'],
    ['AI.NavMeshBuilder','Cancel','/UnityEngine.AI.NavMeshBuilder.Cancel.html'],
    ['AI.NavMeshBuilder','BuildNavMeshData','/AI.NavMeshBuilder.BuildNavMeshData.html'],
    ['AI.NavMeshAgent','SetDestination','/AI.NavMeshAgent.SetDestination.html'],
    ['Unity.AI.Navigation.NavMeshSurface','BuildNavMesh','#Unity_AI_Navigation_NavMeshSurface_BuildNavMesh'],
    ['AI.NavMeshSurface','BuildNavMesh','#Unity_AI_Navigation_NavMeshSurface_BuildNavMesh'],
    ['Playables.PlayableGraph',undefined,'/Playables.PlayableGraph.html'],
    ['Playables.PlayableHandle',undefined,'/Playables.Playable.html'],
    ['Playables.PlayableOutputHandle',undefined,'/Playables.PlayableOutput.html'],
    ['Color','aliceBlue','/Color-aliceBlue.html'],
    ['Timeline.TimelineAsset',undefined,'/UnityEngine.Timeline.TimelineAsset.html'],
    ['Transform','position','/Transform-position.html'],['Object','Instantiate','/Object.Instantiate.html'],
    ['SceneManagement.SceneManager','LoadScene','/SceneManagement.SceneManager.LoadScene.html'],
    ['ParticleSystem+MainModule','duration','/ParticleSystem.MainModule-duration.html'],
    ['UI.Button','onClick','#UnityEngine_UI_Button_onClick'],
    ['XR.Interaction.Toolkit.Interactors.XRPokeInteractor','enableUIInteraction','#UnityEngine_XR_Interaction_Toolkit_Interactors_XRPokeInteractor_enableUIInteraction'],
    ['System.Collections.Generic.List\x601',undefined,'/system.collections.generic.list-1?view=netstandard-2.1']
])assert(reference(type,name)?.[1].endsWith(end),type+'.'+name);
for(const [path,url] of links)if(path.startsWith('/bindings/')&&url.startsWith('https:')){
    const dest=new URL(url);
    assert(['docs.unity3d.com','learn.microsoft.com','github.com','developers.snap.com'].includes(dest.hostname),url);
}
for(const name of ['OnDestroy','OnSelectEntering','OnHoverExited'])
    assert.deepEqual(reference('XR.Interaction.Toolkit.Interactors.XRSocketInteractor',name),
        reference('XR.Interaction.Toolkit.Interactors.XRBaseInteractor',name));
assert.equal(delta.unnecessaryRestarts,0);
const board=json('/reports/board.json');
const originalBoard=json('/reports/gem-scenes.json');
assert.equal(board.sha256,originalBoard.packageSha256);
assert.equal(board.packageBytes,originalBoard.packageBytes);
assert.equal(board.methods,originalBoard.methods);
assert(board.signatureVerified&&board.audio&&board.soundtrack.clips===11&&board.soundtrack.stereo===9);
assert.deepEqual(board.rates,[60,30,15,90,120]);
// Check each terminating game in its own right. An unchanged total can
// otherwise hide two runs switching outcome at different frame rates.
for(const [runs,levels,ending] of [
    [board.rows,[1,2,3],['WLW','WLW','WLW','LLW','LLW']],
    [board.objective,[2],['W','W','W','L','W']]
]){
    assert.equal(runs.length,board.rates.length*levels.length);
    for(const [i,hz] of board.rates.entries())for(const [j,level] of levels.entries()){
        const trial=runs[i*levels.length+j];
        assert.deepEqual([trial.hz,trial.level,trial.cells,trial.goalCount,trial.checkedRects],
            [hz,level,[85,60,96][level-1],[4,1,4][level-1],[6,3,6][level-1]]);
        assert(trial.replay&&trial.consumed>0&&trial.consumed<=trial.gestures&&trial.maxLayoutError<=.51);
        assert.equal(trial.consumed+trial.remaining,20);
        assert.equal(trial.result,ending[i][j]==='W'?'won':'out of moves');
        assert.equal(trial.goalsLeft===0,trial.result==='won');
        if(trial.result==='out of moves')assert.equal(trial.remaining,0);
    }
}
const study=json('/reports/mechanisms.json');
assert.equal(study.behaviours.compiled,study.scenes);
assert.equal(study.behaviours.ran,study.scenes);
assert.equal(study.reference.compared+study.reference.withoutDynamicBody,study.scenes);
assert.deepEqual(study.behaviours.failures,[]);
assert.equal(study.acceleratedBehaviours.ran,study.scenes);
assert.deepEqual(study.acceleratedBehaviours.failures,[]);
for(const data of [study.reference,study.accelerated]){
    assert.equal(data.repetitions.count,5);
    assert.equal(data.repetitions.runs.length,5);
    assert(data.repetitions.alwaysWithin1cmAnd1deg<=data.within1cmAnd1deg);
}
let sceneCount=0,controlCount=0;
for(const [i,label] of study.simulator.labels.entries()){
    assert.equal(label,'physics-'+String(i+1).padStart(2,'0'));
    const record=json('/reports/'+label+'.json');
    assert(record.signatureVerified&&record.packageBytes<=25000000&&record.errors===0,label);
    assert.equal(record.checkpoints.at(-1),'Physics timing complete PASS');
    const marker=record.checkpoints.at(-2).match(/^(\d+) scenes \| (\d+) frames \| (\d+) controls \| physics catalog PASS$/);
    assert(marker&&Number(marker[1])*60===Number(marker[2]),label);
    sceneCount+=Number(marker[1]);controlCount+=Number(marker[3]);
}
assert.equal(sceneCount,study.scenes);assert.equal(sceneCount*60,study.simulator.frames);
assert.equal(controlCount,study.simulator.controls);
for(const key of ['lights','normals','shadows']){
    assert.ok(panel.includes('data-chart="'+key+'"')&&panel.includes('data-chapter="'+key+'"'),key);
    for(const image of ['unity.png','simulator.jpg']){
        const file='/charts/'+key+'-'+image;
        assert.ok(panel.includes('src="'+file+'"'));
        assert.deepEqual(readFileSync(join(base,file)),readFileSync(join('Validation/Fixtures',key,image)));
    }
    const report=json('/reports/'+(key==='lights'?'lighting':key)+'.json');
    assert.equal(report.samples,48);
    assert.ok(report.meanAbsoluteChannelError<2&&report.maxChannelError<=6);
}
const kit=json('/downloads/packages.json');
{
    const page=get('/downloads/index.html');
    assert(get('/index.html').includes('href="/downloads/">Downloads</a>'));
    assert(page.includes('/assets/downloads.js'));
    const attr=page.match(/data-verify-files="([^"]+)"/)[1];
    const expected=[[kit.bundle,kit.bytes,kit.sha256],...[kit.starter,...kit.packages].map(p=>[p.file,p.bytes,p.sha256])];
    const rows=JSON.parse(attr.replaceAll('&quot;','"'));
    assert.deepEqual(rows.map(r=>r.slice(0,3)).sort(),expected.sort());
    for(const [file] of rows)assert(page.includes('href="/downloads/'+file+'"'));
    assert(page.includes('href="/downloads/SHA256SUMS.txt"'));
    assert(page.includes('/releases/download/v'+kit.version+'/polyspecs-manual-'+kit.version+'.zip'));
}
const starter=json('/reports/starter.json');
for(const key of ['file','bytes','sha256'])assert.equal(starter[key],kit.starter[key],'Tested starter '+key);
assert.deepEqual(starter.scenes.map(s=>s.scene).sort(),samples.map(s=>s.name).sort());
const exportsCompared=json('/reports/arcade-exports.json');
assert.equal(exportsCompared.starter,starter.sha256);
assert.equal(exportsCompared.unity,starter.unity);
assert.deepEqual(exportsCompared.rows.map(r=>r.slug),arcade.map(r=>r.slug));
for(const [i,row] of exportsCompared.rows.entries()){
    const source=arcade[i];
    assert.equal(row.sourceSpk,source.sha256);
    assert.equal(row.scriptSha256,source.scriptSha256);
    assert(row.signatureVerified&&row.packageBytes>0&&row.packageBytes<=25_000_000);
    assert(Number.isInteger(row.matchedFiles)&&row.matchedFiles>=4);
    assert.match(row.starterSpk,/^[0-9a-f]{64}$/);
    assert.match(row.filesSha256,/^[0-9a-f]{64}$/);
    for(const [file,key] of [['scene.json','sceneSha256'],['methods.js','methodsSha256']]){
        const bytes=readFileSync(join('Examples',source.slug,file));
        assert.equal(row[key],createHash('sha256').update(bytes).digest('hex'),source.slug+' '+file);
    }
}
const qualityProfiles=json('/reports/rendering-profiles.json').rows;
assert.equal(qualityProfiles.length,samples.length*2);
const xriSettings=new Set(['Beacon Atlas','Cloud Post','Field Notes','Glowbrook','Hand Lab','Pocket Rail']);
for(const sample of samples.filter(s=>xriSettings.has(s.name))){
    const {resources,assets}=JSON.parse(readFileSync(join('Examples',sample.slug,'scene.json')));
    const key='one:Object/xrinteractionruntimesettings';
    assert.deepEqual(Object.keys(resources),[key],sample.slug);
    assert.equal(assets[resources[key].$asset].type,'XR.Interaction.Toolkit.XRInteractionRuntimeSettings');
}
const litSamples=new Set(['Beacon Atlas','Breakwater','Cloud Post','Hand Lab','Lantern Trail','Orbit Foundry',
    'Port Shift','Prism Relay','Signal Garden','Stride Sync','Updraft']);
for(const quality of ['Mobile','PC']){
    const rows=qualityProfiles.filter(r=>r.quality===quality);
    assert.deepEqual(rows.map(r=>r.scene).sort(),samples.map(s=>s.name).sort());
    for(const row of rows){
        const expected=[...(row.scene==='Ferry Desk'?['PS146']:[]),...(row.scene==='Field Notes'?['PS153']:[]),...(row.scene==='Beacon Atlas'?['PS334']:[]),...(row.scene==='Echo Keys'?['PS369']:[]),
            ...(litSamples.has(row.scene)?['PS500']:[]),
            ...(quality==='PC'?['PS329']:[])];
        if(litSamples.has(row.scene))expected.push('PS452');
        assert.deepEqual(row.warnings,expected,row.scene+' / '+quality);
        assert.deepEqual(row.errors,expected.length?['PS304']:[]);
        assert(row.methods>0&&row.objects>0);
    }
}
for(const scene of starter.scenes){
    assert.equal(scene.missingScripts,0);
    assert.equal(scene.brokenComponentReferences,0);
    const profile=qualityProfiles.find(p=>p.scene===scene.scene&&p.quality===scene.profile);
    assert(profile,'Missing quality comparison for '+scene.scene);
    assert.deepEqual(scene.codes,profile.warnings);
    assert.equal(scene.methods,profile.methods);
    assert.equal(scene.objects,profile.objects);
    assert.equal(scene.diagnostics,scene.codes.length);
}
assert(starter.packages.every(p=>p.version===kit.version&&p.source==='Embedded'));
assert.deepEqual(starter.packages.map(p=>p.name).sort(),kit.packages.map(p=>p.name).sort());
for(const name of ['starter','install','beacon','hands','port','rally','wing','sky','desk','rail','brook','photo','updraft','breakwater','stride','chimes','echo','well','pulse','triangle']){
    const report=json('/reports/kit-'+name+'.json');
    assert(report.signatureVerified&&!report.errors&&!report.warningCount&&report.packageBytes<=25_000_000,name);
    assert(report.checkpoints.some(s=>s.startsWith('60 frames |')),name);
}
for(const mode of ['play-mode','edit-mode']){
    const rows=json('/reports/'+mode+'.json').checks;
    assert(rows.length&&rows.every(row=>row.result==='Passed'));
    assert.equal(new Set(rows.map(row=>row.name)).size,rows.length);
}
const history=json('/downloads/history.json'),verified=new Set(),remote=new Map(),releaseFiles=new Map();
const archived=JSON.parse(readFileSync('docs/releases/archives.json'));
const starters=JSON.parse(readFileSync('docs/releases/starters.json'));
const versions=JSON.parse(readFileSync('docs/releases/versions.json'));
{
    assert.equal(starter.simulation,'kit-starter.json');
    const run=json('/reports/kit-starter.json');
    assert.equal(run.packageBytes,starter.packageBytes,'Fresh Arcade export size');
    assert.equal(run.packageSha256,starter.packageSha256,'Fresh Arcade export hash');
    assert(get('/arcade/index.html').includes(kit.starter.scenes.length+' scenes with embedded packages'));
    assert(get('/index.html').includes('id="how-it-works"'));
    const sample=json('/reports/arcade/orbit-foundry.json');
    assert(get('/index.html').includes((sample.packageBytes/1e6).toFixed(2)+' MB</strong> / 25 MB'));

    execFileSync('python3',['-B','tools/parity.py'],{stdio:'inherit'});
    const report=json('/reports/parity.json'),html=get('/benchmark/index.html');
    const releases=Object.keys(report.releases),now=report.releases[kit.version];
    assert.equal(report.version,kit.version,'Update the benchmark for this SDK');
    assert.equal(report.benchmark,'v1');
    assert.equal(report.total,40);
    assert(get('/index.html').includes('Benchmark · '+now.passed.length+' of '+report.total+' checks ('+now.score+'%)'));
    assert.deepEqual(report,JSON.parse(readFileSync('Validation/parity.json')));
    assert.equal(report.scope.survey,createHash('sha256').update(readFileSync('Validation/usage.json')).digest('hex'));
    assert.equal(report.scope.names,usage.members.length);
    assert.equal((html.match(/data-case="/g)||[]).length,report.total);
    assert.equal((html.match(/data-met="true"/g)||[]).length,now.passed.length);
    assert.equal((html.match(/<option value="/g)||[]).length,releases.length);
    assert(html.includes('data-score>'+now.score+'%</strong>'));
    const note=get('/releases/index.html');
    assert(note.includes('<strong>'+now.score+'% of the <a href="/benchmark/">fixed benchmark '+report.benchmark+'</a></strong>'));
    assert(note.includes(now.passed.length+' of '+report.total+' scenarios met'));
    checkSummary();
    for(const t of [projectEvidence.editor.totals,projectEvidence.player.totals])
        assert(note.includes(t.matched+' / '+t.total+' ('+t.percent+'%)'));
    const {clients,checks,observations}=projectEvidence.focused;
    assert(note.includes(checks.toLocaleString('en-US')+' checks across '+clients+' programs and '+observations.toLocaleString('en-US')+' measurements'));
    assert.deepEqual(releases.slice().reverse(),history.map(r=>r.version));
    const known=new Set(Object.values(report.groups).flat().map(row=>row.id));
    assert.equal(known.size,report.total);
    for(const v of releases){
        const {score,passed,source}=report.releases[v];
        assert.equal(source,versions[v].source);
        assert.equal(score,100*passed.length/report.total);
        assert.equal(new Set(passed).size,passed.length);
        assert(passed.every(key=>known.has(key)));
        const priorities=Object.entries(report.priorities[v]);
        assert.equal(priorities.length,Math.min(3,report.total-passed.length));
        for(const [key,label] of priorities){
            assert(known.has(key)&&!passed.includes(key)&&label);
            assert(routes.get('/benchmark/').has('check-'+key));
        }
        const ref='/benchmark/?v='+v;
        assert(get('/archive/index.html').includes('href="'+ref+'">Parity v1 · '+score+'%</a> · '+passed.length+' of '+report.total+' checks met'));
    }
}
assert.deepEqual(history.map(r=>r.version),[kit.version,...Object.keys(archived).reverse().filter(v=>v!==kit.version)]);
{
    // Both replays refer to the same source release. Compare the recorded
    // archive identities with that release even after a newer kit ships.
    const a=verifyTideBell().comparison.install;
    const b=verifyImportedTide().comparison.install;
    assert.equal(a.version,b.version);
    assert.equal(a.foundation,b.foundation);
    const packages=b.version===kit.version?kit.packages:history.find(v=>v.version===b.version)?.packages;
    assert.equal(packages?.length,3);
    for(const [key,sha] of Object.entries(b.archives)){
        const release=packages.find(p=>p.file===key+'-'+b.version+'.tgz');
        assert.equal(sha,release?.sha256,'Tide Bell import '+key);
    }
}
for(const [i,{version,title,sdk,arcade}] of history.entries()){
    assert(routes.get('/archive/').has('v-'+version.replaceAll('.','-')));
    assert.equal(title,versions[version].title);
    assert.equal(sdk.file,'polyspecs-'+version+'.zip');
    assert.equal(sdk.sha256,i?archived[version]:kit.sha256);
    assert.equal(arcade?.sha256,i?starters[version]:kit.starter.sha256);
    if(arcade)assert.equal(arcade.file,'polyspecs-arcade-'+version+'.zip');
    const hosted=i>0&&version.localeCompare('0.38.0','en',{numeric:true})>0;
    const parts=history[i].packages;
    assert.equal(parts?.length,hosted?3:undefined);
    for(const [n,pkg] of kit.packages.entries()){
        const name=pkg.name+'-'+version+'.tgz';
        const file='/downloads/'+name;
        const url=hosted?'https://github.com/sherbondy/unity-polyspecs/releases/download/v'+version+'/'+name:file;
        assert.equal(files.has(file),!hosted);
        assert(links.some(([from,to])=>from==='/archive/'&&to===url),url);
        if(hosted){
            const row=parts[n];
            assert.equal(row.file,name);
            assert.equal(row.url,url);
            assert(row.bytes>0&&/^[0-9a-f]{64}$/.test(row.sha256));
            releaseFiles.set(name,row.sha256);
        }
    }
    for(const item of [sdk,arcade].filter(Boolean)){
        const publicFile='/downloads/'+item.file,isRemote=i>0;
        const expected=!isRemote?publicFile:i===1?
            'https://github.com/sherbondy/unity-polyspecs/releases/download/v'+version+'/'+item.file:
            'https://raw.githubusercontent.com/sherbondy/unity-polyspecs/'+versions[version].archive+'/docs/releases/'+item.file;
        assert.equal(item.url,expected);
        assert(links.some(([from,to])=>from==='/archive/'&&to===expected));
        assert.equal(item.bytes,statSync(join(isRemote?'docs/releases':base+'/downloads',item.file)).size);
        assert.equal(files.has(publicFile),!isRemote);
        if(isRemote)remote.set(item.file,item.sha256);
    }
}
console.log('Verified',history.length,'releases,',remote.size+releaseFiles.size,'GitHub references,',siteBytes,'site bytes');
for(const line of get('/downloads/SHA256SUMS.txt').trim().split('\n')){
    const [digest,path]=line.split(/\s+/);
    assert(/^[\w.-]+\.(tgz|zip)$/.test(path)&&!verified.has(path));
    const actual=releaseFiles.get(path)??createHash('sha256').update(readFileSync(join(remote.has(path)?'docs/releases':base+'/downloads',path))).digest('hex');
    assert.equal(actual,digest,path);
    verified.add(path);
}
for(const name of [...remote.keys(),...releaseFiles.keys()])assert.ok(verified.has(name),name);
for(const name of files)if(name.match(/\.(tgz|zip)$/))assert.ok(verified.has(name.slice(11)),name);
assert.equal(kit.packages.length,3);
assert.equal(json('/reports/sample-audits.json').release,kit.version);
assert(get('/releases/index.html').includes('PolySpecs '+kit.version+' '));
assert(get('/usage/index.html').includes('/downloads/polyspecs-usage.zip'));
assert.deepEqual([...kit.starter.scenes].sort(),samples.map(s=>s.name).sort());
for(const item of [kit,kit.starter,...kit.packages]){
    const path=join(base,'downloads',item.file||item.bundle),buf=readFileSync(path);
    assert.equal(createHash('sha256').update(buf).digest('hex'),item.sha256,path);
    assert.equal(buf.length,item.bytes);
}
execFileSync('python3',['-c',`
from pathlib import Path
import sys, io, zipfile, tarfile, json, hashlib
folder=Path(sys.argv[1]); meta=json.loads((folder / 'packages.json').read_text())
with zipfile.ZipFile(folder/'harbor-grade.zip') as demo:
    assert demo.testzip() is None
    originals={Path('LICENSE'),Path('Validation/Runtime/HarborGrade.shader'),Path('Validation/Runtime/HarborGradeFeature.cs')}
    assert sorted(demo.namelist())==sorted('HarborGrade/'+p.name for p in originals)
    for p in originals:
        assert demo.read('HarborGrade/'+p.name)==p.read_bytes()
with zipfile.ZipFile(folder/'polyspecs-usage.zip') as scanner:
    assert scanner.testzip() is None
    expected={'LICENSE','tools/usage.py','tools/upstream.py','tools/usage/Program.cs','tools/usage/Usage.csproj',
              'Validation/projects.lock.json','Validation/usage.json','Playground/ProjectSettings/ProjectVersion.txt',
              'Playground/Packages/com.polyspecs.bridge/Runtime~/bindings.json'}
    assert set(scanner.namelist())=={'PolySpecsUsage/'+f for f in expected|{'README.md'}}
    for f in expected:
        assert scanner.read('PolySpecsUsage/'+f)==Path(f).read_bytes()
base='PolySpecsArcade/'
sys.path.insert(0,'tools')
sys.dont_write_bytecode=True
from starter import scan, allow, starter_packages
files, groups=scan()
# The source index covers the checkout. The downloadable project excludes
# the optional Unity CLI package and resolves the remaining lockfile depths.
starter_packages(files)
for path in ('Packages/manifest.json', 'Packages/packages-lock.json'):
    assert 'com.unity.pipeline' not in json.loads(files[path])['dependencies']
uri_source='Packages/com.polyspecs.bridge/Runtime~/webValues.js'
for marker in [b"file:///home/person/data",b"FILE:/volume/input",b"file://host/asset"]:
    try: allow(uri_source,b"const url='"+marker+b"';")
    except ValueError: pass
    else: raise AssertionError('Literal machine path in URI helper was allowed')
assert groups==json.loads(Path('tools/starter-files.json').read_text())
with zipfile.ZipFile(folder / meta['starter']['file']) as starter, zipfile.ZipFile(folder / meta['bundle']) as z:
    assert starter.testzip() is None
    for archive,folder_name in [(starter,base),(z,'')]:
        text=archive.read(folder_name+'README.md').decode()
        assert '/blob/v'+meta['version']+'/Manual/' in text
        assert '/releases/tag/v'+meta['version'] in text
    names=starter.namelist()
    assert len(set(names))==len(names)
    assert all(n.startswith(base) for n in names)
    expected={base+f for f in files}|{base+f for f in ['LICENSE','README.md','SECURITY.md','THIRD_PARTY_NOTICES.md']}
    for f, content in files.items():
        assert starter.read(base+f)==content, f
    for n in names:
        assert not any(part.startswith('.') or part in ('Library','UserSettings','Builds','Logs') for part in Path(n).parts),n
        assert not n.endswith(('.pem','.key','.spk','.pfx','.log')),n
    for scene in meta['starter']['scenes']:
        assert base+'Assets/PolySpecs Arcade/'+scene+'/'+scene+'.unity' in names,scene
    assert z.testzip() is None
    assert set(z.namelist())=={'LICENSE','README.md','SECURITY.md','THIRD_PARTY_NOTICES.md','SHA256SUMS'}|{i['file'] for i in meta['packages']}
    for item in meta['packages']:
        archive=z.read(item['file'])
        assert hashlib.sha256(archive).hexdigest()==item['sha256']
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            for f in tar:
                path=Path(f.name)
                assert f.isfile() and path.parts[0]=='package' and '..' not in path.parts and f.name.endswith(('.spk','.pem','.log','.key','.pfx')) is False
                data=tar.extractfile(f).read()
                public=base+'Packages/'+item['name']+'/'+str(path.relative_to('package'))
                expected.add(public)
                assert starter.read(public)==data,public
                assert ((starter.getinfo(public).external_attr >> 16) & 0o777)==f.mode,public
                # Use the same project-relative path as starter.bundle.
                allow(public[len(base):],data)
                assert not any(marker in data for marker in (b'-----BEGIN PRIVATE KEY',b'.trycloudflare.com',b'/Users/',b'"pairingKey":"')),f.name
    assert expected==set(names),set(names)^expected
`,join(base,'downloads')]);
console.log('Verified',htmlCount-1,'pages plus 404,',links.length,'references,',screenshots,'image uses,',search.length,'search results,',files.size,'static files and all SDK hashes.');
