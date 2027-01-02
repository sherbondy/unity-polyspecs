// Test driver for trusted, locally compiled exports. Never load project-supplied
// programs from a socket or arbitrary path into this process.
import {webcrypto,createHash} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,readFileSync,readSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Script,createContext} from 'node:vm';

export const root=fileURLToPath(new URL('../',import.meta.url));
export const pkg=resolve(root,'Playground/Packages/com.polyspecs.bridge');
export const runtimeFiles=['math','int64','integerTime','values','harmonics','lightmaps','lightProbes','collections','buffers','nativeTables','bucketViews','collectionOps','bitStorage','nativeStreams','unsafeContainers','nativeText','dataStreams','graphicMeshes','typography','raycasters','fixedValues','nativeSort','jobs','physicsCommands','immediatePhysics','contactEvents','contactModify','jobProducers','particleJobs','mathematics','rotations','affine','mathRandom','numericText','numericHashes','tracking','codec','forward','polygons','surfaceArchive','meshSurfaces','joints3D','wheels','articulationValues','articulations','world3D','sweeps','queries2D','boxCore','capsules2D','joints2D','effectors2D','planar','world2D','geometry','core2dPackets','core2d','physics','visual','spriteAssets','spriteBlend','spriteStreams','shaderKeywords','materialOps','curves','particleModels','particleFields','particleContacts','particleLinks','particleTriggers','surfaceEmission','particleTrails','particles','lines','bindings','spatial','handProvider','trackedDevices','handshapes','xrPaths','xrManipulation','xrFollow','xrRig','xrManagers','xrUI','xrFilters','xrTargets','xrGrabs','haptics','interaction','touches','touchActions','actionPipeline','actionDevices','actionPhases','persistent','preferences','guids','arValues','arRecords','arMeshes','arPoints','arTracking','arCamera','arCameraImages','lensCamera','webCamTexture','microphone','lensMicrophone','mediaAccess','arAnchors','anchorIndex','arPlanes','actionBindings','inputValues','inputLayouts','inputLibrary','inputPaths','actionParameters','rebinding','actionSetup','actionJson','onScreen','inputProcessors','inputComposites','inputInteractions','inputPackets','inputTraces','inputState','inputBinary','inputEvents','inputUsers','playerManager','players','input','clipping','canvasMasks','scroll','textInput','moduleInput','navigation','pictures','choices','ui','panelViews','panelNavigation','panelWorld','panelPointers','panelEvents','panelRanges','panelGrid','panelBackgrounds','panelFilters','panelSelection','panelIcons','panelMetrics','panelCurves','panelSurfaces','panelClips','panelTransitions','panelQuery','treeViews','panelColumns','toolkit','painter','panelMeshes','panelData','localization','audioPlayables','propertyBindings','animationJobs','playables','blendSpace','legacyAnimation','clipEdits','clipPlayables','directors','navBuilder','navQueries','navTopology','navAgents','cloth','navmesh','cameras','cubemaps','reflectionProbes','renderTargets','screenCapture','customTextures','cullingGroups','drawCommands','gl','transfers','textGenerator','primitives','arImages','lensImages','sensors','headMotion','lensLocation','xrSystems','motionTargets','animationHistory','volumePrograms','meshCooking','terrainPatches','terrain','terrainPaint','terrainFoliage','terrainTargets','imageEffects','postProcessing','cullingResults','rendererFeatures','filterSurface','renderGraph','textFields','listControls','listDrag','listViews','panelMotion','panelTabs','panelPanes','panelGroups','panelMenus','panelStyles','panelScrollers','generators','audioFilters','acoustics','sounds','pcm','soundstream','audioAnalysis','transformJobs','scheduling','tasks','awaitables','typeInfo','moduleTokens','managedFrames','memberInfo','expressions','textOps','exceptionFilters','workQueue','readback','apiUsage','volumes','bundles','bundleAssets','bundleData','bundleCache','archiveSchemas','serializedFile','unityArchive','hashes','fileStreams','compressionCore','compression','textConversion','managedResources','memoryViews','pointers','arenas','sharedStorage','plugins','groundFeet','spawn','scenePhysics','ordering','computeImages','computeStorage','compute','attachments','graphicsFormats','storageViews','pixelFormat','deflate','ribbonMesh','trails','worldText','regularExpressions','numbers','softInput','calendars','civilTime','muscles','comparisons','valueContracts','sceneRandom','gaze','humanoidIK','deepLinks','fontEngine','textCore','textRuns','textEditing','canvasUpdates','decimal','byteText','webValues','webForms','webHandlers','httpTransport','requests','lensRead','webAssets','addressables','utf8','resourceFiles','profiling','deviceLanguage','environment','levels','gizmos','spans','hierarchy','rectArrays','scenes','libraries','grid','tiles','display','controllerChannels','legacyInput','ik','jsonData','storage','pixels','imageConversion','textureAtlas','graphs','cinema','lights','sorting','constraints','locomotion','reactive','feedback','readers','characters','movement','morphs','affordances','comfort','movieData','video','layout','canvasSpace','particleApi','slices','spriteMasks','tileCollision','shadows','turbulence','contours','composites','shapes2D','colliderMeshes','meshData','meshAssembly','meshBuffers','meshResiduals','procedural','skinSources','textLayout','imgui','humanMotion','stateBehaviours','animationEvents','animator','engine'];
export const runtimeSource=runtimeFiles.map(name=>readFileSync(resolve(pkg,'Runtime~',name+'.js'),'utf8')).join('\n');
const realm=createContext({}, {codeGeneration:{strings:false,wasm:false}});
// Supply the Lens byte codec within the isolated JS context. A local
// observer can emit the same usage blocks without a Node callback.
const codec=readFileSync(resolve(pkg,'Runtime~/byteText.js'),'utf8');
const lensBytes=`const Base64=(()=>{
  ${codec}
  const bytes=polyByteText({exception:message=>Error(message)});
  return {encode:bytes.base64,decode:bytes.binary};
})();`;
new Script(lensBytes).runInContext(realm);
export const {polyMath,polyScene:sceneFactory,polyDecode,polyForward,polyTangents,polyPicture,polyClipMesh,polyHandPose,polyCurves,polyScreenMapping,polyScreenSurface,polyContourUnion,polyComfortProfile,polyGraphWarmup}=new Script(runtimeSource+'\n;({polyMath,polyScene,polyDecode,polyForward,polyTangents,polyPicture,polyClipMesh,polyHandPose,polyCurves,polyScreenMapping,polyScreenSurface,polyContourUnion,polyComfortProfile,polyGraphWarmup})',{filename:'PolySpecs.js'}).runInContext(realm);
// The native regression run exercises the same fixtures and assertions as
// the script run. An actual compiled project always supplies its own factory.
export const polyScene=process.env.POLYSPECS_TEST_PLANAR==='1'?
  (await import('./planar-host.mjs')).exercisePlanar(sceneFactory):sceneFactory;
export const decode=def=>polyDecode(def,s=>Buffer.from(s,'base64'));
// An archived export can contain the earlier zero-argument iterator
// table. Only restore routes for compiler-generated IEnumerator factories
// with an existing slot. Never infer a callable from an ordinary hook.
// Signed projects always execute their own embedded runtime.
export function upgradeIteratorTables(doc) {
  const types=doc.types;
  if(!types?.$bases||Object.values(types).some(t=>t?.$routines))return;
  for(const [state,bases] of Object.entries(types.$bases)){
    if(!Array.isArray(bases)||!bases.includes('System.Collections.IEnumerator'))continue;
    const parts=/^(.+)\+<([^<>]+)>d__\d+$/.exec(state);
    if(!parts||!Object.hasOwn(types,parts[1]))continue;
    const table=types[parts[1]],name=parts[2];
    if(!table||!Object.hasOwn(table,name)||!Number.isInteger(table[name])||table[name]<0)continue;
    table.$routines??=Object.create(null);
    table.$routines[name]=[table[name],0];
  }
}
export function loadExample(name) {
  const path=resolve(root,'Examples',name);
  const doc=JSON.parse(readFileSync(resolve(path,'scene.json'),'utf8'));
  upgradeIteratorTables(doc);
  const functions=readFileSync(resolve(path,'methods.js'),'utf8');
  const program=new Script('('+functions+')',{filename:name+'.js'}).runInContext(realm,{timeout:2500});
  return {doc,program};
}
// Exercise the *emitted* Bridge.js, leaving out only its Lens host start call.
// Deliberately restricted to locally built programs reviewed by the test author.
function projectProgram(path){
  const source=readFileSync(resolve(path,'Assets/Bridge.js'),'utf8');
  const cut=source.lastIndexOf('\npolyHost(polyConfig,');
  if(cut<0)throw Error('Unexpected generated source, missing Lens host call');
  const local=createContext({}, {codeGeneration:{strings:false,wasm:false}});
  // Offer exactly the fixed bundled scene asset to the evaluated loader.
  // Never expose a URL resolver, arbitrary file paths or a host callback.
  if(source.includes("requireAsset('./PolyScene.json').getString()")){
    const file=resolve(path,'Assets','PolyScene.json');
    const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
      const stat=fstatSync(fd);
      if(!stat.isFile()||stat.size<1||stat.size>512*1024*1024)throw Error('Invalid packaged scene');
      local.polySceneText=readFileSync(fd,'utf8');
    }finally{closeSync(fd)}
  }
  const prelude=`${lensBytes}
  function requireAsset(name){
    if(name!=='./PolyScene.json')return name;
    return {getString(){const text=polySceneText;delete globalThis.polySceneText;return text}};
  }\n`;
  const outputs=';({doc:polyConfig.data,program:polyConfig.program,polyScene,manifest:polyConfig.content,'+
    'tracks:typeof polyTracks==="undefined"?{}:polyTracks,queue:typeof polyContentQueue==="function"?polyContentQueue:null})';
  return new Script(prelude+source.slice(0,cut)+'\n'+outputs,{filename:'Bridge.js'})
    .runInContext(local,{timeout:15000});
}
function startProject(path,adapter,exported){
  const clipData=id=>{
    if(!/^[a-f0-9]{20}$/.test(id))throw Error('Unexpected PCM key');
    if(Object.hasOwn(exported.tracks,id)&&exported.tracks[id]?.bytes)return exported.tracks[id].bytes.slice();
    const packet=JSON.parse(readFileSync(resolve(path,'Assets',id+'.json'),'utf8'));
    return Buffer.from(packet.song,'base64');
  };
  return play(null,new Map(),{clipData,...adapter},exported);
}
export function fromProject(path,adapter={}){
  const program=projectProgram(path);
  if(program.manifest)throw Error('Use await fromMediaProject(path) for exports with a Content folder');
  return startProject(path,adapter,program);
}

// Exercise the signed media index using the emitted loader. Only read local
// siblings of this export, never the configured URL or an unsigned index.
export async function fromMediaProject(path,adapter={}){
  const program=projectProgram(path);
  const {manifest,tracks,queue,doc}=program;
  if(!manifest)return startProject(path,adapter,program);
  if(!queue)throw Error('Missing media loader');
  const directory=resolve(path,'..','Content');
  if(!lstatSync(directory).isDirectory())throw Error('Expected a local Content directory');
  let done=false,error;
  const job=queue(manifest,doc,tracks,{
    async fetch(url){
      const name=url.slice(manifest.base.length);
      if(!url.startsWith(manifest.base)||!/^[a-f0-9]{64}\.bin$/.test(name))throw Error('Invalid media URL');
      return {status:200,url,async bytes(){
        const fd=openSync(resolve(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
        try{
          const stat=fstatSync(fd);
          if(!stat.isFile()||stat.size<1||stat.size>2097152)throw Error('Invalid media page');
          const bytes=Buffer.alloc(stat.size);
          let at=0;
          while(at<bytes.length){
            const n=readSync(fd,bytes,at,bytes.length-at,at);
            if(!n)throw Error('Truncated media page');
            at+=n;
          }
          return bytes;
        }finally{closeSync(fd)}
      }};
    },
    async digest(bytes){return createHash('sha256').update(bytes).digest()},
    binary:true,encode:bytes=>Buffer.from(bytes).toString('base64'),
    status(state,received,total,index,count,reason){
      if(reason)error=Error('Media page '+(index+1)+' of '+count+' failed verification ('+reason+')');
    },
    finish(){done=true},
    fault(reason){error=reason}
  });
  try{
    for(let i=0;i<manifest.pages.length&&!done;i++){
      job.update(0);
      await new Promise(resolve=>setImmediate(resolve));
      if(error)throw error;
    }
    if(!done)throw Error('Incomplete media verification');
  }finally{job.close()}
  return startProject(path,adapter,program);
}
export function play(name,storage=new Map(),adapter={},exported=null) {
  const {doc,program}=exported||loadExample(name);
  const audio=[],messages=[],logs=[];
  const store={getAllKeys:()=>Array.from(storage.keys()),getString:k=>storage.get(k),putString:(k,v)=>storage.set(k,v),has:k=>storage.has(k),remove:k=>storage.delete(k)};
  const state=(exported?.polyScene||polyScene)(doc,program,{random:n=>webcrypto.getRandomValues(new Uint8Array(n)),bytes:s=>Buffer.from(s,'base64'),shadowMesh:id=>decode(doc.meshes[id]),audio:(n,...a)=>audio.push([n.name,...a]),send:(...a)=>messages.push(a),log:m=>logs.push(m),store,...adapter},adapter.native||null);
  function tick(count=1,dt=1/60){for(let i=0;i<count;i++)state.tick(dt)}
  function tap(x=.5,y=.5,id=0) {state.pointer(x,y,true,id);tick();state.pointer(x,y,false);tick()}
  const scripts=()=>state.nodes.filter(n=>!n.prefab).flatMap(n=>n.scripts);
  const script=type=>scripts().find(s=>s.$type===type||s.$type.endsWith('.'+type));
  return {state,doc,program,storage,tick,tap,script,scripts,audio,messages,logs};
}
