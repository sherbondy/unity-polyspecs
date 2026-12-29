// Value-type InputBinding snapshots are distinct from the live action plan.
// Only an override or setup call can change an action's bindings.
function polyActionBindings(M,S,hooks){
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const lower=str=>String(str||'').toLowerCase();
    const empty=()=>({$type:'InputSystem.InputBinding',$struct:true,path:null,action:null,name:null,groups:null,
        processors:null,interactions:null,overridePath:null,overrideProcessors:null,overrideInteractions:null,
        id:S.guids.value(),isComposite:false,isPartOfComposite:false});
    // Script-created actions have no asset identifiers. Give each declaration
    // a distinct ID within this replay, stable for the same creation order.
    let generated=0;
    function id(){
        if(generated>=0xffffffff)throw S.exception('Too many input bindings');
        return 'b90cc68b-56b4-485d-8a2b-'+(++generated).toString(16).padStart(12,'0');
    }
    function view(b){
        const path=b.composite??b.path??null;
        return {$type:'InputSystem.InputBinding',$struct:true,id:S.guids.value(b.noId?undefined:b.id),action:b.action||null,name:b.name||b.part||null,groups:b.groups||null,
            path:own(b,'originalPath')?b.originalPath:path,overridePath:own(b,'originalPath')?path:null,
            processors:own(b,'originalProcessors')?b.originalProcessors:b.processors??null,
            overrideProcessors:own(b,'originalProcessors')?b.processors??'':null,
            interactions:own(b,'originalInteractions')?b.originalInteractions:b.interaction??null,
            overrideInteractions:own(b,'originalInteractions')?b.interaction??'':null,
            isComposite:b.composite!==undefined,isPartOfComposite:b.part!==undefined};
    }
    function entries(x,includeMissing=false){
        if(x.maps)return x.maps.flatMap(m=>entries(m,includeMissing));
        if(x.actions){
            const rows=x.actions.flatMap(a=>entries(a));
            if(includeMissing&&x.unassigned)for(const binding of x.unassigned)
                rows.push({action:null,binding,index:-1});
            if(!x.order)return rows;
            // Repeated IDs must not silently remove a binding. Reused IDs
            // can occur when a map is assembled from several JSON records.
            const byId=new Map(),ordered=[],used=new Set();
            for(let i=rows.length-1;i>=0;i--){
                const row=rows[i],id=row.binding.id;
                if(!byId.has(id))byId.set(id,[]);
                byId.get(id).push(row);
            }
            for(const key of x.order){
                const row=byId.get(key)?.pop();
                if(row){ordered.push(row);used.add(row)}
            }
            for(const row of rows)if(!used.has(row))ordered.push(row);
            return ordered;
        }
        return x.bindings.map((binding,index)=>({action:x,binding,index}));
    }
    function same(a,b){return b!=null&&lower(a).split(';').some(v=>v!==''&&lower(b).split(';').includes(v))}
    function equals(a,b){
        if(!a||!b||a.$type!==b.$type)return false;
        const eq=(x,y)=>x==null||y==null?x===y:lower(x)===lower(y);
        return eq(a.overridePath??a.path,b.overridePath??b.path)&&
            eq(a.overrideProcessors??a.processors,b.overrideProcessors??b.processors)&&
            eq(a.overrideInteractions??a.interactions,b.overrideInteractions??b.interactions)&&
            eq(a.groups,b.groups)&&eq(a.action,b.action);
    }
    // The resolver includes ungrouped bindings in every scheme.
    // InputBinding.Matches and rebinding filters remain strict.
    function matches(mask,b,resolving=false){
        if(!mask)return true;
        return ['name','action','groups','path'].every(k=>mask[k]==null||
            resolving&&k==='groups'&&!b.groups||same(mask[k],b[k]))&&
            (!mask.id||mask.id.id===S.guids.value().id||mask.id.id===b.id.id);
    }
    // Map devices take precedence over the asset. null inherits the
    // parent and an explicit empty list suppresses every device.
    function devices(owner){
        return owner.devices??owner.asset?.devices??null;
    }
    function setDevices(owner,value){
        const before=owner.devices;
        if(value==null&&before==null||
           value!=null&&before!=null&&value.length===before.length&&value.every((d,i)=>before[i]===d))return;
        const maps=owner.maps||[owner],parent=owner.asset||owner;
        hooks.notify(parent,7);
        owner.devices=value?.slice()??null;
        for(const m of maps){
            if(owner!==m&&m.devices!=null)continue;
            for(const a of m.actions)hooks.resolve(a);
        }
        hooks.notify(parent,8);
    }
    function accepts(action,b){
        const map=action.map;
        const list=map&&devices(map);
        if(list&&!list.some(d=>supports(b.path,d)))return false;
        if(!action.mask&&!map?.mask&&!map?.asset?.mask)return true;
        const item=view(b);
        return matches(action.mask,item,true)&&matches(map?.mask,item,true)&&matches(map?.asset?.mask,item,true);
    }
    function mask(x,value){
        if(value==null&&!x.mask)return;
        const owner=x.map?.asset||x.map||x.asset||x;
        const actions=x.maps?x.maps.flatMap(m=>m.actions):x.actions||[x];
        hooks.notify(owner,7);
        x.mask=value==null?null:M.copy(value);
        for(const action of actions)hooks.change(action);
        hooks.notify(owner,8);
    }
    // Part layouts describe the value a composite consumes. An axis can
    // accept a key, a button, a trigger or a single stick direction.
    function expectedLayout(composite,part){
        if(!composite||!part)throw S.exception('Specify a composite and part.','System.ArgumentNullException');
        const root=lower(composite),name=lower(part);
        if(root==='axis'||root==='1daxis')return /^(negative|positive)$/.test(name)?'Axis':null;
        if(root==='dpad'||root==='2dvector'||root==='3dvector'){
            if(/^(up|down|left|right)$/.test(name)||root==='3dvector'&&/^(forward|backward)$/.test(name))return 'Axis';
            return null;
        }
        if(/^(buttonwith)?onemodifier$/.test(root)&&name==='modifier'||
            /^(buttonwith)?twomodifiers$/.test(root)&&/^modifier[12]$/.test(name)||
            /^(buttonwithonemodifier|buttonwithtwomodifiers)$/.test(root)&&name==='button')return 'Button';
        return null;
    }
    function schemes(x){return (x.schemes||x.asset?.schemes||[]).map(s=>({
        $type:'InputSystem.InputControlScheme',$struct:true,name:s.name,bindingGroup:s.bindingGroup,
        requirements:s.requirements.map(r=>({$type:'InputSystem.InputControlScheme+DeviceRequirement',$struct:true,...r}))
    }))}
    function supports(path,device){
        if(!path||!device)return false;
        const layout=lower(device.layout);
        const required=path.startsWith('*/')?'*':lower(path.match(/^<([^>]+)>/)?.[1]);
        if(required!=='*'&&required!==layout&&!(required&&hooks.layouts?.basedOn(layout,required))&&!(required==='pointer'&&['mouse','touchscreen','pen'].includes(layout)))return false;
        if(/\{RightHand\}/i.test(path)&&device.side!==2||/\{LeftHand\}/i.test(path)&&device.side!==1)return false;
        return true;
    }
    function usable(x,device){
        if(device==null)throw S.exception('A device is required.','System.ArgumentNullException');
        if(x.schemes?.length)return x.schemes.some(s=>s.requirements.some(r=>supports(r.controlPath,device)));
        return entries(x,true).some(r=>supports(r.binding.path,device));
    }
    function scheme(name,x,args){
        if(name==='SupportsDevice')return +x.requirements.some(r=>supports(r.controlPath,args[0]));
        if(name==='get_deviceRequirements')return x.requirements.map(M.copy);
        if(name==='get_isAND')return +!x.isOR;
        if(name==='get_isOR'||name==='get_isOptional')return +!!x[name.slice(4)];
        if(name.startsWith('get_'))return x[name.slice(4)];
        throw S.exception('Unknown control scheme operation '+name);
    }
    function human(path,options=0,target=null){
        if(hooks.paths){
            const info={};
            const flags=(options&1?0:4)|(options&2?0:2);
            const text=hooks.paths.call('InputSystem.InputControlPath','ToHumanReadableString',null,
                [path,S.ref(info,'layout',null),S.ref(info,'path',null),flags,target]);
            return [text,info.layout,info.path];
        }
        const match=/^<([^>]+)>(?:\{[^}]+\})?\/(.+)$/.exec(path||'');
        if(!match)return [path||'',null,null];
        const [,device,control]=match;
        const info=hooks.sources.describe({deviceLayout:device,device:lower(device),name:lower(control).replace(/[{}]/g,'')});
        const label=(!(options&1)&&info.short)||info.display;
        return [label+((options&2)?' ['+device+']':''),device,control];
    }
    function display(b,options=0,interaction=null){
        // The action stores effective fields. Build an InputBinding copy
        // only for a caller that needs the public value, never just to
        // look up a label. Overrides can change between two notifications.
        const original=!!(options&8),override=own(b,'originalPath');
        if(!hooks.paths&&!options&&!override&&!own(b,'originalInteractions')&&b.display!==undefined)
            return [b.display,b.layout||null,b.control||null];
        const path=original&&override?b.originalPath:b.composite??b.path;
        const first=hooks.paths&&path&&hooks.pipeline.expand(path)[0];
        const active=first?hooks.control(first):null;
        const info=human(path,options,active&&hooks.sources.available(active)?active:null);
        return title(info,b.interaction&&interaction?b.interaction+';'+interaction:b.interaction||interaction,options);
    }
    function title(info,spec,opts){
        if(!spec||!info[0]||opts&4)return info;
        const names=new Map([['hold','Hold'],['slowtap','Slow Tap'],['tap','Tap'],['press','Press'],['multitap','Multi Tap']]);
        const words=[];
        const re=/([a-z0-9]+)\s*(?:\([^()]*\))?\s*(?:[,;]|$)/ig;
        let m;
        while((m=re.exec(spec))){
            const word=names.get(lower(m[1]));
            if(word)words.push(word);
        }
        if(words.length)info[0]=words.join(' or ')+' '+info[0];
        return info;
    }
    function call(name,x,args,target){
        const [a,b,c,d,e,f]=args;
        if(name==='.ctor'){
            const value={...empty(),path:a,action:b,groups:c,processors:d,interactions:e,name:f};
            if(target?.$ref)S.write(target,value);
            return value;
        }
        if(name==='MaskByGroup'||name==='MaskByGroups')return {...empty(),groups:Array.isArray(a)?a.filter(Boolean).join(';'):a};
        if(name==='Matches')return +matches(x,S.get(a));
        if(name==='Equals')return +equals(x,S.get(a));
        if(name==='op_Equality'||name==='op_Inequality')return +(equals(a,b)===(name==='op_Equality'));
        if(name==='GetNameOfComposite')return x.isComposite?x.path?.split('(')[0]?.trim()||null:null;
        if(name==='ToDisplayString'){
            const options=args.length>=4?c:a;
            const info=x.isComposite?['',null,null]:title(human(options&8?x.path:x.overridePath??x.path,options),
                x.overrideInteractions??x.interactions,options);
            if(args.length>=4){S.write(a,info[1]);S.write(b,info[2])}
            return info[0];
        }
        if(name==='get_hasOverrides')return +(x.overridePath!=null||x.overrideProcessors!=null||x.overrideInteractions!=null);
        if(name==='get_effectivePath')return x.overridePath??x.path;
        if(name==='get_effectiveProcessors')return x.overrideProcessors??x.processors;
        if(name==='get_effectiveInteractions')return x.overrideInteractions??x.interactions;
        const key=name.slice(4);
        if(name.startsWith('set_')){x[key]=key.startsWith('is')?!!a:a;return}
        if(name.startsWith('get_'))return key.startsWith('is')?+!!x[key]:M.copy(x[key]);
        throw S.exception('Unsupported input binding operation '+name);
    }
    return {expectedLayout,view,empty,call,entries,matches,display,human,equals,id,accepts,devices,setDevices,mask,schemes,scheme,supports,usable};
}
