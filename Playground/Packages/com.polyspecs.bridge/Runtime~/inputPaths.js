// InputControlPath resolves live controls against project-specific metadata.
// Each device owns one tree. Listing it must not sample untouched controls or
// create a second copy of a control already held by an InputAction.
function polyInputPaths(M,S,h){
    const layoutRows=S.doc.inputPaths,entries=new Map(),definitions=new Map();
    const list=typeof polyControlLists==='function'?polyControlLists(M,S):null;
    const partType='InputSystem.InputControlPath+ParsedPathComponent';
    const tokenType='InputSystem.Utilities.InternedString';
    const is=x=>x?.$type===tokenType;
    const lower=x=>(x||'').toLowerCase();
    const arg=(x,name,empty=false)=>{
        if(x==null||empty&&x==='')throw S.exception('Provide '+name+'.','System.ArgumentNullException');
        return x;
    };
    const invalid=()=>{throw S.exception('Index outside the control path.','System.IndexOutOfRangeException')};
    const value=x=>x?.$box?x.value:x;
    const word=x=>is(x)?value(x).text||null:x;
    function token(text){
        return {$struct:true,$type:tokenType,text:text||null};
    }
    function intern(op,x,[a,b],target){
        const s=word(x),left=word(a),right=word(b);
        switch(op){
            case '.ctor':{
                const result=token(a);
                if(target?.$ref)S.write(target,result);
                return result;
            }
            case 'get_length':return s?.length||0;
            case 'IsEmpty':return +!s;
            case 'ToLower':return s?s.toLowerCase():null;
            case 'ToUpper':return s?s.toUpperCase():null;
            case 'ToString':return s||'';
            case 'op_Implicit':return left||'';
            case 'GetHashCode':return s?S.boxes.hash(s.toUpperCase()):0;
            case 'Equals':return +((is(a)||typeof left==='string')&&lower(s)===lower(left));
            case 'CompareTo':return compare(s,left);
            case 'op_Equality':return +(compare(left,right)===0);
            case 'op_Inequality':return +(compare(left,right)!==0);
            case 'op_LessThan':return +(compare(left,right)<0);
            case 'op_GreaterThan':return +(compare(left,right)>0);
        }
    }
    function compare(a,b){
        if(a==null||b==null)return (b==null?1:0)-(a==null?1:0);
        a=a.toUpperCase();b=b.toUpperCase();
        return a===b?0:a<b?-1:1;
    }
    for(const key of Object.keys(layoutRows))if(key!=='$items')entries.set(lower(key),layoutRows[key]);
    for(const key of Object.keys(layoutRows.$items||{}))definitions.set(lower(key),layoutRows.$items[key]);

    // The parsed view preserves escaped text. The lookup view interprets
    // backslashes and glob stars, including those in a layout or usage.
    function parse(path){
        const parts=[];
        let i=0;
        function field(end){
            const start=i;
            while(i<path.length&&path[i]!==end){
                if(path[i]==='\\'&&i+1<path.length)i++;
                i++;
            }
            const text=path.slice(start,i);
            if(end!=='/'&&i<path.length)i++;
            return text;
        }
        while(i<path.length){
            if(path[i]==='/')i++;
            const start=i,usages=[];
            let layout='',displayName='';
            if(path[i]==='<'){i++;layout=field('>')}
            while(path[i]==='{'){i++;usages.push(field('}'))}
            if(path[i]==='#'&&path[i+1]==='('){i+=2;displayName=field(')')}
            const name=field('/');
            if(i===start)break;
            parts.push({$struct:true,$type:partType,layout,usages,name,displayName,end:i});
        }
        return parts;
    }
    const unescape=x=>x.replace(/\\(.)/g,'$1');
    const show=x=>x.replace(/\\(.)(?=.)/g,'$1');
    const exact=(pattern,name)=>lower(unescape(pattern))===lower(name);
    // A bounded-memory wildcard search. Never interpret user strings as regexes.
    function glob(pattern,name){
        if(!pattern.includes('*'))return exact(pattern,name);
        pattern=lower(pattern);name=lower(name);
        let i=0,j=0,star=-1,next=0;
        while(j<name.length){
            if(pattern[i]==='*'){star=++i;next=j;continue}
            const escaped=pattern[i]==='\\'&&i+1<pattern.length;
            const at=i+(escaped?1:0);
            if(pattern[at]===name[j]){i=at+1;j++;continue}
            if(star<0)return false;
            i=star;j=++next;
        }
        while(pattern[i]==='*')i++;
        return i===pattern.length;
    }
    const parents=new Map((S.doc.inputLayouts||[]).map(([k,v])=>[lower(k),v]));
    function layoutTest(pattern,layout,test){
        if(test===exact&&h.layouts)return h.layouts.basedOn(layout,unescape(pattern));
        for(let n=0;layout&&n<=parents.size;n++){
            if(test(pattern,layout))return true;
            layout=parents.get(lower(layout));
        }
        return false;
    }
    function accepts(part,node,search){
        const test=search?glob:exact;
        if(search&&[part.layout,part.displayName,...part.usages].some(v=>v.endsWith('*')))return false;
        if(part.layout&&!layoutTest(part.layout,node.row[2],test))return false;
        if(part.displayName&&!test(part.displayName,node.row[3]))return false;
        if(part.usages.some(u=>u&&!node.usages.some(t=>test(u,t))))return false;
        return !part.name||part.name==='*'||test(part.name,node.name)||
            search&&(!part.name.includes('*')||!lower(node.name).startsWith(lower(part.name.split('*')[0])))&&node.row[5].some(a=>test(part.name,a));
    }

    const trees=new WeakMap(),owners=new WeakMap();
    function tree(device){
        if(!device)return null;
        if(trees.has(device))return trees.get(device);
        const rows=entries.get(lower(device.layout))||[];
        const rootRow=rows[0]||[-1,device.name,device.layout,device.name,null,[],[],device.$type,0,0,'','System.Byte[]'];
        const root={device,row:rootRow,name:device.name,usages:rootRow[6].slice(),path:'',parent:null,children:[],byName:new Map()};
        if(device.side)root.usages.push(device.side===1?'LeftHand':'RightHand');
        root.all=[root];root.root=root;
        trees.set(device,root);
        owners.set(device,root);
        for(let i=1;i<rows.length;i++){
            const row=rows[i],parent=root.all[row[0]];
            const path=(parent.path?parent.path+'/':'')+row[1];
            const node={row,name:row[1],usages:row[6],path,parent,root,device,children:[]};
            parent.children.push(node);
            root.all.push(node);
            root.byName.set(lower(path),node);
        }
        for(const node of root.all)for(const alias of node.row[5]){
            const key=lower((node.parent?.path?node.parent.path+'/':'')+alias);
            if(!root.byName.has(key))root.byName.set(key,node);
        }
        return root;
    }
    function bindingPath(path){
        const match=typeof path==='string'&&/^<([^>]+)>(?:\{(Left|Right)Hand\})?\/(.+)$/i.exec(path);
        if(!match||!entries.has(lower(match[1])))return path;
        const base=entries.get(lower(match[1]))[0][2];
        const d=h.device(base,match[2]?lower(match[2])==='left'?1:2:0);
        const node=tree(d).byName.get(lower(match[3]));
        if(!node)return path;
        const device=base==='Gamepad'||lower(d.layout)===lower(base)?d.path:path.slice(0,path.indexOf('/'));
        return device+'/'+node.path;
    }
    function description(c){
        if(!c)return null;
        if(owners.has(c))return owners.get(c);
        if(c.$device)return tree(c);
        const root=tree(c.sourceDevice||h.device(c.deviceLayout||c.device,c.side));
        const node=root.byName.get(lower(c.name));
        if(node)owners.set(c,node);
        return node;
    }
    function attach(c){
        const node=description(c);
        if(node?.parent&&node.row[7])c.$type=node.row[7];
    }
    function instance(node){
        if(!node)return null;
        if(!node.parent)return node.device;
        if(!node.control){
            const c=h.control(node.device.path+'/'+node.path,null,true);
            owners.set(c,node);
            c.$type=node.row[7];
            node.control=c;
        }
        return node.control;
    }
    function rebindInfo(c){
        const node=description(c);
        if(!node?.parent)return null;
        const {row,root,device}=node;
        return {layout:row[2],synthetic:!!(row[9]&2),noisy:!!(row[9]&1),device:device.layout,
            exact:fullPath(node),relative:node.path,usages:root.usages};
    }
    function bindingFor(c,exact){
        const data=rebindInfo(c);
        if(!data||exact)return data?.exact;
        // The most general device that still declares the control keeps
        // saved overrides usable with other compatible models.
        let layout=data.device;
        const visited=new Set();
        while(layout&&!visited.has(layout)){
            visited.add(layout);
            const parent=parents.get(lower(layout))||h.layouts?.call('GetNameOfBaseLayout',[layout]);
            if(!parent||!entries.has(lower(parent)))break;
            const base=tree(h.device(parent));
            const value=base.byName.get(lower(data.relative));
            if(!value||lower(value.row[2])!==lower(data.layout))break;
            layout=parent;
        }
        return '<'+layout+'>'+data.usages.map(name=>'{'+name+'}').join('')+'/'+data.relative;
    }
    function fullPath(node){
        return '/'+node.device.name+(node.path?'/'+node.path:'');
    }
    function fits(obj,type){
        return !type||type==='System.Object'||obj.$type===type||h.matches(obj,type);
    }
    function match(path,c,prefix){
        const parts=parse(arg(path,'a path',true));
        const chain=[];
        for(let n=description(arg(c,'a control'));n;n=n.parent)chain.push(n);
        if(!chain.length)return false;
        for(let i=0;i<chain.length;i++){
            if(!parts[i])return prefix&&path.length===(i?parts[i-1].end:0)+1*(path.endsWith('/')?1:0);
            if(!accepts(parts[i],chain[chain.length-1-i],false))return false;
        }
        return !prefix||parts.length===chain.length&&parts[parts.length-1].end===path.length;
    }
    function find(c,path,index,child,multi,generic){
        const root=description(arg(c,'a control'));
        if(multi||child)arg(path,'a path');
        if(!path&&!multi||!root)return [];
        index=index||0;
        if(index<0||index>=path.length||path==='/'&&index===0)invalid();
        const text=path.slice(index);
        if(/(^|[^\\])\/\//.test(text))return [];
        const parts=parse(text);
        if(!parts.length)invalid();
        const found=[];
        function byUsage(device,depth){
            const usage=parts[depth].usages[0];
            if(!usage&&path.endsWith('{'))throw S.exception('Unterminated usage.','System.ArgumentException');
            // Iterate the ordered usage table (a control can appear twice).
            // The Input System advances past a matched usage before retrying
            // the segment on subsequent entries, including wildcard tails.
            let cursor=usage;
            for(const node of device.all){
                if(!node.parent)continue;
                for(const label of node.usages){
                    if(!cursor){cursor=usage;continue}
                    const star=cursor.indexOf('*');
                    const wildcard=star>=0&&lower(label).startsWith(lower(cursor.slice(0,star)));
                    const complete=glob(cursor,label)&&!cursor.endsWith('*');
                    if(!wildcard&&!complete){cursor=usage;continue}
                    cursor=complete?null:cursor.slice(star);
                    if(depth+1===parts.length||!complete){
                        const control=instance(node);
                        if(fits(control,generic)){
                            found.push(control);
                            if(!multi)return true;
                        }
                    }else{
                        const previous=found.length;
                        if(walk(node.children,depth+1))return true;
                        if(previous<found.length&&!usage.includes('*'))return false;
                    }
                }
            }
            return false;
        }
        function walk(nodes,depth){
            const p=parts[depth];
            for(const node of nodes){
                if(!accepts(p,node,true))continue;
                if(depth+1===parts.length){
                    const obj=instance(node);
                    if(fits(obj,generic)){
                        found.push(obj);
                        if(!multi)return true;
                    }
                }else{
                    const next=parts[depth+1];
                    // Unity resolves usage segments from the device,
                    // even below a nested control.
                    if(next.usages.length&&!next.layout){
                        if(byUsage(node.root,depth+1))return true;
                    }else if(walk(node.children,depth+1))return true;
                }
            }
            return false;
        }
        walk(child?root.children:[root],0);
        return found;
    }
    function append(target,matches){
        const output=S.get(target)||list.create();
        for(const item of matches)list.call('Add',output,[item]);
        S.write(target,output);
        return matches.length;
    }
    // Layout declarations scan forward to the first matching suffix. A
    // trailing star must start before the declared name has been exhausted.
    function declared(pattern,name){
        pattern=lower(unescape(pattern));name=lower(name);
        let offset=0;
        for(let n=0;n<pattern.length;n++){
            if(offset>=name.length)return false;
            if(pattern[n]==='*'){
                while(pattern[n+1]==='*')n++;
                if(n===pattern.length-1)return true;
                offset=name.indexOf(pattern[++n],offset);
                if(offset<0)return false;
            }else if(name[offset]!==pattern[n])return false;
            offset++;
        }
        return offset===name.length;
    }

    function controlLayout(path,parts){
        const slash=path.lastIndexOf('/');
        if(slash<=0)return null;
        if(path[slash+1]==='<'&&path.endsWith('>')&&path.length>slash+2)return path.slice(slash+2,-1);
        const first=parts[0];
        if(first?.name==='*')throw S.exception('Layout query starts with a wildcard.','System.NotImplementedException');
        if(!first?.layout||parts.length<2)return null;
        if(parts[1].name==='*')return '*';
        if(parts[parts.length-1].end!==path.length)return null;
        let possible=new Set([unescape(first.layout)]);
        for(let i=1;i<parts.length;i++){
            const p=parts[i],next=new Set();
            for(const key of possible){
                const def=definitions.get(lower(key));
                if(!def)continue;
                for(const [name,layout,,,,usages] of def[1]){
                    if(p.layout&&!declared(p.layout,layout)||p.name&&!declared(p.name,name))continue;
                    if(p.usages.some(u=>u&&!usages.some(t=>declared(u,t))))continue;
                    next.add(layout);
                }
            }
            possible=next;
        }
        return possible.size===1?possible.values().next().value:null;
    }
    function friendly(args){
        const [path,a,b,c,d]=args,outputs=!!a?.$ref;
        const flags=outputs?c:a,root=outputs?d:b;
        const short=!!(flags&4),omit=!!(flags&2);
        function result(text,device=null,relative=null){
            if(outputs){S.write(a,device);S.write(b,relative)}
            return text;
        }
        if(!path)return result('');
        if(root){
            const actual=find(root,path,0,false,false)[0]||(match(path,root,false)?root:null);
            if(actual){
                const node=description(actual),row=node.row;
                const label=short&&row[4]||row[3];
                return result(label+(omit?'':' ['+node.root.row[3]+']'),node.device.layout,node.path||null);
            }
        }
        const parts=parse(path),segments=[];
        let device=null,title='',relative=null,parent=null;
        for(let i=0;i<parts.length;i++){
            const p=parts[i],words=[],wild=p.name==='*';
            if(wild)words.push('Any');
            const labels=p.usages.filter(Boolean).map(show);
            if(labels.length)words.push(labels.join(' & '));
            let next=p.layout||null,key=null;
            if(next)words.push(definitions.get(lower(next))?.[0]||show(next));
            if(p.name&&!wild){
                const label=lower(p.name),array=/^(.+?)(\d+)$/.exec(label);
                const options=definitions.get(lower(parent))?.[1];
                let text=null;
                if(options)for(const [id,type,long,small,size] of options){
                    const indexed=size>0&&array&&lower(id)===array[1];
                    if(!indexed&&lower(id)!==label)continue;
                    const n=indexed?Number(array[2].split('').reverse().join('')):-1;
                    key=(relative?relative+'/':'')+id+(indexed?n:'');
                    next=next||type;
                    text=short&&small||long;
                    if(indexed&&text)text+=' #'+n;
                    break;
                }
                words.push(text||show(p.name));
            }
            if(p.displayName)words.push('"'+show(p.displayName)+'"');
            if(!i){device=next;title=words.join(' ')}
            else segments.push(words.join(' '));
            parent=next;relative=key;
        }
        const text=segments.join('/')+(!omit&&title?' ['+title+']':'');
        return result(text||path,device,relative);
    }
    function query(op,args,generic){
        const [a,b,c,d]=args;
        switch(op){
            case 'Combine':{
                const p=a?fullPath(description(a)):'';
                return !b?p:!p&&b[0]==='/'?b:p+'/'+b;
            }
            case 'Matches':case 'MatchesPrefix':return +match(a,b,op==='MatchesPrefix');
            case 'ToHumanReadableString':return friendly(args);
            case 'Parse':return parse(arg(a,'a path',true));
            case 'TryGetDeviceUsages':{
                const labels=parse(arg(a,'a path'))[0]?.usages;
                return labels?.length?labels.map(unescape):null;
            }
            case 'TryGetDeviceLayout':{
                const p=parse(arg(a,'a path'))[0];
                return p?.layout?unescape(p.layout):p?.name==='*'?'*':null;
            }
            case 'TryGetControlLayout':return controlLayout(arg(a,'a path'),parse(a));
            case 'TryFindControl':case 'TryFindChild':return find(a,b,c,op==='TryFindChild',false,generic)[0]||null;
            case 'TryFindControls':{
                const ref=c?.$ref?c:d;
                const found=find(a,b,c?.$ref?d:c,false,true,generic);
                return ref?append(ref,found):found;
            }
        }
    }

    function usage(op,d,name){
        const root=tree(arg(d,'a device')),u=word(name);
        const at=root.usages.findIndex(x=>lower(x)===lower(u));
        if(op==='SetDeviceUsage'){
            if(!root.usages.length&&!u||root.usages.length===1&&at===0)return;
            root.usages=u?[u]:[];
        }else{
            if(!u)throw S.exception('Usage cannot be empty.','System.ArgumentException');
            if(op==='AddDeviceUsage'){
                if(at>=0)return;
                root.usages.push(u);
            }else{
                if(at<0)return;
                root.usages.splice(at,1);
            }
        }
        h.changed(d);
    }
    const pass={};
    function system(op,args,generic,param){
        const [a,b]=args;
        switch(op){
            case 'GetDeviceById':return h.devices().find(d=>d.deviceId===a)||null;
            case 'GetDevice':{
                if(generic)return h.devices().find(d=>fits(d,generic)&&(!args.length||
                    tree(d).usages.some(x=>lower(x)===lower(word(a)))))||null;
                if(param==='System.Type'||param?.[0]==='System.Type')
                    return h.devices().find(d=>fits(d,arg(a,'a type')))||null;
                if(!a)throw S.exception('Name or layout is empty.','System.ArgumentException');
                return h.devices().find(d=>lower(d.name)===lower(a)||lower(d.layout)===lower(a))||null;
            }
            case 'SetDeviceUsage':case 'AddDeviceUsage':case 'RemoveDeviceUsage':return usage(op,a,b);
            case 'FindControl':
                arg(a,'a path',true);
                for(const d of h.devices()){
                    const c=find(d,a,0,false,false,generic)[0];
                    if(c)return c;
                }
                return null;
            case 'FindControls':{
                const items=[];
                if(a)for(const d of h.devices())for(const c of find(d,a,0,false,true,generic))items.push(c);
                return b?append(b,items):list.create(items);
            }
            default:return pass;
        }
    }
    function control(op,c,a,generic){
        const node=description(c);
        if(!node)return pass;
        const row=node.row;
        switch(op){
            case 'get_allControls':return node.root.all.slice(1).map(instance);
            case 'get_added':return +h.devices().includes(c);
            case 'get_device':return node.device;
            case 'get_parent':return instance(node.parent);
            case 'get_children':return node.children.map(instance);
            case 'get_displayName':return row[3];
            case 'get_shortDisplayName':return row[4];
            case 'get_layout':return row[2];
            case 'get_name':return node.name;
            case 'get_path':return fullPath(node);
            case 'get_aliases':return row[5].map(token);
            case 'get_usages':return node.usages.map(token);
            case 'get_valueSizeInBytes':return row[8];
            case 'get_noisy':return row[9]&1;
            case 'get_synthetic':return (row[9]>>1)&1;
            case 'get_variants':return row[10];
            case 'get_valueType':return row[11];
            case 'ToString':return row[2]+':'+fullPath(node);
            case 'get_Item':case 'TryGetChildControl':case 'GetChildControl':{
                arg(a,'a relative control path',op!=='get_Item');
                const first=find(c,a,0,true,false)[0];
                if(first&&fits(first,generic))return first;
                if(op==='TryGetChildControl'&&!first)return null;
                if(op==='get_Item')throw S.exception('Unknown child control '+a+'.','System.Collections.Generic.KeyNotFoundException');
                throw S.exception('Missing or incompatible child control '+a+'.',
                    op==='TryGetChildControl'?'System.InvalidOperationException':'System.ArgumentException');
            }
            default:return pass;
        }
    }
    function call(type,name,x,args,generic,target,param){
        if(type==='InputSystem.InputControlPath')return query(name,args,generic);
        if(type===partType){
            if(name==='Matches')return +accepts(x,description(args[0]),false);
            return x[name.slice(4)];
        }
        if(type===tokenType)return intern(name,x,args,target);
        if(type==='InputSystem.InputSystem')return system(name,args,generic,param);
        if(type==='InputSystem.InputDevice'&&name==='get_all')return h.devices();
        if((type==='InputSystem.InputControl'||type==='InputSystem.InputDevice')&&x)
            return control(name,x,args[0],generic);
        return pass;
    }
    function variable(path){
        // Exact device names (from a non-generalized rebind) resolve to
        // the current device's internal slot, including after a hotplug.
        return typeof path==='string'&&(path.startsWith('/')||path.includes('*')||path.includes('#(')||
            path.includes('/<')||path.includes('/{')||/^<[^>]+>\{(?!LeftHand\}|RightHand\})/i.test(path));
    }
    // An authored device owns its bindings even while no instance is
    // present. Resolve from the live list on both sides of hotplug, including
    // when the game registers a class under another layout name.
    const deviceTypes=S.doc.types?.$deviceClasses||{};
    const managedLayouts=new Set(Object.values(deviceTypes).filter(x=>x.name).map(x=>lower(x.name)));
    function managedBinding(path){
        if(!managedLayouts.size||typeof path!=='string')return false;
        const key=lower(/^<([^>]+)>/.exec(path)?.[1]);
        if(!key)return false;
        return managedLayouts.has(key)||Object.hasOwn(deviceTypes,entries.get(key)?.[0]?.[7]);
    }
    function expand(path,allowed){
        // Ordinary hand, panel and unpaired keyboard paths retain their
        // existing projections. Wildcard expressions resolve when an
        // action is enabled and when its device or usage set changes.
        if(!variable(path)&&!h.multiple?.(path)&&!managedBinding(path))return null;
        const keys=[];
        // A layout can match several devices. Apply the collection's device
        // list before turning control paths into independent bindings.
        for(const d of h.devices()){
            if(allowed&&!allowed.includes(d))continue;
            for(const hit of find(d,path,0,false,true)){
                if(!hit.$device)keys.push(hit.path);
            }
        }
        if(!allowed&&!keys.length&&/^\*\/\{(Submit|Cancel)\}$/i.test(path))return null;
        return keys;
    }
    function depends(path,device,usageOnly){
        if(!path||usageOnly&&!path.includes('{'))return false;
        if(!variable(path)&&!/^<Gamepad>\//i.test(path)&&!device.$local)return false;
        const root=parse(path)[0];
        if(!root)return false;
        return !root.layout||layoutTest(root.layout,device.layout,glob);
    }
    // Cache per-control instances, never on a layout shared by two devices.
    function lanes(c,profile){
        const node=description(c);
        if(!node.parts)node.parts=profile.axis?[instance(node.parent)]:
            profile.lanes.map(k=>instance(node.children.find(n=>lower(n.row[1])===k)));
        return node.parts;
    }
    const block=c=>description(c)?.row[12];
    const owner=c=>description(c)?.device;
    const children=d=>tree(d).all.slice(1).map(instance);
    // Use the actual device tree, including overrides installed after
    // loading the scene. A control can share a byte with unrelated buttons.
    function retained(d){
        const ranges=[];
        for(const {row} of tree(d).all){
            // The root's noisy flag aggregates its children. The reset
            // mask is built from device.allControls, which excludes the
            // device itself and controls sharing someone else's state.
            if(row[0]<0||!row[12]||row[9]&4)continue;
            if(row[9]&17||row[13]?.keep)ranges.push(row[12]);
        }
        return ranges;
    }
    function leaves(d){
        const root=tree(d);
        if(!root.leaves){
            const start=n=>n.row[12][0]*8+n.row[12][1];
            root.leaves=root.all.filter(n=>n.parent&&!n.children.length&&n.row[12])
                .sort((a,b)=>start(a)-start(b));
        }
        return root.leaves;
    }
    function install(name,base,rows,items){
        const key=lower(name);
        if(!rows){parents.delete(key);entries.delete(key);definitions.delete(key);return}
        parents.set(key,base);entries.set(key,rows);definitions.set(key,items);
    }
    return {call,pass,install,rebindInfo,bindingFor,bindingPath,expand,depends,block,profile:c=>description(c)?.row[13],owner,children,leaves,retained,lanes,attach,isButton:c=>!!(description(c)?.row[9]&8),roots:d=>tree(d).children,instance,valueType:c=>description(c)?.row[11]};
}
