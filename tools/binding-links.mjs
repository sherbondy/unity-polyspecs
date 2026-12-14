// Only URL identifiers from public reference indexes are used. No Unity HTML,
// documentation text, game content or third-party executable code enters the site.
// Run node tools/binding-links.mjs --refresh to fetch the versioned indexes,
// then rerun without flags to update the selection offline as bindings change.
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {bindings,hooks} from '../docs/reference.mjs';
import {qualified,memberName} from '../docs/symbols.mjs';

const packages={
    xri:'com.unity.xr.interaction.toolkit@3.7',hands:'com.unity.xr.hands@1.10',
    input:'com.unity.inputsystem@1.14',ugui:'com.unity.ugui@2.0',math:'com.unity.mathematics@1.3',
    anim:'com.unity.2d.animation@12.0',cine:'com.unity.cinemachine@3.1',
    coreutils:'com.unity.xr.core-utils@2.5',urp:'com.unity.render-pipelines.universal@17.2',
    vfx:'com.unity.visualeffectgraph@17.2',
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
const xrefs=new Map();
for(const [id,pkg] of Object.entries(packages)){
    const raw=read(id+'-xref','Packages/'+pkg+'/xrefmap.yml');
    const rows=new Map();
    // DocFX emits a simple uid, href, commentId record. Read this subset only.
    for(const item of raw.split('\n- uid: ').slice(1)){
        const path=item.match(/^  href: api\/([\w.-]+)\.html(?:#([\w-]+))?$/m);
        const info=item.match(/^  commentId: (T|M|P|E|F|Overload):([^\s(]+)/m);
        if(!path||!info)continue;
        const [,kind,uid]=info;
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
    const ref=xrefs.get(qualified(key).replaceAll('+','.'));
    const targets={};
    if(pages.has(core)){
        for(const name of keys){
            let suffix=Object.hasOwn(special,name)?special[name]:name;
            if(name==='op_Implicit'&&key==='Object')suffix='operator_Object';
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
for(const key of Object.keys(bindings).sort()){
    if(key.startsWith('System.')||key.startsWith('PolySpecs.'))continue;
    const names=bindings[key].split(' ').map(memberName);
    if(key==='MonoBehaviour')names.push(...hooks);
    const row=select(key,[...new Set(names)].sort());
    if(row)selected[key]=row;
}
console.log('No public page:',missing.join(', ')||'none');
const lines=Object.entries(selected).map(([key,row])=>'  '+JSON.stringify(key)+':'+JSON.stringify(row));
const output='{\n "version":'+JSON.stringify(version)+',\n "packages":'+JSON.stringify(packages)+',\n "types":{\n'+lines.join(',\n')+'\n }\n}\n';
if(process.argv.includes('--check')){
    if(output!==readFileSync('docs/unity-links.json','utf8'))throw Error('Stale docs/unity-links.json');
}else writeFileSync('docs/unity-links.json',output);
console.log(lines.length,'types and',Object.values(selected).reduce((n,row)=>n+Object.keys(row[2]).length,0),'member links.');
