// The module table renders at build time. Load individual signatures and
// Unity's page IDs only when a reader drills down or searches.
const root=document.querySelector('[data-engine]');
const library=new Set(root.dataset.library.split(' '));
const form=root.querySelector('form');
const {q,module:assembly,state}=form.elements;
const list=root.querySelector('.ea-list');
const results=root.querySelector('.ea-results');
const summary=root.querySelector('[role=status]');
const pageSize=40;
let entries,loading,iteration=0;
const count=v=>v.toLocaleString('en-US');
const presentKinds=['ran','built','none'];
const kinds=['Observed','Compiled only','No evidence'];
const findKey=text=>text.toLowerCase().replace(/(?:get_|set_|add_|remove_)/g,'').replace(/::|\+/g,'.').replace(/\s/g,'');
const read=async path=>{
    const result=await fetch('/reports/'+path+'.json');
    if(!result.ok)throw Error(path);
    return result.json();
};
async function load(){
    const [{modules,programs},{links}]=await Promise.all([read('engine-api67'),read('engine-links')]);
    const all=[];
    for(const [name,types] of Object.entries(modules)){
        const group=name.slice(12,-6);
        for(const [owner,members] of Object.entries(types)){
            const namespace=owner.slice(0,owner.lastIndexOf('.'));
            const short=owner.slice(namespace.length+1);
            const target=links[owner];
            for(const [method,b=0,c=-1,m=0,e=-1] of members){
                const key=method.split(/[(#]/,1)[0].replace(/^(get|set|add|remove)_/,'');
                const suffix=target?.[1][key];
                const ref=suffix&&(/^[.-]/.test(suffix)?target[0]+suffix:suffix);
                const status=c>=0||e>=0?0:b||m?1:2;
                const title=owner+'.'+key;
                all.push({owner,short,namespace,group,method,ref,typeRef:target?.[0],status,
                    path:findKey(title),search:findKey(owner+'.'+method),
                    paths:[[programs[b-1],c,'Binding'],[programs[m-1],e,'C#']].filter(([label])=>label)});
            }
        }
    }
    return all;
}

function node(type,text,klass){
    const el=document.createElement(type);
    if(text!==null)el.textContent=text;
    if(klass)el.className=klass;
    return el;
}
function anchor(text,href,klass){
    const el=node('a',text,klass);
    el.href=href;
    return el;
}
function reference(label,page){
    return anchor(label+' ↗','https://docs.unity3d.com/6000.7/Documentation/ScriptReference/'+page+'.html','ea-ref');
}
function link(params){
    const query=new URLSearchParams();
    for(const [key,value] of Object.entries(params))if(value)query.set(key,value);
    return '/engine/'+(query.size?'?'+query:'');
}
function destination(item){
    return link({module:item.group,type:item.owner,state:state.value});
}
function witness(label,bit,path){
    const dir=library.has(label)?'unity67-library/simulator':'simulator';
    const url='https://github.com/sherbondy/unity-polyspecs/blob/v'+root.dataset.engine+'/Validation/'+dir+'/'+encodeURIComponent(label)+'.json';
    const row=node('span',null,'ea-replay');
    row.append(node('span',path),anchor(label,url),node('span',bit>=0?'bit '+bit:'compiled'));
    return row;
}
function methodCode(item){
    const signature=item.method;
    const split=signature.indexOf('(');
    const code=node('code',null);
    code.title=signature;
    const name=signature.slice(0,split).replace(/#(\d+)$/,(_,n)=>
        '<'+Array.from({length:Number(n)},(_,i)=>'T'+i).join(', ')+'>');
    code.append(node('b',name));
    const args=signature.slice(split).replaceAll('->',' → ').replaceAll(',',', ')
        .replaceAll('!!','T').replace(/!(\d+)/g,'U$1').replace(/\x60\d+</g,'<');
    code.append(document.createTextNode(args));
    return code;
}
function show(page,matching,params){
    const fragment=document.createDocumentFragment();
    const start=pageSize*(page-1);
    const selected=matching.slice(start,start+pageSize);
    let previous=null;
    if(params.type){
        const scope=node('div',null,'ea-scope');
        scope.append(node('span',params.type),anchor('All types',link({...params,type:'',page:''})));
        fragment.append(scope);
    }
    if(!matching.length){
        fragment.append(node('p','No matching declarations. Clear a filter or try a shorter type or method name.'));
    }
    for(const item of selected){
        if(previous!==item.owner){
            const header=node('div',null,'ea-type');
            const titles=node('div',null);
            titles.append(node('small',item.group+' · '+item.namespace),anchor(item.short,destination(item)));
            header.append(titles);
            if(item.typeRef)header.append(reference('Unity type',item.typeRef));
            fragment.append(header);
            previous=item.owner;
        }
        const method=node('div',null,'ea-method');
        const body=node('div',null,'ea-signature');
        body.append(methodCode(item));
        if(item.ref)body.append(reference('Unity reference',item.ref));
        const evidence=node('div',null,'ea-proof');
        const tag=node('span',null,'ea-'+presentKinds[item.status]);
        tag.append(node('i',null),document.createTextNode(kinds[item.status]));
        evidence.append(tag);
        for(const path of item.paths)evidence.append(witness(...path));
        method.append(body,evidence);
        fragment.append(method);
    }
    const pages=Math.ceil(matching.length/pageSize);
    if(pages>1){
        const nav=node('div',null,'ea-page');
        nav.append(page>1?anchor('← Previous',link({...params,page:page-1})):node('span',''),
            node('span',count(page)+' / '+count(pages)),page<pages?anchor('Next →',link({...params,page:page+1})):node('span',''));
        fragment.append(nav);
    }
    results.replaceChildren(fragment);
    summary.textContent=matching.length?count(start+1)+'–'+count(start+selected.length)+' of '+count(matching.length)+' methods':'0 methods';
}
const clean=(el,value)=>{
    el.value=value??'';
    if(el.selectedIndex===-1)el.selectedIndex=0;
    return el.value;
};
async function display(url,scroll=false){
    const current=++iteration;
    const {searchParams:values}=url;
    const module=clean(assembly,values.get('module')),kind=clean(state,values.get('state'));
    const type=values.get('type')||'';
    const text=clean(q,values.get('q'));
    const needles=text.trim().split(/\s+/).map(findKey).filter(Boolean);
    const browse=!module&&!type&&!kind&&!needles.length;
    list.hidden=!browse;
    results.hidden=browse;
    if(scroll){
        form.scrollIntoView({block:'start'});
        summary.focus({preventScroll:true});
    }
    if(browse){
        summary.textContent=(assembly.length-1)+' modules';
        results.replaceChildren();
        return;
    }
    if(!entries){
        summary.textContent='Opening the method inventory…';
        results.replaceChildren();
        try{
            loading??=load();
            entries=await loading;
        }catch{
            loading=undefined;
            if(current===iteration){
                const retry=node('button','Retry');
                retry.type='button';
                retry.onclick=()=>display(new URL(location.href));
                summary.textContent='The method inventory could not load. ';
                summary.append(retry);
            }
            return;
        }
        if(current!==iteration)return;
    }
    const matching=entries.filter(e=>(!module||module===e.group)&&(!kind||kind===presentKinds[e.status])
        &&(!type||e.owner===type)&&needles.every(s=>e.search.includes(s)));
    if(needles.length){
        const rank=e=>needles.reduce((n,s)=>n+(e.path.endsWith('.'+s)||e.path===s?0:e.path.includes(s)?1:2),0);
        matching.sort((a,b)=>rank(a)-rank(b));
    }
    const page=Math.max(1,Math.min(Math.trunc(Number(values.get('page')))||1,Math.ceil(matching.length/pageSize)));
    show(page,matching,{module,type,q:text,state:kind});
}
function navigate(target,{replace=false,scroll=false}={}){
    const url=new URL(target,location.href);
    history[replace?'replaceState':'pushState']({},'',url);
    display(url,scroll);
}
function filter(replace=false){
    const scope=new URL(location.href).searchParams;
    navigate(link({q:q.value,module:assembly.value,state:state.value,
        type:assembly.value===scope.get('module')?scope.get('type'):''}),{replace});
}
root.addEventListener('click',event=>{
    const internal=event.target.closest('a[href^="/engine/?"]');
    if(!internal||event.button||event.altKey||event.metaKey||event.shiftKey||event.ctrlKey)return;
    event.preventDefault();
    navigate(internal.href,{scroll:true});
});
form.addEventListener('reset',e=>{e.preventDefault();navigate('/engine/');q.focus()});
form.addEventListener('submit',e=>{e.preventDefault();filter(true)});
q.addEventListener('input',()=>filter(true));
for(const el of [state,assembly])el.addEventListener('change',()=>filter());
window.addEventListener('popstate',()=>display(new URL(location.href)));
summary.tabIndex=-1;
form.hidden=false;
display(new URL(location.href));
