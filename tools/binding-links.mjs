// Only URL identifiers from public reference indexes are used. No Unity HTML,
// documentation text, game content or third-party executable code enters the site.
// Run node tools/binding-links.mjs --refresh to fetch the versioned indexes,
// then rerun without flags to update the selection offline as bindings change.
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {bindings,hooks} from '../docs/reference.mjs';
import {qualified,memberName,splitCall,namespace} from '../docs/symbols.mjs';

// Where a bundled package has no usable public DocFX index, link its
// last documented API. An external link never certifies a runtime binding.
const packages={
    addresses:'com.unity.addressables@2.7',ar:'com.unity.xr.arfoundation@6.7',
    xri:'com.unity.xr.interaction.toolkit@3.7',hands:'com.unity.xr.hands@1.10',
    input:'com.unity.inputsystem@6.7',ugui:'com.unity.ugui@2.7',math:'com.unity.mathematics@1.3',
    anim:'com.unity.2d.animation@12.0',cine:'com.unity.cinemachine@6.7',
    coreutils:'com.unity.xr.core-utils@6.0',urp:'com.unity.render-pipelines.universal@17.7',
    vfx:'com.unity.visualeffectgraph@17.7',collections:'com.unity.collections@2.5',
    srp:'com.unity.render-pipelines.core@17.7',timeline:'com.unity.timeline@6.7',
    navigation:'com.unity.ai.navigation@2.0',
    burst:'com.unity.burst@1.8',legacy:'com.unity.xr.legacyinputhelpers@2.1',
    // These older manuals still describe deprecated simulator and target types.
    xri31:'com.unity.xr.interaction.toolkit@3.1',urp12:'com.unity.render-pipelines.universal@12.1',
    // Legacy affordances and tweenables no longer have pages in the 3.7 index.
    xri26:'com.unity.xr.interaction.toolkit@2.6',
    srp175:'com.unity.render-pipelines.core@17.5'
};
const version='6000.7';
const cache='.work/unityrefs/'+version+'/';
mkdirSync(cache,{recursive:true});
function read(file,resource){
    if(process.argv.includes('--refresh')){
        execFileSync('curl',['-fsSL','--proto','=https','--compressed','--max-time','90','--retry','2','-o',cache+file+'.tmp','https://docs.unity3d.com/'+resource]);
        renameSync(cache+file+'.tmp',cache+file);
    }
    return readFileSync(cache+file,'utf8').replaceAll('\r','');
}
function index(release,file){
    const source=read(file,release+'/Documentation/ScriptReference/docdata/index.js');
    const pages=new Set(JSON.parse(source.split('var pages =')[1].split('var info =')[0].trim().replace(/;$/,'')).map(([url])=>url));
    if(pages.size<20000||!pages.has('Transform-position'))throw Error('Unexpected Unity scripting index '+release);
    return pages;
}
const current=index(version,'core-index');
// Surveyed games can refer to removed UXML traits. These types have no
// current page. Keep the last applicable manual visibly versioned.
const archived=index('6000.5','core-6000.5-index');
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
    op_Inequality:'operator_ne',op_Multiply:'operator_multiply',op_Division:'operator_divide',Item:'Index_operator',
    op_GreaterThan:'operator_gt',op_GreaterThanOrEqual:'operator_gte',op_LessThan:'operator_lt',op_LessThanOrEqual:'operator_lte'};
for(const op of ['BitwiseAnd','BitwiseOr','ExclusiveOr','LogicalNot','Decrement','Increment','Modulus',
    'OnesComplement','LeftShift','RightShift','UnaryPlus'])special['op_'+op]='operator_'+op.toLowerCase();
const selected={},missing=[];
function select(key,keys){
    const short=aliases[key]||key.replace(/^UnityEditor\./,'').replaceAll('+','.').replaceAll('\x60','_');
    // NavMeshComponents used the engine namespace before AI Navigation.
    // Link its four components to the documented package counterparts.
    const legacy=/^AI\.NavMesh(Surface|Link|Modifier|ModifierVolume)$/.test(key);
    const name=legacy?'Unity.AI.Navigation.'+key.slice(3):qualified(key);
    const ref=xrefs.get(name.replaceAll('+','.'));
    const targets={};
    // Some ambiguous type names are qualified in the index. Members
    // can use either the qualified type or the short name independently.
    const core=current.has('UnityEngine.'+short)&&!current.has(short)?'UnityEngine.'+short:short;
    const pages=!current.has(core)&&!ref&&core.startsWith('UIElements.')?archived:current;
    if(pages.has(core)){
        for(const name of keys){
            let suffix=Object.hasOwn(special,name)?special[name]:name;
            if(name==='op_Implicit'&&key==='Object')suffix='operator_Object';
            if(name==='op_Implicit'&&key==='Unity.Collections.NativeSlice\x601')suffix='operator_NativeArrayT';
            if((name==='op_Implicit'||name==='op_Explicit')&&pages.has(core+'-operator_'+core))suffix='operator_'+core;
            // Properties, fields, constructors and operators normally use "-".
            // Some API entries, including Pool counts and indexers, use ".".
            for(const separator of ['-','.']){
                if(pages.has(core+separator+suffix)){targets[name]=separator+suffix;break}
                if(short!==core&&pages.has(short+separator+suffix)){targets[name]=[short+separator+suffix];break}
            }
        }
        return [pages===current?'core':'6000.5',core,targets];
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
// Several packages publish a DocFX page for a core namespace because they
// add a handful of extensions to it. Prefer the matching core module and only
// fall back to a package that actually supplies the APIs in this index.
const providers={
    'Unity.Collections':'collections','Unity.Collections.LowLevel.Unsafe':'collections',
    'Unity.Mathematics':'math','UnityEngine.VFX':'vfx'
};
const indexes={};
for(const name of [...groups.keys()].sort()){
    const sources=groups.get(name);
    const provides=k=>packageIndexes.has(k+' '+name);
    const stem=Object.hasOwn(modules,name)&&'UnityEngine.'+modules[name]+'Module';
    if(stem&&current.has(stem)){
        indexes[name]=['core',stem];
        continue;
    }
    const id=Object.keys(packages).find(k=>(sources.has(k)||providers[name]===k)&&provides(k));
    if(id)indexes[name]=[id,packageIndexes.get(id+' '+name)];
}
const lines=Object.entries(selected).map(([key,row])=>'  '+JSON.stringify(key)+':'+JSON.stringify(row));
const output='{\n "version":'+JSON.stringify(version)+',\n "packages":'+JSON.stringify(packages)+',\n "namespaces":'+JSON.stringify(indexes,null,2)+',\n "types":{\n'+lines.join(',\n')+'\n }\n}\n';
if(process.argv.includes('--check')){
    if(output!==readFileSync('docs/unity-links.json','utf8'))throw Error('Stale docs/unity-links.json');
}else writeFileSync('docs/unity-links.json',output);
console.log(lines.length,'types and',Object.values(selected).reduce((n,row)=>n+Object.keys(row[2]).length,0),'member links.');
