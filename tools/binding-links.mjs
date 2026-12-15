// Only URL identifiers from public reference indexes are used. No Unity HTML,
// documentation text, game content or third-party executable code enters the site.
// Run node tools/binding-links.mjs --refresh to fetch the versioned indexes,
// then rerun without flags to update the selection offline as bindings change.
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {bindings,hooks} from '../docs/reference.mjs';
import {qualified,memberName,splitCall,namespace} from '../docs/symbols.mjs';

const packages={
    addresses:'com.unity.addressables@2.7',
    xri:'com.unity.xr.interaction.toolkit@3.7',hands:'com.unity.xr.hands@1.10',
    input:'com.unity.inputsystem@1.14',ugui:'com.unity.ugui@2.0',math:'com.unity.mathematics@1.3',
    anim:'com.unity.2d.animation@12.0',cine:'com.unity.cinemachine@3.1',
    coreutils:'com.unity.xr.core-utils@2.5',urp:'com.unity.render-pipelines.universal@17.2',
    vfx:'com.unity.visualeffectgraph@17.2',collections:'com.unity.collections@2.5',
    srp:'com.unity.render-pipelines.core@17.2',timeline:'com.unity.timeline@1.8',
    navigation:'com.unity.ai.navigation@2.0',
    burst:'com.unity.burst@1.8',legacy:'com.unity.xr.legacyinputhelpers@2.1',
    // These older manuals still describe deprecated simulator and target types.
    xri31:'com.unity.xr.interaction.toolkit@3.1',urp12:'com.unity.render-pipelines.universal@12.1',
    // Legacy affordances and tweenables no longer have pages in the 3.7 index.
    xri26:'com.unity.xr.interaction.toolkit@2.6'
};
const version='6000.2';
const cache='.work/unityrefs/';
mkdirSync(cache,{recursive:true});
function read(file,resource){
    if(process.argv.includes('--refresh')){
        execFileSync('curl',['-fsSL','--proto','=https','--compressed','--max-time','90','--retry','2','-o',cache+file+'.tmp','https://docs.unity3d.com/'+resource]);
        renameSync(cache+file+'.tmp',cache+file);
    }
    return readFileSync(cache+file,'utf8').replaceAll('\r','');
}
const source=read('core-index',version+'/Documentation/ScriptReference/docdata/index.js');
const pages=new Set(JSON.parse(source.split('var pages =')[1].split('var info =')[0].trim().replace(/;$/,'')).map(([url])=>url));
if(pages.size<20000||!pages.has('Transform-position'))throw Error('Unexpected Unity scripting index');
const xrefs=new Map(),packageIndexes=new Map();
for(const [id,pkg] of Object.entries(packages)){
    const raw=read(id+'-xref','Packages/'+pkg+'/xrefmap.yml');
    const rows=new Map();
    // DocFX emits a simple uid, href, commentId record. Read this subset only.
    for(const item of raw.split('\n- uid: ').slice(1)){
        const path=item.match(/^  href: api\/([\w.-]+)\.html(?:#([\w-]+))?$/m);
        const info=item.match(/^  commentId: (N|T|M|P|E|F|Overload):([^\s(]+)/m);
        if(!path||!info)continue;
        const [,kind,uid]=info;
        if(kind==='N'){
            if(path[1]===uid&&!path[2])packageIndexes.set(id+' '+uid,path[1]);
            continue;
        }
        if(kind==='T'){
            if(!xrefs.has(uid))xrefs.set(uid,{id,stem:path[1],members:{}});
            if(xrefs.get(uid).id===id)rows.set(path[1],uid);
            continue;
        }
        // Mathematics uses separate pages for overload groups.
        if(kind==='Overload'&&!path[2]){
            const owner=rows.get(path[1].slice(0,path[1].lastIndexOf('.')));
            if(owner&&uid.startsWith(owner+'.')){
                const name=uid.slice(owner.length+1).replace(/^#ctor$/,'.ctor');
                xrefs.get(owner).members[name]=path[1].slice(xrefs.get(owner).stem.length);
            }
            continue;
        }
        const owner=rows.get(path[1]);
        if(!owner||!path[2]||!uid.startsWith(owner+'.'))continue;
        const name=uid.slice(owner.length+1).replace(/\x60\x60\d+$/,'').replace(/^#ctor$/,'.ctor');
        const {members}=xrefs.get(owner);
        // Prefer the actual property/event or first concrete overload over a
        // generated overload heading, which may be absent in older packages.
        if(kind!=='Overload'&&!Object.hasOwn(members,name))members[name]=path[2];
    }
    if(!rows.size)throw Error('Unexpected DocFX index '+pkg);
}

const aliases={'UIElements.VisualElementTransformExtensions':'UIElements.VisualElementExtensions'};
const special={'.ctor':'ctor',op_Addition:'operator_add',op_Subtraction:'operator_subtract',op_Equality:'operator_eq',
    op_Inequality:'operator_ne',op_Multiply:'operator_multiply',op_Division:'operator_divide',Item:'Index_operator'};
const selected={},missing=[];
function select(key,keys){
    const core=aliases[key]||key.replace(/^UnityEditor\./,'').replaceAll('+','.').replaceAll('\x60','_');
    // NavMeshComponents used the engine namespace before AI Navigation.
    // Link its four components to the documented package counterparts.
    const legacy=/^AI\.NavMesh(Surface|Link|Modifier|ModifierVolume)$/.test(key);
    const name=legacy?'Unity.AI.Navigation.'+key.slice(3):qualified(key);
    const ref=xrefs.get(name.replaceAll('+','.'));
    const targets={};
    if(pages.has(core)){
        for(const name of keys){
            let suffix=Object.hasOwn(special,name)?special[name]:name;
            if(name==='op_Implicit'&&key==='Object')suffix='operator_Object';
            if(name==='op_Implicit'&&key==='Unity.Collections.NativeSlice\x601')suffix='operator_NativeArrayT';
            // Properties, fields, constructors and operators normally use "-".
            // Some API entries, including Pool counts and indexers, use ".".
            for(const separator of ['-','.']){
                if(pages.has(core+separator+suffix)){targets[name]=separator+suffix;break}
            }
        }
        return ['core',core,targets];
    }
    if(ref){
        const prefix=ref.stem.replace(/\W/g,'_')+'_';
        for(const name of keys){
            const fragment=ref.members[name];
            if(typeof fragment!=='string')continue;
            if(fragment.startsWith(prefix))targets[name]=fragment.slice(prefix.length);
            if(fragment.startsWith('.'))targets[name]=fragment;
        }
        return [ref.id,ref.stem,targets];
    }
    missing.push(key);
}
// The usage explorer includes calls without a standalone binding. An upstream
// reference is useful for these too. Listing the URL never adds compiler support.
const requested=new Map(Object.entries(bindings).map(([key,calls])=>[key,calls.split(' ').map(memberName)]));
for(const [call] of JSON.parse(readFileSync('Validation/usage.json','utf8')).members){
    const [key,member]=splitCall(call);
    if(!requested.has(key))requested.set(key,[]);
    requested.get(key).push(memberName(member));
}
for(const key of [...requested.keys()].sort()){
    if(key.startsWith('System.')||key.startsWith('PolySpecs.'))continue;
    const names=requested.get(key);
    if(key==='MonoBehaviour')names.push(...hooks);
    // Unity documents the nested delegate on the field that receives it.
    if(key==='LowLevel.PlayerLoopSystem')names.push('updateDelegate');
    const row=select(key,[...new Set(names)].sort());
    if(row)selected[key]=row;
}
console.log('No public binding page:',missing.filter(key=>Object.hasOwn(bindings,key)).join(', ')||'none');
console.log('Other surveyed types without a public page:',missing.filter(key=>!Object.hasOwn(bindings,key)).length);
// DocFX publishes namespace landing pages. The core scripting index has
// module pages instead. Only use a module for namespaces it actually covers.
const groups=new Map();
for(const key of Object.keys(bindings)){
    const name=namespace(key);
    if(!groups.has(name))groups.set(name,new Set());
    if(selected[key])groups.get(name).add(selected[key][0]);
}
const modules={
    UnityEngine:'Core','UnityEngine.Animations':'Animation','UnityEngine.Audio':'Audio',
    'UnityEngine.Assertions':'Core','UnityEngine.Events':'Core','UnityEngine.Pool':'Core',
    'UnityEngine.Jobs':'Core','UnityEngine.Networking':'UnityWebRequest',
    'UnityEngine.SceneManagement':'Core','UnityEngine.ParticleSystemJobs':'ParticleSystem',
    'UnityEngine.SubsystemsImplementation':'Subsystems','UnityEngine.Tilemaps':'Tilemap',
    'UnityEngine.UIElements':'UIElements','UnityEngine.Video':'Video','Unity.Properties':'Properties',
    'UnityEngine.XR':'XR','UnityEngine.Playables':'Core','UnityEngine.AI':'AI',
    'Unity.Profiling':'Core','UnityEngine.Profiling':'Core'
};
const indexes={};
for(const name of [...groups.keys()].sort()){
    const sources=groups.get(name);
    const id=Object.keys(packages).find(k=>sources.has(k)&&packageIndexes.has(k+' '+name));
    if(id)indexes[name]=[id,packageIndexes.get(id+' '+name)];
    else if(Object.hasOwn(modules,name)){
        const stem='UnityEngine.'+modules[name]+'Module';
        if(pages.has(stem))indexes[name]=['core',stem];
    }
}
const lines=Object.entries(selected).map(([key,row])=>'  '+JSON.stringify(key)+':'+JSON.stringify(row));
const output='{\n "version":'+JSON.stringify(version)+',\n "packages":'+JSON.stringify(packages)+',\n "namespaces":'+JSON.stringify(indexes,null,2)+',\n "types":{\n'+lines.join(',\n')+'\n }\n}\n';
if(process.argv.includes('--check')){
    if(output!==readFileSync('docs/unity-links.json','utf8'))throw Error('Stale docs/unity-links.json');
}else writeFileSync('docs/unity-links.json',output);
console.log(lines.length,'types and',Object.values(selected).reduce((n,row)=>n+Object.keys(row[2]).length,0),'member links.');
