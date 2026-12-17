// Test driver for trusted, locally compiled exports. Never load project-supplied
// programs from a socket or arbitrary path into this process.
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Script,createContext} from 'node:vm';

export const root=fileURLToPath(new URL('../',import.meta.url));
export const pkg=resolve(root,'Playground/Packages/com.polyspecs.bridge');
export const runtimeFiles=['math','int64','values','harmonics','collections','buffers','nativeTables','graphicMeshes','typography','raycasters','fixedValues','nativeSort','jobs','particleJobs','mathematics','rotations','affine','mathRandom','numericText','numericHashes','tracking','codec','forward','polygons','meshSurfaces','joints3D','world3D','sweeps','queries2D','boxCore','capsules2D','joints2D','effectors2D','world2D','geometry','physics','visual','materialOps','curves','particleModels','particleContacts','surfaceEmission','particles','lines','bindings','spatial','handshapes','xrPaths','xrManipulation','xrFollow','xrRig','xrGrabs','haptics','interaction','touches','touchActions','actionPipeline','actionDevices','actionPhases','guids','actionBindings','rebinding','actionSetup','actionJson','onScreen','inputProcessors','inputUsers','players','input','clipping','canvasMasks','scroll','textInput','navigation','pictures','choices','ui','panelEvents','panelTransitions','toolkit','painter','panelData','playables','clipPlayables','directors','navBuilder','navTopology','navAgents','cloth','navmesh','cameras','cubemaps','reflectionProbes','renderTargets','drawCommands','meshCooking','terrain','postProcessing','rendererFeatures','renderGraph','textFields','listViews','panelMotion','panelStyles','panelScrollers','sounds','pcm','soundstream','audioAnalysis','transformJobs','scheduling','tasks','awaitables','typeInfo','memberInfo','textOps','exceptionFilters','workQueue','readback','apiUsage','volumes','bundles','bundleAssets','bundleCache','archiveSchemas','serializedFile','unityArchive','hashes','fileStreams','textConversion','managedResources','memoryViews','pointers','plugins','groundFeet','spawn','scenePhysics','ordering','computeImages','computeStorage','compute','attachments','graphicsFormats','storageViews','pixelFormat','deflate','ribbonMesh','trails','worldText','regularExpressions','numbers','softInput','calendars','civilTime','muscles','comparisons','valueContracts','sceneRandom','gaze','humanoidIK','deepLinks','fontEngine','canvasUpdates','decimal','byteText','webValues','webForms','webHandlers','requests','lensRead','webAssets','addressables','utf8','resourceFiles','profiling','environment','levels','gizmos','spans','rectArrays','scenes','libraries','grid','tiles','display','ik','jsonData','storage','pixels','graphs','cinema','lights','sorting','constraints','locomotion','reactive','feedback','readers','characters','movement','morphs','affordances','comfort','video','layout','canvasSpace','particleApi','slices','spriteMasks','tileCollision','shadows','turbulence','contours','composites','shapes2D','colliderMeshes','meshData','meshBuffers','procedural','imgui','humanMotion','stateBehaviours','animator','engine'];
export const runtimeSource=runtimeFiles.map(name=>readFileSync(resolve(pkg,'Runtime~',name+'.js'),'utf8')).join('\n');
const realm=createContext({}, {codeGeneration:{strings:false,wasm:false}});
export const {polyMath,polyScene,polyDecode,polyForward,polyTangents,polyPicture,polyClipMesh,polyHandPose,polyCurves,polyScreenMapping,polyContourUnion,polyComfortProfile,polyGraphWarmup}=new Script(runtimeSource+'\n;({polyMath,polyScene,polyDecode,polyForward,polyTangents,polyPicture,polyClipMesh,polyHandPose,polyCurves,polyScreenMapping,polyContourUnion,polyComfortProfile,polyGraphWarmup})',{filename:'PolySpecs.js'}).runInContext(realm);
export const decode=def=>polyDecode(def,s=>Buffer.from(s,'base64'));
export function loadExample(name) {
  const path=resolve(root,'Examples',name);
  const doc=JSON.parse(readFileSync(resolve(path,'scene.json'),'utf8'));
  const functions=readFileSync(resolve(path,'methods.js'),'utf8');
  const program=new Script('('+functions+')',{filename:name+'.js'}).runInContext(realm,{timeout:2500});
  return {doc,program};
}
// Exercise the *emitted* Bridge.js, leaving out only its Lens host start call.
// Deliberately restricted to locally built programs reviewed by the test author.
export function fromProject(path,adapter={}){
  const source=readFileSync(resolve(path,'Assets/Bridge.js'),'utf8');
  const cut=source.lastIndexOf('\npolyHost(polyConfig,');
  if(cut<0)throw Error('Unexpected generated source, missing Lens host call');
  const local=createContext({}, {codeGeneration:{strings:false,wasm:false}});
  const prelude='function requireAsset(name){return name}\n';
  const exported=new Script(prelude+source.slice(0,cut)+'\n;({doc:polyConfig.data,program:polyConfig.program,polyScene})',{filename:'Bridge.js'})
    .runInContext(local,{timeout:3000});
  const clipData=id=>{
    if(!/^[a-f0-9]{20}$/.test(id))throw Error('Unexpected PCM key');
    const packet=JSON.parse(readFileSync(resolve(path,'Assets',id+'.json'),'utf8'));
    return Buffer.from(packet.song,'base64');
  };
  return play(null,new Map(),{clipData,...adapter},exported);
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
