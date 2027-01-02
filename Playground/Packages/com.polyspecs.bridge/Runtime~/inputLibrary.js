// Input System metadata comes from the project's Input System package.
// Per-session registrations never mutate the exported tables. No native
// identifiers from devices paired to the author's computer are exported.
function polyInputLibrary(M,S,layouts,paths,values,events,pipeline){
    const data=S.doc.inputLibrary;
    const pass={},ns='InputSystem.Layouts.',utils='InputSystem.Utilities.';
    const descriptor=ns+'InputDeviceDescription',matcher=ns+'InputDeviceMatcher';
    const layout=ns+'InputControlLayout',item=layout+'+ControlItem',builder=layout+'+Builder',sub=builder+'+ControlBuilder';
    const named=utils+'NamedValue',expression=utils+'NameAndParameters';
    const fail=(msg,type='ArgumentException')=>{throw S.exception(msg,'System.'+type)};
    const lower=v=>String(v??'').toLowerCase(),token=text=>({$type:utils+'InternedString',$struct:true,text:text||null});
    const label=x=>typeof x==='string'?x:x?.text||'';
    const value=x=>x?.$box?x.value:x;
    const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const required=(x,k)=>x||fail('Missing '+k,'ArgumentNullException');
    const equal=(x,y)=>x==null?y==null:y!=null&&lower(x)===lower(y);
    const read=src=>{
        try{
            const v=JSON.parse(required(src,'JSON'));
            if(v&&typeof v==='object'&&!Array.isArray(v))return v;
        }catch(e){if(!src)required(null,'JSON')}
        fail('Expected a JSON object');
    };
    function hash(s){
        let h=0;
        for(const c of s)h=(Math.imul(h,31)+c.charCodeAt(0))|0;
        return h;
    }
    const fields={interfaceName:'interface',deviceClass:'type',product:'product',manufacturer:'manufacturer',
        serial:'serial',version:'version',capabilities:'capabilities'};
    const keys=Object.keys(fields),properties={interface:'interfaceName',deviceClass:'deviceClass',
        manufacturer:'manufacturer',manufacturerContains:'manufacturer',product:'product',version:'version'};
    const blank=()=>({$type:descriptor,$struct:true});
    const empty=()=>({$type:matcher,$struct:true,parts:[]});
    const matches=(l,r)=>keys.every(k=>equal(l?.[k],r?.[k]));
    function simple(name,x,args){
        const [a,b]=args,k=name.slice(4);
        if(has(fields,k)){
            if(name.startsWith('set_')){x[k]=a;return}
            return x?.[k]??null;
        }
        switch(name){
            case 'get_empty':return +!keys.some(k=>x?.[k]);
            case 'Equals':return +(a?.$type===descriptor&&matches(x,value(a)));
            case 'op_Equality':case 'op_Inequality':return +(matches(a,b)===(name==='op_Equality'));
            case 'GetHashCode':return hash(keys.map(k=>lower(x?.[k])).join('|'));
            case 'ToString':{
                const {product,manufacturer,interfaceName,deviceClass,capabilities:cap}=x||{};
                const title=product?(manufacturer?manufacturer+' ':'')+product:deviceClass||
                    (cap&&cap.slice(0,40)+(cap.length>40?'...':''));
                if(title)return title+(interfaceName?' ('+interfaceName+')':'');
                return interfaceName||'<Empty Device Description>';
            }
            case 'ToJson':{
                const data={};for(const k of keys)data[fields[k]]=x?.[k]??'';
                return JSON.stringify(data,null,4);
            }
            case 'FromJson':{
                const data=read(a),out=blank();
                for(const k of keys)if(typeof data[fields[k]]==='string')out[k]=data[fields[k]];
                return out;
            }
        }
        fail('Unknown description operation '+name);
    }
    function extra(m,key,v,pattern=true){
        const regex=pattern&&typeof v==='string'&&/[^A-Za-z0-9\s]/.test(v)&&!Number.isFinite(Number(v));
        if(regex)try{new RegExp(v,'i')}catch(e){fail('Malformed device pattern '+key)}
        return {...empty(),parts:[...m?.parts||[],{key,v,regex}]};
    }
    function capability(object,path,p){
        if(object==null)return false;
        const i=path.indexOf('/'),name=i<0?path:path.slice(0,i),rest=i<0?'':path.slice(i+1);
        const m=/^([^\[]+)(?:\[(\d*)\])?$/.exec(name);
        if(!m||!has(object,m[1]))return false;
        const field=object[m[1]];
        const check=q=>rest?capability(q,rest,p):accept(q,p);
        if(m[2]===undefined)return check(field);
        if(!Array.isArray(field))return false;
        return m[2]===''?field.some(check):check(field[Number(m[2])]);
    }
    function accept(s,p){
        if(s==null)return false;
        if(p.regex){try{return new RegExp(p.v,'i').test(String(s))}catch(e){return false}}
        if(p.key==='manufacturerContains')return lower(s).includes(lower(p.v));
        if(typeof s==='boolean'&&typeof p.v==='number')return +s===p.v;
        return equal(s,p.v);
    }
    function score(m,x){
        if(!m?.parts?.length||!x)return 0;
        let cap;
        for(const p of m.parts){
            if(has(properties,p.key)){
                const s=x[properties[p.key]];
                if(!s||!accept(s,p))return 0;
            }else{
                if(!x.capabilities)return 0;
                if(!cap)try{cap=JSON.parse(x.capabilities)}catch(e){return 0}
                if(!capability(cap,p.key,p))return 0;
            }
        }
        const count=keys.filter(k=>k!=='serial'&&x[k]).length;
        return count?Math.fround(m.parts.length*Math.fround(1/count)):0;
    }
    function same(a,b){
        const l=a?.parts||[],r=b?.parts||[];
        return l.length===r.length&&l.every(p=>r.some(q=>equal(p.key,q.key)&&p.v===q.v&&p.regex===q.regex));
    }
    function pattern(name,x,[a,b],generic){
        const rows=x?.parts||[];
        switch(name){
            case 'get_empty':return +!rows.length;
            case 'get_patterns':return rows.map(p=>({$type:'System.Collections.Generic.KeyValuePair'+String.fromCharCode(96)+'2',Key:p.key,Value:p.v}));
            case 'ToString':return rows.map(p=>p.key+'='+p.v).join(',')||'<empty>';
            case 'MatchPercentage':return score(x,a);
            case 'WithCapability':return extra(x,a,generic==='System.Boolean'?!!b:value(b));
            case 'FromDeviceDescription':{
                let m=empty();
                for(const k of ['interface','deviceClass','manufacturer','product','version'])
                    if(a?.[properties[k]])m=extra(m,k,a[properties[k]],false);
                return m;
            }
            case 'Equals':return +(a?.$type===matcher&&same(x,value(a)));
            case 'op_Equality':case 'op_Inequality':return +(same(a,b)===(name==='op_Equality'));
            case 'GetHashCode':return rows.reduce((v,p)=>v^hash(lower(p.key)+':'+p.v),0);
        }
        const key=name[4]?.toLowerCase()+name.slice(5);
        if(name.startsWith('With')&&has(properties,key))
            return extra(x,key,a,key!=='manufacturerContains'&&(b===undefined||!!b));
        fail('Unknown matcher operation '+name);
    }

    const invalid=4294967295;
    const four=n=>({$type:utils+'FourCC',$struct:true,code:n|0});
    const code=s=>{
        if(!s)return 0;
        if(s.code!==undefined)return s.code;
        if(typeof s!=='string'||s.length>4)fail('Invalid state format');
        const p=s.padEnd(4,' ');
        return p.charCodeAt(0)<<24|p.charCodeAt(1)<<16|p.charCodeAt(2)<<8|p.charCodeAt(3);
    };
    const format=v=>v?String.fromCharCode(v>>>24,v>>>16&255,v>>>8&255,v&255):'';
    const types=new Map(),builtins=new Map(),devices=new Map();
    const sources=new Map(),patches=new Map(),factories=new Map(),rules=[];
    let change,lookup;
    for(const [name,patterns] of data.matchers||[]){
        const parts=patterns.map(([key,v,regex])=>({key,v,regex}));
        rules.push({name,m:{...empty(),parts}});
    }
    for(const [name,row] of Object.entries(data.layouts)){
        builtins.set(lower(name),row);
        if(row[3]&&(!types.has(row[3])||lower(row[3].split('.').pop())===lower(name)))types.set(row[3],name);
    }
    const defaultLayout=type=>types.get(type)||String(type||'').split('.').pop().replace(/Control$/,'');
    const parseValue=x=>values.call('FromString',null,[String(x??'')]);
    const valueText=x=>x?.type?values.call('ToString',x,[]):'';
    function primitive(raw){
        if(!raw)return parseValue('');
        const [kind,src]=raw;
        if(kind===4)return values.make(kind,src.charCodeAt(0));
        if(kind===3)return values.make(3,lower(src)==='true');
        if(kind===11||kind===12)return values.call('ConvertTo',parseValue(src),[kind]);
        return values.make(kind,Number(src));
    }
    const pair=(name,val)=>({$type:named,$struct:true,name,value:val});
    const functionSpec=(name,parameters)=>({$type:expression,$struct:true,name,parameters});
    const pairs=list=>list.map(([n,q])=>pair(n,primitive(q)));
    function parameters(src){
        if(!src?.trim())return [];
        return src.split(',').filter(s=>s.trim()).map(s=>{
            const i=s.indexOf('=');
            const n=required((i<0?s:s.slice(0,i)).trim(),'parameter name');
            return pair(n,i<0?values.make(3,true):parseValue(s.slice(i+1).trim()));
        });
    }
    function processors(src){
        const result=[];
        let part=src?.trim();
        while(part){
            const m=/^([^(),;:\s]+)\s*(?:\(([^()]*)\))?\s*(?:[,;:]|$)/.exec(part);
            if(!m)fail('Invalid processor list '+src);
            result.push(functionSpec(m[1],parameters(m[2])));
            part=part.slice(m[0].length).trim();
        }
        return result;
    }
    const textPair=p=>p.name+'='+valueText(p.value);
    const textProcessor=p=>p.name+(p.parameters?.length?'('+p.parameters.map(textPair).join(',')+')':'');
    function unpackItem(row){
        return {$type:item,$struct:true,name:row[0],layout:row[1],variants:row[2],displayName:row[3],
            shortDisplayName:row[4],arraySize:row[5],offset:row[6],bit:row[7],sizeInBits:row[8],
            format:row[9],flags:row[10],useStateFrom:row[11],usages:row[12],aliases:row[13],
            defaultState:primitive(row[14]),minValue:primitive(row[15]),maxValue:primitive(row[16]),
            parameters:pairs(row[17]),processors:row[18].map(([name,args])=>functionSpec(name,pairs(args)))};
    }
    function unpack(row){
        return {$type:layout,name:row[0],displayName:row[1],variants:row[2],type:row[3],valueType:row[4],
            stateSizeInBytes:row[5],stateFormat:row[6],flags:row[7],
            canRunInBackground:row[8]==null?null:+row[8],baseLayouts:row[9],appliedOverrides:row[10],
            commonUsages:row[11],controls:row[12].map(i=>unpackItem(data.items[i]))};
    }
    const strings=(one,all)=>one?[one]:Array.isArray(all)?all.map(label):[];
    function jsonItem(q){
        const name=required(q.name,'control name');
        return {$type:item,$struct:true,name,layout:q.layout||'',variants:q.variants||q.variant||'',
            displayName:q.displayName||null,shortDisplayName:q.shortDisplayName||null,arraySize:q.arraySize||0,
            offset:q.offset??invalid,bit:q.bit??invalid,sizeInBits:q.sizeInBits||0,format:code(q.format),
            flags:(name.includes('/')?1:16)|(q.noisy?2:0)|(q.synthetic?4:0)|(q.dontReset?8:0),
            useStateFrom:q.useStateFrom||null,usages:strings(q.usage,q.usages),aliases:strings(q.alias,q.aliases),
            defaultState:parseValue(q.defaultState),minValue:parseValue(q.minValue),maxValue:parseValue(q.maxValue),
            parameters:parameters(q.parameters),processors:processors(q.processors)};
    }
    function fromJson(q){
        const baseLayouts=strings(q.extend,q.extendMultiple);
        const type=q.type?.split(',')[0].replace(/^UnityEngine\./,'')||(!baseLayouts.length?'InputSystem.InputDevice':null);
        const deviceType=type==='InputSystem.InputDevice'||type&&has(classData,type);
        return {$type:layout,name:q.name||'',displayName:q.displayName||null,variants:q.variant||'',type,
            valueType:deviceType?'System.Byte[]':null,
            stateSizeInBytes:0,stateFormat:code(q.format),
            flags:(deviceType?1:0)|(q.isGenericTypeOfDevice?2:0)|(q.hideInUI?4:0)|
                (lower(q.beforeRender)==='update'?16:0),before:q.beforeRender,
            canRunInBackground:q.runInBackground?+(lower(q.runInBackground)==='enabled'):null,
            commonUsages:strings(null,q.commonUsages),baseLayouts,appliedOverrides:[],
            controls:(q.controls||[]).map(jsonItem)};
    }
    function toJson(x){
        const controls=x.controls.map(c=>({
            name:c.name,layout:c.layout,variants:c.variants,displayName:c.displayName,shortDisplayName:c.shortDisplayName,
            arraySize:c.arraySize,offset:c.offset,bit:c.bit,sizeInBits:c.sizeInBits,format:format(c.format),
            usage:'',usages:c.usages,aliases:c.aliases,useStateFrom:c.useStateFrom,
            noisy:!!(c.flags&2),synthetic:!!(c.flags&4),dontReset:!!(c.flags&8),
            defaultState:valueText(c.defaultState),minValue:valueText(c.minValue),maxValue:valueText(c.maxValue),
            parameters:c.parameters.map(textPair).join(','),processors:c.processors.map(textProcessor).join(',')
        }));
        return JSON.stringify({name:x.name,displayName:x.displayName,type:x.type&&'UnityEngine.'+x.type,
            variant:x.variants,extend:x.baseLayouts[0],extendMultiple:x.baseLayouts.length>1?x.baseLayouts:undefined,
            beforeRender:x.flags&16?'Update':'Ignore',format:format(x.stateFormat),
            runInBackground:x.canRunInBackground==null?'':x.canRunInBackground?'Enabled':'Disabled',
            isGenericTypeOfDevice:!!(x.flags&2),hideInUI:!!(x.flags&4),commonUsages:x.commonUsages,controls},null,4);
    }
    function mergeItem(current,parent){
        const c={...current};
        for(const key of ['layout','variants','displayName','shortDisplayName','arraySize','format','sizeInBits','useStateFrom'])
            if(!c[key])c[key]=parent[key];
        if(c.offset===invalid)c.offset=parent.offset;
        if(c.bit===invalid)c.bit=parent.bit;
        for(const key of ['defaultState','minValue','maxValue'])if(!c[key].type)c[key]=parent[key];
        for(const key of ['aliases','usages','parameters'])if(!c[key].length)c[key]=parent[key];
        if(parent.processors.length)c.processors=parent.processors.concat(c.processors);
        c.flags|=parent.flags&15;
        c.flags&=~16;
        return c;
    }
    function merge(child,parent){
        const controls=new Map(child.controls.map(c=>[lower(c.name),c]));
        for(const item of parent.controls){
            const k=lower(item.name),c=controls.get(k);
            controls.set(k,c?mergeItem(c,item):{...item,flags:item.flags&~16});
        }
        child.controls=Array.from(controls.values());
        for(const k of ['type','displayName','valueType','stateFormat','stateSizeInBytes','variants'])if(!child[k])child[k]=parent[k];
        if(child.canRunInBackground==null)child.canRunInBackground=parent.canRunInBackground;
        child.flags|=parent.flags&(1|8|(child.before?0:16));
        child.commonUsages=Array.from(new Set([...child.commonUsages,...parent.commonUsages]));
        return child;
    }
    function load(name,seen=new Set()){
        const key=lower(required(name,'layout'));
        if(seen.has(key))fail('Circular layout '+name,'InvalidOperationException');
        seen.add(key);
        const row=builtins.get(key);
        const own=sources.get(key);
        const make=factories.get(key);
        let model;
        if(make){
            model=S.broadcast(make.build,[]);
            if(model?.$type!==layout)fail('Layout builder returned no layout','InvalidOperationException');
            model.name=make.name;
            if(!model.baseLayouts.length&&make.parent)model.baseLayouts=[make.parent];
        }else if(own)model={...own,controls:own.controls.slice()};
        else if(row)model=unpack(row);
        else return null;
        if((own||make)&&model.baseLayouts.length){
            const base=load(model.baseLayouts[0],seen);
            if(!base)fail('Missing base layout '+model.baseLayouts[0],'InputSystem.LayoutNotFoundException');
            merge(model,base);
        }
        for(const rec of patches.values()){
            if(!rec.baseLayouts.some(k=>equal(k,name)||layouts.basedOn(name,k)))continue;
            const copy=merge({...rec,controls:rec.controls.slice()},model);
            model={...copy,name:model.name,baseLayouts:model.baseLayouts,
                appliedOverrides:[...model.appliedOverrides,rec.name],flags:copy.flags&~32};
        }
        return model;
    }

    const flags={isDeviceLayout:1,isGenericTypeOfDevice:2,hideInUI:4,isNoisy:8,updateBeforeRender:16,isOverride:32};
    const itemFlags={isModifyingExistingControl:1,isNoisy:2,isSynthetic:4,dontReset:8,isFirstDefinedInThisLayout:16};
    function find(x,path,out){
        const key=lower(required(label(path),'control name'));
        if(out)S.write(out,-1);
        for(const c of x.controls){
            if(lower(c.name)===key)return {...c};
            if(out&&c.arraySize>0&&key.startsWith(lower(c.name))){
                const suffix=key.slice(c.name.length);
                if(/^\d+$/.test(suffix)){S.write(out,Number(suffix));return {...c}}
            }
        }
        return null;
    }
    function property(type,op,x,[a,b]){
        const k=op.slice(4);
        if(type===item){
            if(op==='Merge')return mergeItem(x,a);
            if(has(itemFlags,k))return +!!(x.flags&itemFlags[k]);
            if(k==='layout'||k==='variants'||k==='name')return token(x[k]);
            if(k==='usages'||k==='aliases')return x[k].map(token);
            if(k==='format')return four(x.format);
            if(k==='isArray')return +(x.arraySize>0);
            if(has(x,k))return M.copy(x[k]);
        }
        switch(op){
            case 'get_DefaultVariant':return token('Default');
            case 'get_name':case 'get_variants':return token(x[k]);
            case 'get_stateFormat':return four(x.stateFormat);
            case 'get_commonUsages':case 'get_appliedOverrides':case 'get_baseLayouts':return x[k].map(token);
            case 'get_isControlLayout':return +!(x.flags&1);
            case 'get_Item':return find(x,a)||fail('No such control '+a,'Collections.Generic.KeyNotFoundException');
            case 'FindControl':return find(x,a);
            case 'FindControlIncludingArrayElements':return find(x,a,b);
            case 'GetValueType':return x.valueType||null;
            case 'FromJson':return fromJson(read(a));
            case 'ToJson':return toJson(x);
            case 'MergeLayout':merge(x,b||a);return;
            case 'FromType':{
                const q=managed(b,a)||load(defaultLayout(b));
                if(!q)fail('Unregistered layout class '+b,'NotSupportedException');
                q.name=a;
                return q;
            }
        }
        if(has(flags,k))return +!!(x.flags&flags[k]);
        if(op.startsWith('get_')&&has(x,k))return M.copy(x[k]);
        fail('Unknown input layout member '+op);
    }
    function build(type,name,x,[a,b],generic){
        if(type===builder){
            const k=name.slice(4);
            if(name==='.ctor')return {$type:builder,name:null,displayName:null,extendsLayout:null,type:null,stateFormat:0,
                updateBeforeRender:null,controls:[],stateSizeInBytes:0};
            if(name.startsWith('set_')){x[k]=k==='stateFormat'?code(a):a;return}
            if(name.startsWith('get_'))return k==='stateFormat'?four(x[k]):x[k];
            switch(name){
                case 'WithName':x.name=a;break;
                case 'WithDisplayName':x.displayName=a;break;
                case 'WithType':x.type=generic;break;
                case 'WithFormat':x.stateFormat=code(a);break;
                case 'WithSizeInBytes':x.stateSizeInBytes=a;break;
                case 'Extend':x.extendsLayout=a;break;
                case 'AddControl':{
                    const control=jsonItem({name:a});
                    control.flags&=~16;
                    x.controls.push(control);
                    return {$type:sub,$struct:true,owner:x,index:x.controls.length-1};
                }
                case 'Build':{
                    const result=fromJson({name:x.name,displayName:x.displayName,extend:x.extendsLayout,
                        beforeRender:x.updateBeforeRender==null?'':x.updateBeforeRender?'Update':'Ignore'});
                    const source=x.type&&load(defaultLayout(x.type));
                    if(x.type)result.type=x.type;
                    if(source){result.flags=(result.flags&~1)|(source.flags&1);result.valueType=source.valueType}
                    result.stateSizeInBytes=x.stateSizeInBytes;
                    result.stateFormat=x.stateFormat;
                    result.controls=x.controls.map(v=>({...v}));
                    return result;
                }
                default:fail('Unknown layout builder '+name);
            }
            return x;
        }
        const c=x.owner.controls[x.index];
        switch(name){
            case 'AsArrayOfControlsWithSize':c.arraySize=a;break;
            case 'UsingStateFrom':c.useStateFrom=a;break;
            case 'WithLayout':c.layout=a;break;
            case 'WithByteOffset':c.offset=a>>>0;break;
            case 'WithBitOffset':c.bit=a>>>0;break;
            case 'WithFormat':c.format=code(a);break;
            case 'WithSizeInBits':c.sizeInBits=a>>>0;break;
            case 'WithDisplayName':c.displayName=a;break;
            case 'WithParameters':c.parameters=parameters(a);break;
            case 'WithProcessors':c.processors=processors(a);break;
            case 'WithRange':c.minValue=values.make(13,a);c.maxValue=values.make(13,b);break;
            case 'WithUsages':c.usages=Array.from(a,label);break;
            case 'WithDefaultState':c.defaultState=M.copy(a);break;
            case 'DontReset':case 'IsNoisy':case 'IsSynthetic':{
                const bit=name==='DontReset'?8:name==='IsNoisy'?2:4;
                c.flags=a?c.flags|bit:c.flags&~bit;break;
            }
            default:fail('Unknown control builder '+name);
        }
        return x;
    }
    function utilsCall(type,name,x,args,generic){
        const [a,b]=args,k=name.slice(4);
        if(name.startsWith('set_')){x[k]=M.copy(a);return}
        if(name.startsWith('get_'))return k==='type'?x.value.type:M.copy(x[k]);
        if(type===expression){
            if(name==='ToString')return textProcessor(x);
            const result=processors(a);
            if(name==='ParseMultiple')return result;
            if(result.length!==1)fail('Expected one processor');
            return result[0];
        }
        switch(name){
            case 'Parse':return parameters(a)[0]||fail('A parameter is required');
            case 'ParseMultiple':return parameters(a);
            case 'From':return pair(a,values.make(generic,b));
            case 'ConvertTo':return pair(x.name,values.call('ConvertTo',x.value,[a]));
            case 'ToString':return textPair(x);
            case 'GetHashCode':return hash(textPair(x));
            case 'Equals':return +(value(a)?.$type===named&&textPair(x)===textPair(value(a)));
            case 'op_Equality':case 'op_Inequality':return +((textPair(a)===textPair(b))===(name==='op_Equality'));
        }
        fail('Unknown input parameter member '+name);
    }

    // The byte buffer is the common source of control, action and event
    // reads. Parameters run before the raw control result. Its processor
    // chain runs once before any binding or action processors.
    function options(c){
        const p=Object.create(null);
        for(const x of c.parameters)p[lower(x.name)]=Number(x.value.value);
        if(!c.parameters.length&&!c.processors.length&&!c.defaultState?.type&&!(c.flags&8)&&!['axis','button','integer'].includes(lower(c.layout)))return null;
        return {p,chain:c.processors.map(textProcessor).join(','),keep:!!(c.flags&8),
            initial:c.defaultState?.type?Number(c.defaultState.value):null};
    }
    const stateLayouts=new WeakMap();
    function init(d,buffer,store){
        const rows=stateLayouts.get(d)||devices.get(lower(d.layout));
        if(!rows)return;
        stateLayouts.set(d,rows);
        for(const row of rows){
            const a=row[13],block=row[12];
            if(a?.initial!=null)store(block,a.initial,buffer,0);
        }
    }
    function sample(c,raw,a){
        const p=a.p,clamp=x=>Math.max(p.clampmin||0,Math.min(x,p.clampmax||0));
        if(typeof raw==='number'){
            if(p.presspoint!=null)c.pressPoint=p.presspoint;
            if(p.scale)raw*=p.scalefactor||0;
            if(p.clamp===3){
                if(raw<(p.clampmin||0)||raw>(p.clampmax||0))raw=p.clampconstant||0;
            }else if(p.clamp===1)raw=clamp(raw);
            if(p.normalize)raw=pipeline.normalize(raw,p.normalizemin||0,p.normalizemax||0,p.normalizezero||0);
            if(p.clamp===2)raw=clamp(raw);
            if(p.invert)raw=-raw;
        }
        if(!a.chain)return {raw,value:raw};
        if(!c.profilePipe)c.profilePipe=pipeline.prepare(a.chain);
        return {raw,value:pipeline.process(c.profilePipe,raw,c)};
    }
    function encode(value,p){
        if(typeof value!=='number'||!p)return value;
        if(p.invert)value=-value;
        if(p.normalize){
            const lo=p.normalizemin||0,hi=p.normalizemax||0,z=Math.max(lo,p.normalizezero||0);
            value=lo<z&&value<0?lo-(z-lo)*value:z+(hi-z)*value;
        }
        if(p.scale)value/=p.scalefactor||0;
        return value;
    }
    const formats={axis:['FLT ',32,'Axis','System.Single'],button:['BIT ',1,'Button','System.Single'],
        integer:['INT ',32,'Integer','System.Int32'],vector2:['VEC2',64,'Vector2','Vector2'],
        vector3:['VEC3',96,'Vector3','Vector3'],quaternion:['QUAT',128,'Quaternion','Quaternion'],
        stick:['VEC2',64,'Stick','Vector2'],dpad:['BIT ',4,'Dpad','Vector2'],
        dpadaxis:['FLT ',32,'DpadControl+DpadAxis','System.Single'],double:['DBL ',64,'Double','System.Double']};
    const sizes={'BIT ':1,SBIT:1,'FLT ':32,'INT ':32,UINT:32,'DBL ':64,SHRT:16,USHT:16,SBYT:8,BYTE:8,VEC2:64,VEC3:96,QUAT:128,
        VC2B:16,VC3B:24,VC2S:32,VC3S:48};
    // A ControlItem containing "/" overrides a child of another layout.
    // Compose those definitions before allocating any state. Report sizes
    // flow up from children, while byte offsets flow down from parents.
    function compose(model,names,rows,remember,rootSize){
        const byParent=new Map(),links=new Map(),profiles=[];
        const seen=new Set(),definitions=new Map();
        let count=0;
        function group(prefix){
            let found=byParent.get(prefix);
            if(!found)byParent.set(prefix,found=new Map());
            return found;
        }
        function add(items,prefix){
            for(const item of items){
                const length=item.arraySize;
                if(!Number.isInteger(length)||length<0||length>4096)
                    fail('Layout array exceeds the control budget','NotSupportedException');
                for(let n=0;n<Math.max(1,length);n++){
                    const path=prefix+item.name+(length?n:''),key=lower(path);
                    const at=key.lastIndexOf('/')+1,source=item.useStateFrom;
                    const members=group(key.slice(0,at)),prev=members.get(key);
                    const qualified={...item,name:path,useStateFrom:source?prefix+source:null};
                    const c=prev?mergeItem(prev.c,qualified):qualified;
                    if(!prev&&++count>=8192)fail('Layout exceeds the control budget','NotSupportedException');
                    members.set(key,{path,key,c,n,field:path.slice(at)});
                }
            }
        }
        function resolve(label){
            const name=lower(label);
            if(definitions.has(name))return definitions.get(name);
            const layout=label?load(label):null;
            const kind=[name,...(layout?.baseLayouts||[]).map(lower),
                lower(layout?.type?.split('.').pop()?.replace(/Control$/,'')||'')].find(k=>has(formats,k));
            const type=kind&&{layout,meta:formats[kind],kind};
            definitions.set(name,type);
            return type;
        }
        const automatic=n=>n===invalid||n===invalid-1;
        function plan(prefix,base=0){
            const members=byParent.get(prefix);
            if(!members)return {list:[],bytes:base};
            if(seen.size>64)fail('Layout nesting limit','NotSupportedException');
            const list=[...members.values()];
            byParent.delete(prefix);
            let bytes=base;
            for(const item of list){
                const {key,c,path,n}=item;
                const current=names.get(key);
                if(current!=null){
                    item.existing=current;
                    const row=rows[current];
                    if(c.displayName)row[3]=c.displayName;
                    if(c.shortDisplayName)row[4]=c.shortDisplayName;
                    if(c.aliases.length)row[5]=c.aliases;
                    if(c.usages.length)row[6]=c.usages;
                    const a=options(c);
                    if(a)row[13]=a;
                    item.sub=plan(key+'/',Math.ceil(row[12][2]/8));
                    continue;
                }
                const spec=resolve(c.layout);
                if(!spec)fail('Cannot allocate '+c.layout+' control '+path,'NotSupportedException');
                const {layout,meta,kind}=spec,[fallback,bits]=meta;
                const fmt=format(c.format)||format(layout?.stateFormat)||fallback;
                const tag=lower(c.layout);
                if(seen.has(tag))fail('Recursive control layout '+c.layout,'InvalidOperationException');
                seen.add(tag);
                let children=layout?.controls;
                // Minimal event-only exports may omit the built-in layout
                // catalog. Preserve the float vector shape in that case.
                if(!children?.length&&['VEC2','VEC3','QUAT'].includes(fmt))
                    children=Array.from('xyzw'.slice(0,sizes[fmt]/32),(name,i)=>
                        jsonItem({name,layout:'Axis',offset:i*4,displayName:name.toUpperCase()}));
                if(children?.length)add(children,key+'/');
                const sub=plan(key+'/');
                seen.delete(tag);
                const size=sub.bytes?sub.bytes*8:c.sizeInBits||sizes[fmt]||bits;
                let bit=automatic(c.bit)?0:c.bit,byte=c.offset;
                if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(bit)||bit<0||
                    !Number.isSafeInteger(byte)||byte<0)fail('Invalid state block for '+path,'NotSupportedException');
                if(!c.useStateFrom&&!automatic(byte)){
                    byte+=n*Math.ceil(size/8);
                    bytes=Math.max(bytes,byte+Math.ceil((bit+size)/8));
                }
                Object.assign(item,{size,bit,byte,fmt,sub,kind,meta,layout});
            }
            // Fixed fields reserve their full range. Remaining contiguous
            // bitfields share a byte origin. Scalars align naturally, up to 8.
            let used=0;
            for(const item of list){
                const {size,c}=item;
                if(item.existing!=null||c.useStateFrom||!automatic(item.byte))continue;
                if(size%8){
                    item.byte=bytes;
                    if(automatic(c.bit))item.bit=used;
                    used=Math.max(used,item.bit+size);
                }else{
                    bytes+=Math.ceil(used/8);used=0;
                    const align=Math.min(8,size/8);
                    item.byte=bytes=Math.ceil(bytes/align)*align;
                    bytes+=size/8;
                }
            }
            bytes+=Math.ceil(used/8);
            if(!Number.isSafeInteger(bytes)||bytes>65488)fail('Layout exceeds one input packet','NotSupportedException');
            return {list,bytes};
        }
        function append(parent,plan,origin){
            for(const entry of plan.list){
                const {existing,c,byte,bit,size,fmt,sub,meta,field,kind}=entry;
                if(existing!=null){
                    append(existing,sub,rows[existing][12][0]);
                    continue;
                }
                const [,bits,cls,vt]=meta,shared=c.useStateFrom;
                const flags=((c.flags>>1)&3)|(shared?4:0)|(cls==='Button'?8:0);
                if(rows.length>=8192)fail('Layout exceeds the control budget','NotSupportedException');
                const index=rows.length;
                const profile=options(c),row=[parent,field,c.layout,c.displayName||field,c.shortDisplayName,c.aliases,c.usages,
                    entry.layout?.type||'InputSystem.Controls.'+cls+'Control',bits===1?4:bits/8,flags,c.variants,vt,
                    shared?null:[origin+byte,bit,size,fmt],profile];
                rows.push(row);
                remember(index);
                if(shared)links.set(index,lower(shared));
                if(sub.list.length)profiles.push({row,kind,sub});
                append(index,sub,shared?origin:origin+byte);
            }
        }
        add(model.controls,'');
        const result=plan('',Math.ceil(rootSize/8));
        if(byParent.size)fail('Unknown parent in control path '+byParent.keys().next().value);
        append(0,result,0);
        // Resolve aliases after all siblings exist, independent of declaration
        // order. Reject cycles and keep the raw block shared by every alias.
        for(const start of links.keys()){
            const chain=new Set();
            let index=start;
            while(rows[index][12]==null){
                const from=links.get(index);
                if(chain.has(index))fail('Circular state reference '+from,'InvalidOperationException');
                chain.add(index);
                index=names.get(from);
                if(index==null)fail('Unknown source '+from);
            }
            for(const i of chain)rows[i][12]=rows[index][12];
        }
        for(const {row,kind,sub} of profiles){
            const labels=kind==='dpad'?['up','down','left','right']:
                kind==='vector2'||kind==='stick'?['x','y']:kind==='vector3'?['x','y','z']:
                kind==='quaternion'?['x','y','z','w']:null;
            if(!labels)continue;
            const children=new Map(sub.list.map(child=>[lower(child.field),names.get(child.key)]));
            if(!labels.every(key=>children.has(key)))fail('Missing child in '+row[1],'NotSupportedException');
            const profile=row[13]||{p:{},chain:''};
            row[13]={...profile,lanes:labels,dpad:kind==='dpad'};
            if(kind==='dpad')for(const axis of ['x','y']){
                const child=rows[children.get(axis)];
                if(child&&lower(child[2])==='dpadaxis'){
                    child[12]=row[12];
                    child[13]={...child[13],p:{},axis};
                }
            }
        }
        return result.bytes*8;
    }
    function install(model){
        // Preserve all Unity-reported offsets for inherited controls. The
        // appended block has its own end cursor for implicitly placed state.
        const name=model.name,key=lower(name),base=model.baseLayouts[0];
        const registered=layouts.resolve(name);
        const spec=base?source(base):registered&&has(S.doc.inputPaths,registered)?S.doc.inputPaths[registered]:null;
        const rows=spec?spec.map(r=>r.slice()):[[-1,name,name,model.displayName||name,null,[],[],
            model.type||'InputSystem.InputDevice',0,0,'','System.Byte[]',[0,0,0,'']]];
        const root=rows[0],rootSize=root[12]?.[2]||0;
        root[1]=root[2]=name;root[3]=model.displayName||root[3];
        // A derived InputDevice reuses the base control tree, but owns
        // its constructor, setup, CLR type and lifecycle callbacks.
        if(model.type&&has(classData,model.type))root[7]=model.type;
        const names=new Map(),locations=[''];
        function remember(i){
            const row=rows[i],parent=locations[row[0]];
            locations[i]=(parent?parent+'/':'')+lower(row[1]);
            names.set(locations[i],i);
        }
        for(let i=1;i<rows.length;i++)remember(i);
        let end=rootSize;
        // The layout of a *derived* state struct can place controls at
        // different byte offsets, including inside unaligned packets. Move
        // inherited blocks first. Child axes retain their relative offsets
        // unless their own layout supplies an explicit replacement.
        if(rows.length>1){
            const places=new Map();
            for(const c of model.controls){
                if(c.offset===invalid&&c.bit===invalid&&!c.sizeInBits&&!c.format)continue;
                if(!Number.isInteger(c.arraySize)||c.arraySize<0||c.arraySize>4096)
                    fail('Layout array exceeds the control budget','NotSupportedException');
                for(let n=0;n<Math.max(1,c.arraySize);n++){
                    const index=names.get(lower(c.name+(c.arraySize?n:'')));
                    if(index!=null)places.set(index,[c,n]);
                }
            }
            if(places.size){
                end=0;
                const origin=b=>b[0]*8+b[1],delta=[0];
                for(let i=1;i<rows.length;i++){
                    const row=rows[i],parent=row[0],source=row[12];
                    if(!source)continue;
                    const entry=places.get(i),old=origin(source);
                    let start=old+(delta[parent]||0),size=source[2],fmt=source[3];
                    if(entry){
                        const [c,n]=entry;
                        fmt=format(c.format)||fmt;
                        size=c.sizeInBits||(c.format&&sizes[fmt])||size;
                        if(c.offset!==invalid){
                            start=(parent?origin(rows[parent][12]):0)+c.offset*8+
                                (c.bit===invalid?0:c.bit)+n*size;
                        }else if(c.bit!==invalid)start=start-source[1]+c.bit;
                    }
                    if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(size)||size<=0)
                        fail('Invalid state block for '+row[1],'NotSupportedException');
                    delta[i]=start-old;
                    if(delta[i]||size!==source[2]||fmt!==source[3])
                        row[12]=[Math.floor(start/8),start%8,size,fmt];
                    end=Math.max(end,start+size);
                }
            }
        }
        end=compose(model,names,rows,remember,end);
        const bytes=Math.max(model.stateSizeInBytes,Math.ceil(end/8));
        if(bytes>65488||!Number.isSafeInteger(bytes))fail('Layout exceeds one input packet','NotSupportedException');
        root[8]=bytes;root[12]=[0,0,bytes*8,format(model.stateFormat)||root[12]?.[3]||'    '];
        const items=[model.displayName,model.controls.map(c=>[c.name,c.layout,c.displayName,c.shortDisplayName,c.arraySize,c.usages])];
        devices.set(key,rows);
        paths.install(name,base||'',rows,items);
        return rows;
    }
    function source(name){
        if(!name)return null;
        const key=lower(name);
        const rows=devices.get(key);
        if(rows)return rows;
        if(sources.has(key)||factories.has(key)){
            const x=load(name);
            if(x?.flags&1)return install(x);
        }
        const keyName=layouts.resolve(name)||name;
        return has(S.doc.inputPaths,keyName)?S.doc.inputPaths[keyName]:null;
    }
    const classData=S.doc.types?.$deviceClasses||{};
    // A CLR type and its chosen layout name are distinct. A class can be
    // registered under a project-specific name, then used by AddDevice<T>.
    function managed(type,label){
        if(!has(data.custom||{},type))return null;
        const model=unpack(data.custom[type]),spec=classData[type];
        if(spec.format!=null){
            const state={value:S.zero(spec.state)};
            model.stateFormat=S.run(spec.format,[S.ref(state,'value')]).code;
        }
        if(label)model.name=label;
        return model;
    }
    function handles(d,method){
        return !!d&&has(classData,d.$type)&&classData[d.$type][method]!=null;
    }
    function hook(d,method,...args){
        if(handles(d,method))return S.run(classData[d.$type][method],[d,...args]);
    }
    function classLayout(type){
        if(!has(classData,type))return null;
        if(types.has(type)&&layouts.resolve(types.get(type)))return types.get(type);
        const model=managed(type);
        if(!model)return null;
        register(model.name,model);
        types.set(type,model.name);
        return model.name;
    }
    function device(name){
        const registered=layouts.resolve(classLayout(name)||name);
        return registered&&source(registered)?.[0]?.[12]?registered:null;
    }
    function rule(name,m){
        if(!m?.parts?.length)fail('Empty device matcher');
        if(rules.some(r=>equal(r.name,name)&&same(r.m,m)))return;
        rules.push({name,m});
        const api=events();
        if(!api)return;
        // A matcher added after discovery can outrank the original layout.
        // Limit re-evaluation to devices matching the new predicate.
        for(const d of api.devices().slice()){
            if(!d.$local||!d.added||!d.description||score(m,d.description)<=0)continue;
            const better=match(d.description,false);
            if(better&&!equal(better,d.layout))api.recreate(d,better);
        }
    }
    function descriptionRule(q){
        let m=empty();
        for(const field of Object.keys(properties))if(q[field])m=extra(m,field,q[field]);
        for(const cap of q.capabilities||[])m=extra(m,cap.path,cap.value);
        return m;
    }
    function match(d,add){
        let best=0,layoutName=null;
        for(const {name,m} of rules){
            if(!layouts.resolve(name))continue;
            let n=score(m,d);
            if(n>0&&!factories.has(lower(name)))n+=1;
            if(n>best){best=n;layoutName=name}
        }
        const cls=d?.deviceClass&&layouts.resolve(d.deviceClass);
        if(!layoutName&&cls&&load(cls)?.flags&1)layoutName=cls;
        if(lookup){
            const ref={$ref:true,owner:{desc:d},key:'desc'};
            const handler=S.broadcast(lookup,[ref,layoutName,null]);
            if(handler)layoutName=handler;
        }
        if(add&&!layoutName)fail('No matching input layout','InvalidOperationException');
        return layoutName;
    }
    function invalidate(key,removed){
        const affected=[];
        const api=events();
        if(!removed&&api)for(const d of api.devices()){
            if(d.$local&&layouts.basedOn(d.layout,key))affected.push(d);
        }
        // Drop every dependent cache first. Otherwise rebuilding a child
        // can read obsolete offsets from its parent.
        for(const [id,rows] of Array.from(devices)){
            const name=rows[0][2];
            if(id!==key&&!layouts.basedOn(name,key))continue;
            devices.delete(id);
            paths.install(name,null,null);
        }
        for(const d of affected)if(d.added)api.recreate(d,d.layout);
    }
    function register(name,x,m,override=false,make=null){
        const key=lower(required(name,'layout name'));
        const existed=!!layouts.resolve(name);
        x.name=name;
        const base=x.baseLayouts[0];
        if(override&&!base)fail('An override must extend a layout','InvalidOperationException');
        if(!override&&x.baseLayouts.length>1)fail('Only overrides support multiple base layouts','NotSupportedException');
        layouts.register(name,override?null:base);
        if(override){
            x.flags|=32;patches.set(key,x);
            for(const target of x.baseLayouts)invalidate(lower(target),false);
        }else{
            if(make){factories.set(key,make);sources.delete(key)}
            else{sources.set(key,x);factories.delete(key)}
            invalidate(key,false);
            if(m?.parts?.length)rule(name,m);
        }
        if(change)S.broadcast(change,[name,existed?2:0]);
    }
    function system(op,[a,b,c,d],generic,param){
        switch(op){
            case 'LoadLayout':return load(generic?defaultLayout(generic):a);
            case 'TryFindMatchingLayout':return match(a,false);
            case 'add_onLayoutChange':case 'remove_onLayoutChange':
                change=S.combine(change,a,op.startsWith('remove_'));return;
            case 'add_onFindLayoutForDevice':case 'remove_onFindLayoutForDevice':
                lookup=S.combine(lookup,a,op.startsWith('remove_'));return;
            case 'RegisterLayoutMatcher':return generic?rule(defaultLayout(generic),a):rule(a,b);
            case 'RegisterLayoutBuilder':{
                const model=fromJson({name:b,extend:c});
                register(b,model,d,false,{build:required(a,'layout builder'),name:b,parent:c});return;
            }
            case 'RegisterLayoutOverride':case 'RegisterLayout':{
                if(generic||param==='System.Type'||param?.[0]==='System.Type'||types.has(a)||has(classData,a)){
                    const type=generic||a;
                    const cls=managed(type);
                    if(cls){
                        const dest=(generic?a:b)||cls.name;
                        register(dest,cls,generic?b:c);
                        types.set(type,dest);
                        return;
                    }
                    const src=defaultLayout(type);
                    const dest=(generic? a:b)||src;
                    const model=load(src);
                    if(!model)fail('Layout type '+src+' was not exported','NotSupportedException');
                    if(lower(src)!==lower(dest))model.baseLayouts=[src];
                    register(dest,model,generic?b:c);return;
                }
                const spec=read(a),x=fromJson(spec);
                register(b||x.name,x,spec.device&&descriptionRule(spec.device),op==='RegisterLayoutOverride');
                if(c!=null)rule(required(b||x.name,'layoutName'),c);
                return;
            }
            case 'RemoveLayout':{
                const key=lower(required(a,'layout name'));
                if(!layouts.resolve(a))return;
                const patch=patches.get(key);
                for(const d of events().devices().slice())if(layouts.basedOn(d.layout,a))events().remove(d);
                for(let i=rules.length-1;i>=0;i--)if(equal(rules[i].name,a))rules.splice(i,1);
                if(patch){
                    patches.delete(key);
                    for(const target of patch.baseLayouts)invalidate(lower(target),true);
                }else{
                    invalidate(key,true);
                    sources.delete(key);factories.delete(key);builtins.delete(key);
                }
                layouts.register(a,null,true);
                for(const [type,entry] of types)if(equal(entry,a))types.delete(type);
                if(change)S.broadcast(change,[a,1]);
                return;
            }
        }
        return pass;
    }

    function zero(type){
        if(type===descriptor)return blank();
        if(type===matcher)return empty();
        if(type===named)return pair(null,parseValue(''));
        if(type===expression)return functionSpec(null,[]);
    }
    function call(type,name,x,args,generic,target,param){
        if(type==='InputSystem.InputSystem')return system(name,args,generic,param);
        if(type==='InputSystem.InputDevice'&&x){
            if(name==='get_description')return {...x.m_Description||x.description||blank()};
            if(name==='get_remote')return +!!(x.m_DeviceFlags&8);
            if(name==='get_native')return +!!(x.m_DeviceFlags&16);
            if(name==='get_updateBeforeRender')return +!!(load(x.layout)?.flags&16);
            if(name==='get_canRunInBackground')return load(x.layout)?.canRunInBackground||0;
        }
        if(type===layout+'+Collection'&&name==='IsGeneratedLayout')return +factories.has(lower(label(args[0])));
        if(type===descriptor)return simple(name,x,args);
        if(type===matcher)return pattern(name,x,args,generic);
        if(type===layout||type===item)return property(type,name,x,args);
        if(type===builder||type===sub)return build(type,name,x,args,generic);
        if(type===named||type===expression)return utilsCall(type,name,x,args,generic);
        return pass;
    }
    // Each enumeration sees the current registry, including replacements
    // and removals. Do not materialize unrelated built-in layouts here.
    function generated(){
        const entries=Array.from(factories.values(),f=>({Key:token(f.name),Value:f.build}));
        return S.collections.create('Dictionary',entries);
    }
    return {call,pass,zero,match,device,source,init,sample,encode,hook,handles,generated,background:d=>!!load(d.layout)?.canRunInBackground};
}
