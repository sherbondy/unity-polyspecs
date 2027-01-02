// Build public documentation only from the manual, public SDK packages,
// reviewed screenshots and an explicit list of validation results.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,lstatSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {runInNewContext} from 'node:vm';
import {paceScenes} from '../tools/library-pace.mjs';
import {scoreboard} from './benchmark.mjs';
import {clients,packageResults,references,dependencyLookup,trialNote} from './package-results.mjs';
import {archive} from './archive.mjs';
import {downloadsPage} from './downloads.mjs';
import {stageManual} from './output.mjs';
import {panelDemo} from './panel.mjs';
import {blendExplorer} from './animation.mjs';
import {spriteStudy} from './sprite-study.mjs';
import {guideGroups,samples} from './content.mjs';
import {layout,mark,home,esc,pill,icon,figure} from './design.mjs';
import {manual,markdown,headings,code,bytes,table,exampleNames,comparisonFiles} from './render.mjs';
import {clothViewer} from './cloth.mjs';
import {flockChart} from './flock-chart.mjs';
import {pokeChart} from './poke.mjs';
import {touchChart} from './touches.mjs';
import {movementChart} from './movement.mjs';
import {timelineChart} from './timeline-chart.mjs';
import {indexTrials} from '../tools/player-trials.mjs';
import {comparisons} from '../tools/probe-comparisons.mjs';
import {arcMap} from './arc-map.mjs';
import {castViewer,portViewer,rallyViewer} from './physics.mjs';
import {picker} from './picker.mjs';
import {stride} from './stride.mjs';
import {rail} from './rail.mjs';
import {breakwater} from './breakwater.mjs';
import {updraft} from './updraft.mjs';
import {flightView} from './flight.mjs';
import {scoreView} from './scorecard.mjs';
import {recordingView} from './recordings.mjs';
import {echo} from './echo.mjs';
import {harbor} from './tide-bell.mjs';
import {ribbonViewer} from './ribbon-flight.mjs';
import {atlasViewer} from './atlas.mjs';
import {gantryViewer} from './gantry.mjs';
import {planarViewer} from './planar.mjs';
import {stationViewer} from './xr-examples.mjs';
import {jobsViewer} from './jobs.mjs';
import {elementViewer} from './elements.mjs';
import {cameraReadback} from './pass-readback.mjs';
import {exampleViewer} from './game-input.mjs';
import {previewClock} from './preview-clock.mjs';
import {gameViewer,scoreCard} from './game-runs.mjs';
import {playthroughs} from '../tools/playthroughs.mjs';
import {cameraLab} from './camera-lab.mjs';
import {checks as cameraChecks} from '../tools/rig-evidence.mjs';
import {touchCadence} from './touch-cadence.mjs';

import {movieViewer} from './movies.mjs';
import {recordingViewer} from './recording.mjs';
import {controlReplay} from './input-menus.mjs';
import {shelfViewer} from './shelf.mjs';
import {lookoutViewer} from './lookout.mjs';
import {protocolViewer} from './protocol.mjs';
import {interactionViewer,pointerViewer} from './interactions.mjs';
import {typingReplay,keyFinder} from './composition.mjs';
import {lightwell} from './lightwell.mjs';
import {filterViewer} from './filters.mjs';
import {volumeViewer} from './volumes.mjs';
import {fieldNotes} from './fieldnotes.mjs';
import {brook} from './brook.mjs';
import {ferryDesk} from './desk.mjs';
import {skyDial} from './sky.mjs';
import {filterSamples} from './panel-filters.mjs';
import {keyboardTrace} from './keyboard-trace.mjs';
import {attachments,heatmap} from './pass-outputs.mjs';
import {rayDemo} from './rays.mjs';
import {dragBoard,handSceneChart} from './canvas.mjs';
import {effectsPlot} from './effects.mjs';
import {touchView,usageView} from './inspection.mjs';
import {motion,courier} from './path.mjs';
import {raycastInspector} from './deck.mjs';
import {inlineTool} from './inline.mjs';
import {objectReplay} from './objects.mjs';
import {pictureDemo} from './pictures.mjs';
import {lightsDemo,surfaceDemo} from './lighting.mjs';
import {poseExample,catalogPages,validation} from './catalog.mjs';
import {numericFiles} from './numeric-files.mjs';

const manualOutput=stageManual('docs');
const out=manualOutput.path;
const read=path=>readFileSync(path,'utf8');
const write=(path,body)=>{mkdirSync(dirname(join(out,path)),{recursive:true});writeFileSync(join(out,path),body)};
function copy(source,path){
    if(!lstatSync(source).isFile())throw Error('Expected a file: '+source);
    mkdirSync(dirname(join(out,path)),{recursive:true});
    copyFileSync(source,join(out,path));
}
execFileSync('python3',['tools/site-kit.py','--stage',out],{stdio:'inherit'});
const kit=JSON.parse(read(out+'/downloads/packages.json'));
const paths=new Set(),search=[],seen=new Set(),images=new Set();
function index(title,tag,url,detail=''){
    if(seen.has(url))return;
    seen.add(url);
    search.push([title,tag,url,detail]);
}
function save(path,site){
    if(paths.has(path)||!/^\/([a-z0-9-]+\/)*$/.test(path))throw Error('Invalid or duplicated route '+path);
    paths.add(path);
    for(const match of site.matchAll(/src="\/images\/([\w.-]+)"/g))images.add(match[1]);
    write(path+'index.html',site);
}
const categories=Object.fromEntries(guideGroups.flatMap(([group,links])=>links.map(([url])=>[url,group])));
function page(path,title,description,category,raw,wide=false){
    if(!title||!description)throw Error('No page title or description for '+path);
    const {body,toc}=headings(raw);
    index(title,category,path,description);
    for(const [id,heading] of toc)index(heading,title,path+'#'+id);
    save(path,layout({path,title,description:description.slice(0,230),category,toc,body,wide}));
}
function starterDownload(){
    const s=kit.starter;
    return `<div class="downloads"><div><strong>Unity project · v${kit.version}</strong><p>${s.scenes.length} scenes with embedded packages</p></div>${pill('/downloads/'+s.file,icon('box')+'Download ZIP · '+bytes(s.bytes),'primary')}</div>`+
        `<details><summary>Verify the download</summary><p>Compare the SHA-256 with the <a href="/downloads/SHA256SUMS.txt">checksum list</a>.</p>${code('shasum -a 256 '+s.file,'bash')}</details>`;
}
function downloads(){
    const bundle=`<div class="downloads"><div><strong>Unity SDK · v${kit.version}</strong><p>Bridge, XR and ${samples.length} editable samples</p></div>${pill('/downloads/'+kit.bundle,icon('box')+'Download ZIP · '+bytes(kit.bytes),'primary')}</div>`;
    const files=table(['Package','Download'],kit.packages.map(p=>[`<code>${esc(p.name)}</code>`,`<a download href="/downloads/${p.file}">Tarball · ${bytes(p.bytes)}</a>`]));
    return bundle+`<details><summary>Individual packages and checksums</summary>${files}<p>Compare the SHA-256 digest with the <a href="/downloads/SHA256SUMS.txt">checksum list</a> before installation.</p>${code('shasum -a 256 '+kit.bundle,'bash')}</details>`;
}
const parity=JSON.parse(read('Validation/parity.json'));
if(parity.version!==kit.version)throw Error('Update Validation/parity.json for the current release');
const title='PolySpecs · Build games for Snap SPECS in Unity';
save('/',layout({path:'/',title,description:'Build XR games with Unity 6.7 LTS and deploy them as Snap SPECS Lenses. Get the SDK, hands-on guides, sample projects and C# reference.',body:home(kit.version,code(poseExample,'csharp','TipMarker.cs'),JSON.parse(read('Validation/simulator/orbit-foundry.json')),parity)}));
index('How it works','Overview','/#how-it-works','How PolySpecs translates gameplay, packs a standalone Lens and runs on glasses.');
const projects=JSON.parse(read('Validation/unity67-library/results.json'));
copy('Validation/unity67-library/results.json','reports/library-results67.json');
copy('Validation/unity67-library/imports.json','reports/library-imports67.json');
const inventory=JSON.parse(read('Validation/unity67-library/declarations.json'));
const dependencies=JSON.parse(read('Validation/package-api67.json'));
if(inventory.player.unity!==projects.unity)throw Error('Mismatched player and dependency survey');
copy('Validation/unity67-library/declarations.json','reports/library-declarations67.json');
if(projects.schema!==3||projects.version!==kit.version||!projects.unity.startsWith('6000.7.')||projects.player.rows.length!==84||projects.editor.rows.length!==84)throw Error('Refresh the package comparison for this SDK');
downloadsPage(page,kit);
archive(page,index,kit,parity,JSON.parse(read(out+'/downloads/history.json')));
for(const [name,path] of Object.entries(manual)){
    let {title,description,body}=markdown(read('Manual/'+name+'.md'));
    if(path==='/sprites/'){
        const photo=/<figure>[^<]*<button [^>]*><img [^>]*src="\/images\/sprite-15\.png"[^]*?<\/figure>/;
        if(!photo.test(body))throw Error('Missing Sprite Press capture');
        body=body.replace(photo,()=>spriteStudy());
    }
    if(path==='/benchmark/')body=body.replace('<h2>Compare releases</h2>',()=>'<h2>Compare releases</h2>'+scoreboard(parity))
        .replace('<h2>Package comparisons</h2>',()=>'<h2>Package comparisons</h2>'+trialNote(projects));
    if(path==='/packages/')body=body
        .replace(/(<h2>What ran in the Simulator<\/h2>\s*<p>.*?<\/p>)/s,match=>match+clients(projects))
        .replace(/(<h2>Compare the scenes<\/h2>\s*<p>.*?<\/p>)/s,match=>match+packageResults(projects))
        .replace(/(<h2>Check dependency coverage<\/h2>\s*<p>.*?<\/p>)/s,match=>match+references(inventory,dependencies))
        .replace(/(<h3>Look up a dependency<\/h3>\s*<p>.*?<\/p>)/s,match=>match+dependencyLookup(inventory,dependencies,JSON.parse(read('docs/engine-links.json')).links,kit.version));
    if(path==='/cloth/')body=body.replace('<h2>Compare the meshes</h2>',()=>'<h2>Compare the meshes</h2>'+clothViewer(write));
    if(path==='/hands/')body=body.replace(/(<h2>Trace a poke<\/h2>\s*<p>.*?<\/p>)/s,match=>match+pokeChart());
    if(path==='/animation/')body=body.replace(/(<h2>Compare a jump<\/h2>\s*<p>.*?<\/p>)/s,match=>match+movementChart(write));
    if(path==='/playables/')body=body.replace('<h2>Inspect a Timeline</h2>',()=>'<h2>Inspect a Timeline</h2>'+timelineChart(write));
    if(path==='/numerics/')body=body.replace('<h2>Follow the flock</h2>',()=>'<h2>Follow the flock</h2>'+flockChart(write));
    if(path==='/physics-core-2d/')body=body.replace('<h2>Compare Pinball</h2>',()=>'<h2>Compare Pinball</h2>'+arcMap());
    if(path==='/physics/')body=body.replace('<h3>Replay a drop</h3>','<h3>Replay a drop</h3>'+portViewer())
        .replace('<h3>Test the braking window</h3>','<h3>Test the braking window</h3>'+rallyViewer(copy))
        .replace('<h2>Compare a cast</h2>','<h2>Compare a cast</h2>'+castViewer(write))
        .replace(/(<h3>Inspect the 2D measurements<\/h3>\s*<p>.*?<\/p>)/s,match=>match+planarViewer());
    if(path==='/text-input/')body=body.replace(/(<h3>Inspect the font pages<\/h3>\s*<p>.*?<\/p>)/s,match=>match+atlasViewer());
    if(path==='/asset-bundles/')body=body.replace(/(<h2>Follow a prefab through a load<\/h2>\s*<p>.*?<\/p>)/s,match=>match+gantryViewer());
    if(path==='/rigs/')body=body.replace('<h3>Compare hand update costs</h3>','<h3>Compare hand update costs</h3>'+handSceneChart());
    if(path==='/ui/')body=body.replace('<h2>Drag beyond a button</h2>','<h2>Drag beyond a button</h2>'+dragBoard())
        .replace(/(<h2>Read a screen pointer<\/h2>\s*<p>.*?<\/p>)/s,match=>match+raycastInspector())
        .replace('<h2>Compare Unity UI renders</h2>','<h2>Compare Unity UI renders</h2>'+pictureDemo(copy));
    if(path==='/terrain/')body=body.replace(/(<h2>Play Breakwater<\/h2>\s*<p>.*?<\/p>)/s,match=>match+breakwater());
    if(path==='/trails/')body=body.replace(/(<h2>Inspect Ribbon Flight<\/h2>\s*<p>.*?<\/p>)/s,match=>match+ribbonViewer());
    if(path==='/local-assets/')body=body.replace(/(<h2>Load a group by label<\/h2>\s*<p>.*?<\/p>)/s,match=>match+shelfViewer());
    if(path==='/requests/')body=body.replace(/(<h2>Inspect a response after completion<\/h2>\s*<p>.*?<\/p>)/s,match=>match+protocolViewer());
    if(path==='/interactions/')body=body.replace(/(<h2>Follow a press through two interactions<\/h2>\s*<p>.*?<\/p>)/s,match=>match+interactionViewer());
    if(path==='/video/')body=body.replace(/(<h2>Fit a video<\/h2>\s*<p>.*?<\/p>)/s,match=>match+movieViewer());
    if(path==='/input-recording/')body=body.replace(/(<h2>Follow a press<\/h2>\s*<p>.*?<\/p>)/s,match=>match+recordingViewer());
    if(path==='/input-menus/')body=body.replace(/(<h2>Follow a control into play<\/h2>\s*<p>.*?<\/p>)/s,match=>match+controlReplay());
    if(path==='/composition/')body=body
        .replace('<h2>Follow a word</h2>',()=>'<h2>Follow a word</h2>'+typingReplay())
        .replace('<h2>Choose a key</h2>',()=>'<h2>Choose a key</h2>'+keyFinder());
    if(path==='/tabletop/')body=body.replace('<h2>Play Tide Bell</h2>',()=>'<h2>Play Tide Bell</h2>'+harbor());
    if(path==='/lightwell/')body=body.replace('<h2>Play Lightwell</h2>',()=>'<h2>Play Lightwell</h2>'+lightwell());
    if(path==='/audio/')body=body.replace('<h2>Play Echo Keys</h2>',()=>'<h2>Play Echo Keys</h2>'+echo());
    if(path==='/controls/')body=body.replace(/(<h2>Fly Updraft<\/h2>\s*<p>.*?<\/p>)/s,match=>match+updraft());
    if(path==='/volumes/')body=body
        .replace('<a href="/volumes/#inspect-the-recorded-colors">color comparison</a>','color comparison')
        .replace(/(<h2>Inspect the recorded colors<\/h2>\s*<p>.*?<\/p>)/s,match=>match+volumeViewer(write));
    if(path==='/renderer-features/')body=body
        .replace('<a href="/renderer-features/#compare-the-colors">recorded comparison</a>','recorded comparison')
        .replace(/(<h2>Compare the colors<\/h2>\s*<p>.*?<\/p>)/s,match=>match+filterViewer(write))
        .replace(/(<h2>Compare camera passes<\/h2>\s*<p>.*?<\/p>)/s,match=>match+cameraReadback())
        .replace(/(<h3>Split a camera image<\/h3>\s*<p>.*?<\/p>)/s,match=>match+attachments());
    if(path==='/gpu/')body=body.replace(/(<h3>Inspect a compute heatmap<\/h3>\s*<p>.*?<\/p>)/s,match=>match+heatmap());
    if(path==='/elements/')body=body.replace(/(<h2>Inspect the grid<\/h2>\s*<p>.*?<\/p>)/s,match=>match+elementViewer());
    if(path==='/jobs/')body=body.replace(/(<h2>Find the nearest target<\/h2>\s*<p>.*?<\/p>)/s,match=>match+jobsViewer());
    if(path==='/xr-examples/')body=body.replace(/(<h2>Follow the hands<\/h2>\s*<p>.*?<\/p>)/s,match=>match+stationViewer());
    if(path==='/games/')body=body.replace(/(<h2>Compare the runs<\/h2>\s*<p>.*?<\/p>)/s,match=>match+gameViewer())
        .replace('<h2>Choose when to read input</h2>',scoreCard()+'<h2>Choose when to read input</h2>');
    if(path==='/multiplayer/')body=body.replace(/(<h2>Compare camera views<\/h2>\s*<p>.*?<\/p>)/s,match=>match+cameraLab());
    if(path==='/cameras/')body=body.replace(/(<h2>Play Field Notes<\/h2>\s*<p>.*?<\/p>)/s,match=>match+fieldNotes())
        .replace(/(<h2>Track markers in a camera<\/h2>\s*<p>.*?<\/p>)/s,match=>match+lookoutViewer());
    if(path==='/navigation/')body=body.replace(/(<h2>Play Glowbrook<\/h2>\s*<p>.*?<\/p>)/s,match=>match+brook());
    if(path==='/animation/')body=body.replace(/(<h2>Choose a blend tree<\/h2>\s*<p>.*?<\/p>)/s,match=>match+blendExplorer());
    if(path==='/humanoid/')body=body.replace(/(<h2>Race the walkers<\/h2>\s*<p>.*?<\/p>)/s,match=>match+stride());
    if(path==='/playables/')body=body.replace(/(<h2>Drive Pocket Rail<\/h2>\s*<p>.*?<\/p>)/s,match=>match+rail());
    if(path==='/text-input/')body=body.replace(/(<p>The <a [^>]+>Score Card trial<\/a>.*?<\/p>)/s,match=>match+scoreView());
    if(path==='/performance/')body=body
        .replace(/(<h2>Inspect a flight<\/h2>\s*<p>.*?<\/p>)/s,match=>match+flightView())
        .replace(/(<h2>Compare Simulator runs<\/h2>\s*<p>.*?<\/p>)/s,match=>match+recordingView());
    if(path==='/forms/')body=body.replace(/(<h2>Play Ferry Desk<\/h2>\s*<p>.*?<\/p>)/s,match=>match+ferryDesk())
        .replace('<a href="/forms/#play-ferry-desk">Play in the browser</a> or <a href="/samples/ferry-desk/">open the sample</a>. ','');
    if(path==='/toolkit/')body=body.replace(/(<h2>Play Sky Dial<\/h2>\s*<p>.*?<\/p>)/s,match=>match+skyDial());
    if(path==='/build/')body=body.replace(/(<h3>Trace a keyboard edit<\/h3>\s*<p>.*?<\/p>)/s,match=>match+keyboardTrace());
    if(path==='/toolkit/')body=body.replace(/(<h2>Compare panel filters<\/h2>\s*<p>.*?<\/p>)/s,match=>match+filterSamples(write));
    if(path==='/rebinding/')body=body.replace(/(<h2>Try the picker<\/h2>\s*<p>.*?<\/p>)/s,match=>match+picker());
    if(path==='/input/')body=body
        .replace(/(<h2>Follow two touches<\/h2>\s*<p>.*?<\/p>)/s,match=>match+touchChart())
        .replace('<h2>Inspect a ray</h2>','<h2>Inspect a ray</h2>'+rayDemo())
        .replace(/(<h2>Follow a drag through uGUI<\/h2>\s*<p>.*?<\/p>)/s,match=>match+pointerViewer());
    if(path==='/generation/')body=body.replace(/(<h2>Check a string before storing it<\/h2>\s*<p>.*?<\/p>)/s,match=>match+inlineTool());
    if(path==='/projects/'){
        body=body.replace(/(<h3>Check the preview limit<\/h3>\s*<p>.*?<\/p>)/s,match=>match+previewClock());
        body=body.replace(/(<h2>Compare a game input<\/h2>\s*<p>.*?<\/p>)/s,match=>match+exampleViewer());
        const {runs}=JSON.parse(read('Validation/gem-effects.json'));
        const span=(rows,key)=>{
            const lo=Math.min(...rows.map(r=>r[key])),hi=Math.max(...rows.map(r=>r[key]));
            return lo===hi?String(lo):lo+'–'+hi;
        };
        const visible=['portable','NDK'].map(backend=>{
            const items=runs.filter(r=>r.backend===backend);
            return [backend==='NDK'?'Simulator · NDK':'Preview · portable',items.length,span(items,'holdFrames'),span(items,'refractionFrames')];
        });
        body=body.replace(/(<p><strong>First interaction\.<\/strong>.*?<\/p>)/s,
            m=>m+table(['Renderer','Swipes','Hold batches','Refraction batches'],visible));
    }
    if(path==='/projects/')body=body.replace(/(<h2>Compare movement step by step<\/h2>\s*<p>.*?<\/p>)/s,match=>match+courier());
    if(path==='/compute/')body=body.replace(/(<h2>Replay a path job<\/h2>\s*<p>.*?<\/p>)/s,match=>match+motion());
    if(path==='/objects/')body=body.replace(/(<h2>Inspect a clone<\/h2>\s*<p>.*?<\/p>)/s,match=>match+objectReplay());
    if(path==='/touch/')body=body.replace('<h3>Inspect the replay</h3>','<h3>Inspect the replay</h3>'+touchCadence());

    if(path==='/touch/')body=body.replace('<h2>Replay a touch</h2>','<h2>Replay a touch</h2>'+touchView(copy));
    if(path==='/usage/')body=body.replace('<h2>Explore member names</h2>','<h2>Explore member names</h2>'+usageView(write));
    if(path==='/effects/')body=body.replace('<h2>Compare billboard corners</h2>','<h2>Compare billboard corners</h2>'+effectsPlot(write));
    if(path==='/rendering/')body=body.replace('<h2>Compare lit materials</h2>','<h2>Compare lit materials</h2>'+surfaceDemo(copy));
    if(path==='/2d/')body=body.replace('<h2>Choose a control scheme</h2>',panelDemo()+'<h2>Choose a control scheme</h2>')
        .replace('<h3>Compare the captures</h3>','<h3>Compare the captures</h3>'+lightsDemo(copy));
    if(path==='/install/')body=body.replace('</p>','</p>'+downloads());
    if(path==='/arcade/')body=body.replace('</p>','</p>'+starterDownload())
        .replace('</ol>','</ol>'+figure('orbit-unity.png','Orbit Foundry in Unity. Select a planet in the Hierarchy to inspect its components.'))
        .replace('<h2>Choose your next scene</h2>',figure('orbit-start.jpg','Orbit Foundry in Lens Studio Preview.')+'<h2>Choose your next scene</h2>');
    if(path==='/start/')body=body.replace('</p>','</p><div class="actions">'+pill('/arcade/','Get the starter','primary')+pill('/install/','Install packages')+'</div>');
    page(path,title,description,categories[path],body);
}
catalogPages(page,index,kit,numericFiles(write));
const [vTitle,intro,body]=validation();
page('/validation/',vTitle,intro,'Test results',body);
copy('Validation/ribbon-flight.json','reports/ribbon-flight-reference.json');
for(const example of exampleNames)
    copy('Validation/Runtime/'+example+'.cs','examples/'+example+'.cs.txt');
copy('Validation/workshop.json','reports/pinball-reference.json');
copy('Validation/remapping.json','reports/remapping-reference.json');
copy('Validation/parameters.json','reports/parameters-reference.json');
copy('Validation/composition.json','reports/composition-reference.json');
for(const [source,out] of comparisonFiles)copy(source,out);
copy('Validation/Fixtures/sensor-timing.ndjson','reports/sensor-timing.ndjson.txt');
copy('docs/unity-links.json','reports/unity-links.json');
const deviceMD=read('Validation/device.md').replace('simulator/world-hands.json','/reports/world-hands.json')
    .replace('simulator/xr-hand-mesh-only.json','/reports/xr-hand-mesh-only.json')
    .replace('hand-skin.json','/reports/hand-skin.json').replace('hand-simulation.json','/reports/hand-simulation.json')
    .replace('../tests/hand-visuals.test.mjs','https://github.com/sherbondy/unity-polyspecs/blob/main/tests/hand-visuals.test.mjs').replaceAll('../Manual/Hands.md','Hands.md')
    .replace('../Manual/Player.md','Player.md').replace(/\]\((play-to-device(-local)?|live-hands)\.json\)/g,'](/reports/$1.json)');
const device=markdown(deviceMD);
page('/validation/device/',device.title,device.description,'Test results',device.body);
const legal='PolySpecs code and original examples are provided under the MIT license. Platform tools, dependencies and trademarks keep their respective terms.';
const licenses=[['PolySpecs','LICENSE'],['Three.js','node_modules/three/LICENSE'],['Geist','node_modules/@fontsource-variable/geist/LICENSE'],['Geist Mono','node_modules/@fontsource-variable/geist-mono/LICENSE']];
for(const n of ['ws','noble-hashes','noble-ciphers','box2d','physx','recast','freetype','harfbuzz','sheenbidi'])licenses.push([n,'Playground/Packages/com.polyspecs.bridge/Tools~/'+n+'-LICENSE.txt']);
page('/license/','Licenses',legal,'About',`<h1>Licenses</h1><p>${legal}</p><p>PolySpecs is an independent project. Unity, Snap, Lens Studio and their respective product names belong to their owners. Unity packages and Snap development tools are subject to their own terms. The upstream inventory links to third-party projects. Their applications are separate from the SDK.</p>`+
    licenses.map(([label,file])=>`<h2>${label}</h2><pre class="legal">${esc(read(file))}</pre>`).join(''));
for(const name of images)copy('docs/public/images/'+name,'images/'+name);
for(const name of ['parity','workflows','arcade-exports','stride','simulator/stride-motion','simulator/kit-stride','simulator/kit-chimes','simulator/kit-echo','simulator/kit-well','music','simulator/lexical','simulator/lanes-compact','simulator/lanes-physx','simulator/audio-download','simulator/audio-meter','simulator/sample-data',...['quay','address','lookup','spatial','delivery'].map(name=>'simulator/'+name),
    ...paceScenes.map(id=>'simulator/pace-'+id),
    'simulator/imports','simulator/intervals','simulator/scorecard','simulator/basin','hinge-frames','simulator/hingeframes','text-layout','simulator/ranges','simulator/views',
    'live-geometry',...['cue-sheet','sprite-default','sprite-layers','renderrequests','renderlist','renderstamp','vertexroom','colorgamma','colorlinear',
        'colorhdr','lensoptics','viewstudio','scalescreen','scenecopies','mirrorview','waterview','cubecapture',
        'probebox','residentcopy','arithmetic','libraryapi','regatta','streamdata','entity','conversion',
        'discovery','capacity','packedgrid','mediapages','rayfield','crosswind','vista','rootstep','gate','handpad','signals','steps','wake','channels','extent','highvolume'
    ].map(name=>'simulator/'+name),
    'game-analysis','simulator/cockpit','simulator/pairing','simulator/playerdata','simulator/actors','simulator/ambient',
    'simulator/remapping','simulator/parameters','simulator/rebinding-shot','simulator/ribbon-flight',
    'live-entry','simulator/composition','simulator/keylayout','simulator/badge',
    'simulator/ui-choices','simulator/ui-selection','simulator/ui-keycaps',
    'tide-session','simulator/tide-bell','simulator/tide-import','simulator/surface-single','simulator/surface-multiple',
    'simulator/surface-events','simulator/surface-anchors','simulator/surface-cycle',
    'api-surface','bindings67','engine-api67','package-api67',
    'httpclient-traffic',...[...indexTrials(JSON.parse(read('Validation/players67.json'))).keys()]
        .filter(key=>!comparisons.open.some(entry=>entry.id===key)).map(key=>'simulator/'+key),
    'physics-core','workshop-route','neon-shooter','sandbox-route','simulator/core2d',
    'simulator/workshop2d','simulator/shooter','simulator/pinball','simulator/sandbox2d',
    'package-survey','rendering-profiles','simulator/obscurance',
    'sample-imports','sample-imports67','package-imports','house-reference','house-reference67','simulator/house','simulator/house67',
    'farm-assigned','farm-stress','simulator/assigned-scenes','simulator/assigned-walk',
    ...projects.clients.map(({id,receipt})=>{
        if(!/^[a-z]+$/.test(id)||!receipt)throw Error('Invalid package test record');
        return 'unity67-library/simulator/pkg-'+id;
    }),
    ...['fileio','folders','binaryio','chario','linq','digest','forms','cooperation','exception','guideexamples','tasks','kernel','transition','coordinate','readback','uploads','memoryviews','stepper','mass','controls-chat','controls-menu',
        'calendar','formatting','regex','softinput','producers','assembly'].map(name=>'simulator/'+name),
    ...['30','50','60','90','api'].map(x=>'simulator/cloth-'+x),
    ...['http-direct','http-adapter','transfer','localfiles','requests'].map(name=>'simulator/transport-'+name),
    'simulator/accessor',
    'preview-cadence','simulator/queryarrays','simulator/polygonpaths','simulator/tileedits',
    'simulator/acoustics',
    'simulator/batchqueries',
    'simulator/devices',
    'simulator/filters',
    'simulator/formation',
    'simulator/geometry',
    'simulator/savegraph',
    'simulator/sheetgui',
    'simulator/trackednodes',
    'simulator/valley',
    'simulator/daylight',
    'simulator/folio',
    'simulator/inversion',
    'simulator/luma',
    'simulator/occlusion',
    'simulator/piers',
    'simulator/plates',
    'simulator/reframe',
    'simulator/signal',
    'simulator/soundstage',
    'simulator/stash',
    'simulator/swatch',
    'simulator/theatre',
    'simulator/matchmoves',
    'simulator/matchglass',
    'simulator/matchtouch',
    'simulator/patterns','simulator/bricktiles','simulator/tilepalette','simulator/digtiles','simulator/cascade',
    'jobs101',...['stream','seek1','seek2','seek3','seek4'].map(name=>'simulator/'+name),
    'stations.lock','warriors.lock',...['xr-selection','warriors','deformation','station01','station02','station03','station04','station08','station09'].map(name=>'simulator/'+name),
    'scene-order',...['hierarchy','duration','relay','sequence','bodies-native','bodies-script'].map(name=>'simulator/'+name),
    'playthrough.lock',...playthroughs.map(name=>'simulator/'+name),
    'camera-projects',...cameraChecks.map(name=>'simulator/'+name),
    'simulator/landfall','simulator/lookout','simulator/lifeline',
    'simulator/recorder','simulator/playback','simulator/reel','simulator/projector',
    'simulator/contact','simulator/digitizer','touch-samples',
    'http-evidence','simulator/protocol','simulator/shelf','simulator/stockroom','simulator/http-direct','simulator/http-adapter','simulator/transfer','simulator/localfiles','simulator/guide-read','simulator/requests','simulator/transform-jobs','simulator/cues','simulator/muted','play-to-device','play-to-device-local','live-hands','play-to-lens','play-mode','arcade','simulator/world-hands','simulator/kit-install','simulator/kit-beacon','simulator/kit-hands','simulator/kit-port','simulator/kit-rally','simulator/kit-wing','port-motion','port-unity','port-clone-motion','port-clone-unity','rally-motion','rally-unity','rally-clone-unity','simulator/rally-trace','sample-audits','starter','simulator/kit-starter','simulator/beacon-trace','simulator/port-trace','simulator/keyboard','live-ui','simulator/xr-hand-mesh-only',
    'installed-rally','installed-port','simulator/courier','courier-motion','box-boundaries','simulator/precision','simulator/deck','simulator/typepanel','simulator/menu','simulator/seed','simulator/table','simulator/fixed','random',
    'xri-controls','xri-sockets','xri-focus','simulator/harbor',
    'Fixtures/physics-rate','simulator/rally-native','simulator/rally-script','simulator/gem-pace','simulator/effectorsteps',
    'simulator/customstyles','simulator/enamel','simulator/cargo',
    ...Object.keys(JSON.parse(read('Validation/renderer-cases.json'))).map(name=>{
        if(!/^[a-z]+$/.test(name))throw Error('Invalid renderer feature trial');
        return 'simulator/urp-'+name;
    }),
    ...['focus','highland','granite','ridge','summit','channel','kit-breakwater'].map(name=>'simulator/'+name),
    ...['profile','detail','sketch','matrixboard','tiers','controls','sockets','kit-updraft'].map(name=>'simulator/'+name),
    ...['optics','targets','aperture','commands','shift','batch','stack','looking','mosaic','paletteinfo','pipeline','kit-photo'].map(name=>'simulator/'+name),
    'navigation-motion',
    ...['nav','walk','bake','sources','crossing','islands','kit-brook'].map(name=>'simulator/'+name),
    ...['graph','clocks','clips','loop','overrides','machine','director','layers','tracks','mix','lever','pose','palette','rail-play','kit-rail'].map(name=>'simulator/'+name),
    ...['entry','manifest','metro','desk-trace','kit-desk'].map(name=>'simulator/'+name),
    'painting','simulator/sky-trace','simulator/kit-sky','simulator/paint','simulator/views',
    'simulator/buffers','simulator/jobs','simulator/numeric','simulator/path','path-motion','numerics',
    'simulator/spawn','simulator/factory','simulator/workshop','simulator/primitive','rebinding','simulator/kit-picker','simulator/remap','simulator/routes','simulator/actions',
    'simulator/kit-pick','simulator/kit-pulse','simulator/kit-triangle','simulator/kit-field',
    'usage','live-wing','simulator/touches','simulator/touchlab','simulator/glasswing-trace','simulator/confetti','simulator/flight','gem-effects','simulator/sheets','simulator/xr-confetti','simulator/comfort',
    'pictures','pictures-layers','canvas-masks','canvas-masks-layers','simulator/choices','simulator/scroll','simulator/transitions',
    'hand-frames','forward','forward-layers','live-material','simulator/lit','simulator/lit-layers','simulator/ribbons','simulator/wrist','simulator/xr-wrist','simulator/graphics','simulator/canvas-space','simulator/hand-lab-skin','hand-skin','hand-simulation','simulator/xr-hand-visualizer-clean','simulator/xr-gestures-clean',
    'simulator/xr-hand-visualizer','simulator/xr-gestures-poses','edit-mode','farm','board','stencil','lighting','normals','shadows','physics','native-physics','mechanisms','planar-player','planar-simulator',
    ...['pointerowners','lettercase','posechain','shortcut','interactionqueue','compositebindings','controlpaths','rayvalues','xr-start','xr-ui','xr-keys','xr-hands','xr-gestures','xr-visualizer',
        'afterglow','badges','beacon','billboard','caption','carddrag','cargolist','carousel',
        'counterplay','cursor','dashboard','directpad','dyes','emotes','faders','flux',
        'insignia','interlock','loadout','mappedpad','menupointer','meters','packets','placard',
        'playerpad','properties','reach','readpad','reassign','resets','shutters','skyburst',
        'tactile','teamlist','tempo','theme','wayfinding',
        'xr-start-input','xr-hands-input','xr-keys-input','xr-ui-input','gem-scenes','harvest-scenes','gem-swipe','harvest-walk',
        'inputs','follow','rays','manipulation','motion','travel','capsules','responses','morphs','camera','layout','bindings','panels','highlights','drag','slices',
        'terrain','constraints','video','tiles','contours','pressure','toolkit','levels','pixels','storage','lights','particles','lines','noise','composite',
        'immediate','meshes','tiling','effectors','joints','slides','sweeps','surfaces','rigid','hinges','road','impact','planes','substep','depth','volume','dynamics-delaunay','dynamics-delaunay-wide','dynamics-simulated',
        ...JSON.parse(read('Validation/mechanisms.json')).simulator.labels.map(label=>{if(!/^physics-\d{2}$/.test(label))throw Error('Invalid report name');return label})]
        .map(key=>'simulator/'+key)]){
    copy('Validation/'+name+'.json','reports/'+name.split('/').at(-1)+'.json');
}
for(const {id} of comparisons.open)copy('Validation/observations/'+id+'.json','reports/observations/'+id+'.json');
for(const sample of samples)copy('Validation/simulator/'+sample.slug+'.json','reports/arcade/'+sample.slug+'.json');
for(const key of ['normals','shadows','pictures','pictures-layers','canvas-masks','canvas-masks-layers'])copy('Validation/simulator/'+key+'.json','reports/'+key+'-simulator.json');
for(const face of ['geist','geist-mono'])copy(`node_modules/@fontsource-variable/${face}/files/${face}-latin-wght-normal.woff2`,`assets/${face}.woff2`);
copy('docs/engine-links.json','reports/engine-links.json');
write('assets/search.json',JSON.stringify(search));
write('icon.svg',mark.replaceAll('currentColor','#a8afff'));
write('404.html',layout({path:'/404/',title:'Page unavailable',description:'Explore the PolySpecs manual.',category:'Documentation',body:'<h1>Page unavailable</h1><p>Use search to find the current guide or <a href="/archive/">open the release archive</a> for earlier Arcade projects.</p><div class="actions">'+pill('/start/','Open the manual','primary')+'</div>'}));
// The exported program can gain managed runtime features even when the
// sample itself is unchanged. Mirror the compiler's per-scene flags for
// the browser-safe helpers, keeping native and host APIs out of the site.
const browserHelpers=new Map(Object.entries({
    keywordSpace:'shaderKeywords',lightmapAccess:'lightmaps',volumeLighting:'lightProbes',fullScreenPasses:'filterSurface',
    exceptionFilters:'exceptionFilters',i64:'int64',decimal:'decimal',civilTime:'civilTime',numbers:'numbers',regex:'regularExpressions',
    animationEvents:'animationEvents',legacyAnimation:'legacyAnimation',clipEdits:'clipEdits',blendSpaces:'blendSpace',
    numerics:'mathematics',rotations:'rotations',affine:'affine',mathRandom:'mathRandom',numericText:'numericText',numericHashes:'numericHashes',
    managedText:'textOps',scheduling:'scheduling',valueContracts:'valueContracts',sceneRandom:'sceneRandom',
    textConversion:'textConversion',textAssets:'resourceFiles',fixedValues:'fixedValues',tasks:'tasks',
    ordering:'ordering',sorting:'sorting',harmonics:'harmonics',illumination:'harmonics',reactive:'reactive',
    scenes:'scenes',queries2D:'queries2D',host:'environment',locomotion:'locomotion',readers:'readers',feedback:'feedback',
    canvasApi:'canvasSpace',inputPaths:'inputPaths',inputLayouts:'inputLayouts',inputValues:'inputValues',
    inputUsers:'inputUsers',bindingDetails:'actionBindings',setupActions:'actionSetup',rebind:'rebinding',
    pointers:'pointers',uiRays:'raycasters',rectArrays:'rectArrays',
    contactEvents:'contactEvents',immediatePhysics:'immediatePhysics',panelWorld:'panelWorld',
    physicsCommands:'physicsCommands',meshAssembly:'meshAssembly',inputLibrary:'inputLibrary',
    graphicMeshes:'canvasUpdates',comparisons:'comparisons',deepLinks:'deepLinks',preferences:'preferences',storage:'storage',
    mutableMeshes:'procedural',skinSources:'skinSources',groundFeet:'groundFeet',characters:'characters',
    typography:'typography',worldText:'worldText',values:'values',collections:'collections',curves:'curves',
    panelData:'panelData',toolkit:'panelTransitions',guids:'guids',graphicsFormats:'graphicsFormats',
    panelPointers:'panelPointers',panelViews:'panelViews',panelNavigation:'panelNavigation',
    panelIcons:'panelIcons',panelMetrics:'panelMetrics',panelDefaultMetrics:'panelMetrics',panelSelection:'panelSelection',fontEngine:'fontEngine',
    panelTabs:'panelTabs',panelPanes:'panelPanes',panelGroups:'panelGroups',panelMenus:'panelMenus',listDrag:'listDrag',
    panelCurves:'panelCurves',panelBackgrounds:'panelBackgrounds',panelFilters:'panelFilters',
    particleTriggers:'particleTriggers',particleLinks:'particleLinks',particleFields:'particleFields',
    articulationValues:'articulationValues',articulations:'articulations',animationJobs:'animationJobs',
    textGenerator:'textGenerator',immediateGL:'gl',primitives:'primitives',transfers:'transfers',
    pixels:'pixels',pixelBlocks:'deflate',targets:'attachments',
    commands:'drawCommands',motionTargets:'motionTargets',animationHistory:'animationHistory',
    terrainData:'terrain',propertyBindings:'propertyBindings',arenas:'arenas',cullingResults:'cullingResults',
    sensors:'sensors',trees:'treeViews',columns:'panelColumns'
}));
function browserRuntime(modules,...scenes){
    const selected=new Set(modules);
    for(const [text] of scenes){
        const doc=JSON.parse(text);
        for(const [flag,file] of browserHelpers)if(doc[flag]!=null)selected.add(file);
        if(doc.toolkit!=null)selected.add('panelQuery');
        if(doc.panelFilters!=null)selected.add('panelEffects');
        if(doc.panelMetrics!=null||doc.textCore!=null){
            selected.add('textCore');
            selected.add('textRuns');
        }
        if(doc.panelSelection!=null||doc.textCore!=null)selected.add('textEditing');
        if(doc.types?.$modules!=null)selected.add('moduleTokens');
        if(doc.types?.$frames!=null)selected.add('managedFrames');
        if(doc.graphicMeshes)selected.add('graphicMeshes');
        if(doc.inputEvents!=null)
            for(const name of ['inputPackets','inputTraces','inputState','inputBinary','inputEvents'])selected.add(name);
        if(doc.input!=null)
            for(const name of ['touches','touchActions','actionPipeline','actionDevices','actionPhases','input'])selected.add(name);
        if(doc.input!=null||doc.xr?.devices!=null||doc.inputManager?.xrControllers!=null)selected.add('controllerChannels');
        if(doc.types?.$members!=null||Object.values(doc.types?.$reflection||{}).some(row=>row?.methods?.length))
            selected.add('memberInfo');
        if(doc.navMesh?.queries!=null)selected.add('navQueries');
        if(doc.pixels||doc.pointers||doc.meshBuffers||doc.inputEvents?.payloads||doc.hashes||doc.plugins||doc.compute)
            selected.add('storageViews');
        if(doc.storage||doc.inputEvents||doc.textConversion||doc.webOrigins||doc.plugins||doc.ar?.images||doc.fileBytes)
            selected.add('byteText');
        if(doc.ar?.images){
            selected.add('spaceCoords');
            selected.add('arImages');
        }
        if(doc.post?.parameters)selected.add('volumePrograms');
        if(doc.xr?.integratedInput)selected.add('xrSystems');
        if(doc.textAssets||doc.fixedValues||doc.hashes||doc.host?.recorders||selected.has('byteText'))selected.add('utf8');
        if(doc.types?.$shared)selected.add('sharedStorage');
        if(doc.contactEvents?.modifySize>0)selected.add('contactModify');
        if(doc.xr?.toolkit!=null)selected.add('panelWorld');
        if(doc.xr?.module!=null)selected.add('xrUI');
        if(doc.types?.$handProvider!=null)selected.add('handProvider');
        if(doc.scenePhysics||doc.queries2D)selected.add('scenePhysics');
        if(doc.voices?.generators)selected.add('generators');
        if(doc.xr?.limits)selected.add('handshapes');
        if(doc.xr?.grabs)selected.add('xrGrabs');
        if(doc.xr?.filterLists)selected.add('xrFilters');
        if(doc.post?.classic)selected.add('imageEffects');
        if(doc.xr?.devices)selected.add('trackedDevices');
        if(doc.voices?.environment)selected.add('acoustics');
        if(doc.voices?.filters)selected.add('audioFilters');
        if(doc.voices?.playables)selected.add('audioPlayables');
        if(doc.forward?.baked)selected.add('lightmaps');
        if(doc.characters||doc.sweeps)selected.add('sweeps');
        if(doc.graphicsFormats||doc.pixels||doc.compute||doc.meshBuffers)selected.add('pixelFormat');
        if(doc.compute?.volumes)selected.add('deflate');
        if(doc.types?.$reflection)selected.add('typeInfo');
    }
    if(selected.has('terrain'))selected.add('terrainPatches');
    if(selected.has('interaction')){
        selected.add('xrManagers');
        selected.add('xrTargets');
    }
    if(selected.has('preferences')||selected.has('storage'))selected.add('persistent');
    const source=[...selected].map(name=>read('Playground/Packages/com.polyspecs.bridge/Runtime~/'+name+'.js')).join('\n');
    // Start the exact reduced bundle for each embedded game. Running tests
    // against the full host runtime can mask a missing browser dependency.
    for(const [text,code] of scenes){
        const name=JSON.parse(text).name;
        const smoke=source+'\nconst state=polyScene('+text+','+code+', {bytes:s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))});\nstate.tick(1/60); state.tick(1/60);';
        runInNewContext(smoke,{atob},{filename:name+'.js',timeout:5000,contextCodeGeneration:{strings:false,wasm:false}});
    }
    return source;
}
await build({entryPoints:['docs/web/poke.js','docs/web/movement.js','docs/web/timeline.js','docs/web/flights.js','docs/web/arc-map.js','docs/web/engine.js','docs/web/benchmark.js','docs/web/packages.js','docs/web/archive.js','docs/web/downloads.js','docs/web/guide.js','docs/web/picker.js','docs/web/sky.js','docs/web/desk.js','docs/web/flight.js','docs/web/stride.js','docs/web/rail.js','docs/web/brook.js','docs/web/fieldnotes.js','docs/web/filters.js','docs/web/volumes.js','docs/web/updraft.js','docs/web/echo.js','docs/web/tide-bell.js','docs/web/composition.js','docs/web/recording.js','docs/web/movies.js','docs/web/input-menus.js','docs/web/interactions.js','docs/web/protocol.js','docs/web/shelf.js','docs/web/ribbon-flight.js','docs/web/lightwell.js','docs/web/breakwater.js','docs/web/inline.js','docs/web/canvas.js','docs/web/orbit.js','docs/web/styles.css'],outdir:out+'/assets',
    external:['/assets/*'],minify:true,bundle:true,format:'esm',target:'es2022',legalComments:'eof',logLevel:'warning',
    plugins:[{name:'reviewed-orbit',setup(ctx){
        ctx.onResolve({filter:/^polyspecs:blends$/},()=>({path:'weights',namespace:'blends'}));
        ctx.onLoad({filter:/.*/,namespace:'blends'},()=>({
            contents:read('Playground/Packages/com.polyspecs.bridge/Runtime~/blendSpace.js')+'\nexport {polyBlendSpace}',loader:'js'
        }));
        ctx.onResolve({filter:/^polyspecs:inline$/},()=>({path:'fixed',namespace:'text'}));
        ctx.onLoad({filter:/.*/,namespace:'text'},()=>({
            contents:read('Playground/Packages/com.polyspecs.bridge/Runtime~/utf8.js')+'\n'+
                read('Playground/Packages/com.polyspecs.bridge/Runtime~/fixedValues.js')+'\nexport {polyFixedValues}',loader:'js'
        }));
        ctx.onResolve({filter:/^polyspecs:screen$/},()=>({path:'mapping',namespace:'panel'}));
        ctx.onLoad({filter:/.*/,namespace:'panel'},()=>({
            contents:read('Playground/Packages/com.polyspecs.bridge/Runtime~/display.js')+'\nexport {polyScreenMapping}',loader:'js'
        }));
        ctx.onResolve({filter:/^polyspecs:harbor$/},()=>({path:'tide-bell',namespace:'tide-bell'}));
        ctx.onLoad({filter:/.*/,namespace:'tide-bell'},()=>{
            const modules=['math','codec','geometry','physics','visual','materialOps','cameras','bindings','engine',
                'locomotion','environment','display','sounds','pcm','touches','touchActions','actionPipeline',
                'actionDevices','actionPhases','input','spatial','interaction','tracking'];
            const path='Examples/tide-bell/';
            const scene=read(path+'scene.json'),program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            const chimes=[1,2,3].map(i=>readFileSync(path+'bell-'+i+'.wav').toString('base64'));
            return {contents:runtime+'\nconst doc='+scene+';\nconst program='+program+';\nconst waves='+JSON.stringify(chimes)+
                ';\nexport {polyScene,polyMath,polyDecode,doc,program,waves};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:well$/},()=>({path:'lightwell',namespace:'circuit'}));
        ctx.onLoad({filter:/.*/,namespace:'circuit'},()=>{
            const modules=['math','tracking','codec','geometry','physics','visual','materialOps','bindings','spatial',
                'interaction','cameras','renderTargets','environment','levels','display','engine','sounds','pcm'];
            const scene=read('Examples/lightwell/scene.json'),program=read('Examples/lightwell/methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\nconst doc='+scene+';\nconst program='+program+';\nexport {doc,program,polyScene};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:echo$/},()=>({path:'echo-keys',namespace:'keys'}));
        ctx.onResolve({filter:/^LensStudio:RemoteMediaModule$/,namespace:'keys'},()=>({path:'media',namespace:'keys-host'}));
        ctx.onLoad({filter:/.*/,namespace:'keys-host'},()=>({contents:"throw Error('External audio is unavailable in the sample player.');",loader:'js'}));
        ctx.onLoad({filter:/.*/,namespace:'keys'},()=>{
            const modules=['math','tracking','codec','geometry','physics','visual','materialOps','bindings','spatial',
                'interaction','cameras','renderTargets','environment','levels','display','engine',
                'sounds','pcm','soundstream','audioAnalysis'];
            const scene=read('Examples/echo-keys/scene.json'),program=read('Examples/echo-keys/methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            // This browser host only accepts generated PCM. External
            // media would require a Lens Studio decoder and licensed assets.
            if(JSON.parse(scene).voices.clips.length)throw Error('Echo Keys must generate its audio at runtime.');
            const shape='class vec3{constructor(x,y,z){this.x=x;this.y=y;this.z=z}}';
            return {contents:runtime+'\n'+shape+'\nconst doc='+scene+';\nconst program='+program+
                ';\nexport {doc,program,polyScene,polySoundStream,polyPreviewSound,polyLensSounds};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:updraft$/},()=>({path:'updraft',namespace:'valley'}));
        ctx.onLoad({filter:/.*/,namespace:'valley'},()=>{
            const modules=['math','tracking','codec','geometry','physics','visual','materialOps','bindings','spatial',
                'interaction','cameras','renderTargets','environment','levels','display','engine'];
            const trace='function rehearsal(print){\n'+read('Validation/Interop/UpdraftTrace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=read('Examples/updraft/scene.json'),program=read('Examples/updraft/methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyMath,polyScene,polyDecode,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:breakwater$/},()=>({path:'breakwater',namespace:'harbor'}));
        ctx.onLoad({filter:/.*/,namespace:'harbor'},()=>{
            const modules=['math','tracking','codec','geometry','meshSurfaces','meshCooking','terrain','procedural','rectArrays','physics','visual','materialOps','bindings','spatial',
                'interaction','xrPaths','xrManipulation','xrRig','values','cameras','renderTargets','environment','levels','display','engine'];
            const trace='function rehearsal(print){\n'+read('Validation/Interop/BreakwaterTrace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=read('Examples/breakwater/scene.json'),program=read('Examples/breakwater/methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyMath,polyScene,polyDecode,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:fieldnotes$/},()=>({path:'field-notes',namespace:'habitat'}));
        ctx.onLoad({filter:/.*/,namespace:'habitat'},()=>{
            const path='Examples/field-notes/';
            const modules=['math','codec','geometry','physics','visual','materialOps','cameras','bindings','engine','values','collections','typography',
                'ui','pictures','navigation','clipping','scroll','spatial','interaction','tracking','display','renderTargets','layout','canvasSpace'];
            const trace='function rehearsal(print){\n'+read('Validation/Interop/FieldNotesTrace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=read(path+'scene.json'),program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyMath,polyScreenMapping,polyScene,polyDecode,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:brook$/},()=>({path:'glowbrook',namespace:'pond'}));
        ctx.onLoad({filter:/.*/,namespace:'pond'},()=>{
            const path='Examples/glowbrook/';
            const modules=['math','codec','geometry','physics','visual','materialOps','cameras','bindings','engine','values','collections','typography',
                'ui','pictures','navigation','clipping','scroll','spatial','interaction','tracking','lines','curves','navTopology','navAgents','navmesh'];
            const trace='function rehearsal(print){\n'+read('Validation/Interop/GlowbrookTrace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=read(path+'scene.json'),program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyMath,polyScene,polyDecode,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:stride$/},()=>({path:'stride-sync',namespace:'stride'}));
        ctx.onLoad({filter:/.*/,namespace:'stride'},()=>{
            const path='Examples/stride-sync/';
            const modules=['math','codec','geometry','physics','visual','materialOps','cameras','bindings','engine','values',
                'collections','typography','ui','pictures','navigation','clipping','scroll','spatial','interaction','tracking',
                'touches','touchActions','actionPipeline','actionDevices','actionPhases','guids','actionBindings',
                'rebinding','actionSetup','players','input','humanMotion','animator','playables','clipPlayables'];
            const {values}=JSON.parse(read('Validation/stride-unity.json'));
            const positions=[0,1].map(i=>Array.from({length:61},(_,j)=>[0,17,45,52].flatMap(k=>
                values.slice((121*i+j)*87+k,(121*i+j)*87+k+3))).flat());
            const trace='function rehearsal(print){\nconst strideReference='+JSON.stringify(positions)+';\n'+
                read('Validation/Interop/StrideTrace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=read(path+'scene.json'),program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyMath,polyScene,polyDecode,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:rail$/},()=>({path:'pocket-rail',namespace:'railway'}));
        ctx.onLoad({filter:/.*/,namespace:'railway'},()=>{
            const path='Examples/pocket-rail/';
            const modules=['math','codec','geometry','physics','visual','materialOps','cameras','bindings','engine','values','collections','typography',
                'ui','pictures','navigation','clipping','scroll','spatial','interaction','tracking','animator','playables','clipPlayables'];
            const trace='function rehearsal(print){\n'+read('Validation/Interop/RailTrace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=read(path+'scene.json'),program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyScene,polyDecode,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:(sky|desk)$/},({path})=>({path:path==='polyspecs:desk'?'ferry-desk':'sky-dial',namespace:'observatory'}));
        ctx.onLoad({filter:/.*/,namespace:'observatory'},args=>{
            const desk=args.path==='ferry-desk',path='Examples/'+args.path+'/';
            const modules=['math','codec','geometry','physics','visual','cameras','bindings','engine','values','collections','typography',
                'display','panelEvents','panelTransitions','toolkit','painter','ui','navigation','clipping','scroll','spatial','interaction','tracking'];
            const data=read(path+'scene.json'),features=JSON.parse(data);
            for(const [flag,module] of Object.entries({
                styleSheets:'panelStyles',panelMotion:'panelMotion',panelData:'panelData',
                panelGrid:'panelGrid',panelSurfaces:'panelSurfaces',panelClips:'panelClips',
                panelMeshes:'panelMeshes',localization:'localization',scrollers:'panelScrollers',
                editFields:'textFields',keyboard:'textInput'
            }))if(features[flag]!=null)modules.push(module);
            if(features.lists!=null)modules.push('listControls','listViews');
            if(features.panelRanges!=null||features.scrollers!=null)modules.push('panelRanges');
            const trace='function rehearsal(print){\n'+read('Validation/Interop/'+(desk?'FerryDesk':'SkyDial')+'Trace.js')+'\nreturn polyExtension.beforeTick;\n}';
            const scene=data,program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\n'+trace+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyScene,polyScreenMapping,doc,program,rehearsal};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:picker$/},()=>({path:'actions',namespace:'control'}));
        ctx.onLoad({filter:/.*/,namespace:'control'},()=>{
            const path='Validation/Fixtures/picker/';
            const modules=['math','codec','geometry','physics','visual','cameras','bindings','engine','values','typography','collections','preferences',
                'spatial','touches','touchActions','actionPipeline','actionDevices','actionPhases','guids','actionBindings','rebinding','input'];
            const scene=read(path+'scene.json'),program=read(path+'methods.js');
            const runtime=browserRuntime(modules,[scene,program]);
            return {contents:runtime+'\nconst doc='+scene+';\nconst program='+program+';\nexport {polyScene,doc,program};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:canvas$/},()=>({path:'canvas',namespace:'drag'}));
        ctx.onLoad({filter:/.*/,namespace:'drag'},()=>{
            const path='Validation/Fixtures/canvas-space/';
            const scene=read(path+'scene.json'),methods=read(path+'methods.js');
            const deck='Validation/Fixtures/deck/';
            const modules=['math','codec','geometry','physics','visual','cameras','bindings','engine','values','layout','canvasSpace','ui','navigation',
                'collections','clipping','procedural','queries2D','graphicMeshes','raycasters'];
            const runtime=browserRuntime(modules,[scene,methods],[read(deck+'scene.json'),read(deck+'methods.js')]);
            return {contents:runtime+'\nconst doc='+scene+';\nconst methods='+methods+';\nconst deckDoc='+read(deck+'scene.json')+';\nconst deckCode='+read(deck+'methods.js')+';\nexport {polyScene,doc,methods,deckDoc,deckCode};',loader:'js'};
        });
        ctx.onResolve({filter:/^polyspecs:orbit$/},()=>({path:'example',namespace:'sample'}));
        ctx.onLoad({filter:/.*/,namespace:'sample'},()=>{
            // Mirror the standalone export. The interactive homepage uses local
            // pointer input and has no Lens Studio or network dependencies.
            const modules=['math','tracking','codec','forward','geometry','physics','visual','curves',
                'bindings','spatial','xrGrabs','interaction','cameras','sounds','engine'];
            const scene=read('Examples/orbit-foundry/scene.json'),methods=read('Examples/orbit-foundry/methods.js');
            const runtimeSource=browserRuntime(modules,[scene,methods]);
            return {contents:runtimeSource+'\nconst doc='+scene+';\nconst methods='+methods+';\nexport {polyScene,polyDecode,doc,methods};',loader:'js'};
        });
    }}]});
manualOutput.publish();
console.log('Generated',paths.size,'routes,',search.length,'search results,',images.size,'screenshots.');
