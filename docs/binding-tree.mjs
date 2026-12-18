import {bindings} from './reference.mjs';
import {namespace,namespacePath,typeLabel} from './symbols.mjs';

const xri='UnityEngine.XR.Interaction.Toolkit';
const families=[
    ['engine','Unity engine','cube','Scenes, transforms, physics, navigation and animation'],
    ['interface','User interface','sample','uGUI, UI Toolkit, TextMesh Pro and events'],
    ['input','Input System','cross','Devices, actions, touches and haptics'],
    ['hands','XR Hands and tracking','device','Joints, gestures, devices and XR Core Utilities'],
    ['xri','XR Interaction Toolkit','motion','Interactors, interactables, locomotion and feedback'],
    ['ar','AR Foundation','anchor','Planes, raycasts, anchors and XR subsystems'],
    ['graphics','Rendering and 2D','sun','URP, tiles, sprite rigs, cameras and effects'],
    ['code','C# and .NET','code','Collections, math, jobs, profiling and LINQ'],
    ['sdk','PolySpecs','box','The bridge and its XR helpers'],
    ['editor','Unity Editor','key','Scene references available to exported scripts']
];
function family(ns){
    if(ns.startsWith(xri))return 'xri';
    if(/^UnityEngine\.XR\.AR(Foundation|Subsystems)\b/.test(ns))return 'ar';
    if(ns.startsWith('UnityEngine.InputSystem'))return 'input';
    if(/^(UnityEngine|Unity)\.XR\b/.test(ns))return 'hands';
    if(ns==='Unity.Properties')return 'interface';
    if(/^(TMPro|UnityEngine\.(UI|UIElements|Events|EventSystems))\b/.test(ns))return 'interface';
    if(/^UnityEngine\.(U2D|Rendering|Tilemaps|VFX|Video|ParticleSystemJobs)\b|^Unity\.Cinemachine\b/.test(ns))return 'graphics';
    if(ns==='Unity.Profiling'||ns==='UnityEngine.Profiling')return 'code';
    if(ns.startsWith('System')||/^Unity\.Collections\b/.test(ns)||ns==='Unity.Mathematics'||ns==='Unity.Jobs'||ns==='UnityEngine.Jobs')return 'code';
    if(ns.startsWith('PolySpecs'))return 'sdk';
    if(ns.startsWith('UnityEditor'))return 'editor';
    return 'engine';
}

const names=new Map();
for(const [key,raw] of Object.entries(bindings)){
    const name=namespace(key);
    if(!names.has(name))names.set(name,{name,path:namespacePath(name),types:[],count:0});
    const item=names.get(name),members=raw.split(' ').filter(Boolean);
    item.types.push({key,label:typeLabel(key),members});
    item.count+=members.length;
}
export const namespaces=[...names.values()].sort((a,b)=>a.name.localeCompare(b.name,'en'));
for(const item of namespaces)item.types.sort((a,b)=>a.label.localeCompare(b.label,'en'));
export const tree=families.map(([id,title,icon,caption])=>({
    id,title,icon,caption,nodes:namespaces.filter(n=>family(n.name)===id)
})).filter(group=>group.nodes.length);

export const directories=tree.map(({id,title})=>['/bindings/#group-'+id,title]);
export function bindingNav(path){
    const area=tree.find(g=>g.nodes.some(item=>item.path===path));
    if(!area)return [];
    const short=name=>name.endsWith('.Profiling')?name:name.startsWith(xri+'.')?name.slice(xri.length+1):name.replace(/^UnityEngine\./,'').replace(/^InputSystem\./,'');
    return [area.title,area.nodes.map(n=>[n.path,short(n.name)])];
}
