function polyBindings(M,S) {
    const {v,v2,v3,q,vec,ar,color,copy,mul,scale,add,sub,div,rotate,inv,product,euler,angles,unit,deg,rad,clamp,len}=M;
    const {input,time,map,nodes,doc,component,world,active}=S;
    // Each player owns a descriptor registry. Factories, initialization and
    // service lifetimes run in the compiled SubsystemsModule methods.
    const providers=doc.types?.$subsystems;
    let resourceOverride=null,defaultResources;
    S.subsystem=(method,name,args)=>{
        const x=args[0];
        if(S.xrSystems?.owns(x))return S.xrSystems.call(x,name,args.slice(1));
        if(S.ar?.meshes?.owns(x))return S.ar.meshes.call(x,name,args.slice(1));
        if(S.spatial?.provider?.owns(x))return S.spatial.call(x.$type,name,x,args.slice(1));
        return S.run(method,args);
    };
    let registered,standalone;
    function providerCall(name,a){
        if(name==='RegisterDescriptor'){
            if(!a)throw S.exception('Expected a subsystem descriptor','System.ArgumentNullException');
            const api=providers?.[a.$type];
            if(api?.validate==null)throw S.exception('Expected a registered player descriptor','System.ArgumentException');
            S.run(api.validate,[a]);
            const id=S.run(api.get_id,[a]);
            registered??=new Map();
            if(registered.has(id))S.adapter.log?.('Replacing subsystem descriptor '+id);
            registered.set(id,a);
            return;
        }
        if(name==='FindStandaloneSubsystemByDescriptor')return standalone?.get(a)||null;
        if(name==='AddStandaloneSubsystem'){
            standalone??=new Map();
            const key=a['<subsystemDescriptor>k__BackingField'];
            if(!key)throw S.exception('Subsystem initialization missing a descriptor','System.InvalidOperationException');
            standalone.set(key,a);
            return;
        }
        if(name==='RemoveStandaloneSubsystem'){
            const key=a['<subsystemDescriptor>k__BackingField'];
            return +(standalone?.get(key)===a&&standalone.delete(key));
        }
    }
    function findSubsystems(generic,out,descriptors){
        if(!out)throw S.exception('Expected a destination list','System.ArgumentNullException');
        const any=!generic||generic==='ISubsystem'||generic==='ISubsystemDescriptor'||
            generic==='SubsystemsImplementation.SubsystemWithProvider'||
            generic==='SubsystemsImplementation.SubsystemDescriptorWithProvider';
        const hands=any||generic==='XR.Hands.XRHandSubsystem'||generic==='XR.Hands.XRHandSubsystemDescriptor';
        const ar=any||generic?.startsWith('XR.ARSubsystems.');
        if(hands&&S.spatial?.provider)S.spatial.provider.discover(out,descriptors);
        else S.collections.call('System.Collections.Generic.List`1','Clear',out,[]);
        if(ar)S.ar?.modules(any?null:generic,out,descriptors,true);
        S.xrSystems?.discover(generic,out,descriptors);
        S.ar?.meshes?.discover(generic,out,descriptors);
        const services=descriptors?registered:standalone;
        if(services)for(const item of services.values())
            if(any||S.matches(item,generic))S.collections.addList(out,item);
    }
    // Project tags are independent of which scenes are currently loaded.
    const tags=doc.tags||['Untagged','Respawn','Finish','EditorOnly','MainCamera','Player','GameController'];
    const tagIds=new Map(tags.map((name,i)=>[name,i]));
    function tagId(name){
        const k=tagIds.get(name);
        if(k!==undefined)return k;
        // Older scene documents did not include a tag catalogue.
        if(!doc.tags&&name&&nodes.some(n=>n.tag===name)){
            const id=tags.length;
            tagIds.set(name,id);tags.push(name);return id;
        }
        if(!name)throw S.exception('Tag: tag name is null or empty.','System.ArgumentException');
        throw S.exception('Tag: '+name+' is not defined.','UnityException');
    }
    function tagName(value){
        if(value?.$type==='TagHandle')return tags[value.m_TagIndex];
        return tags[tagId(value)];
    }
    let eatKeyPress=true;
    let width=S.doc.viewportWidth||1280;
    const htmlColors={
        black:'000000FF',blue:'0000FFFF',brown:'A52A2AFF',cyan:'00FFFFFF',darkblue:'00008BFF',
        grey:'808080FF',green:'008000FF',lightblue:'ADD8E6FF',magenta:'FF00FFFF',maroon:'800000FF',
        olive:'808000FF',orange:'FFA500FF',purple:'800080FF',red:'FF0000FF',silver:'C0C0C0FF',
        teal:'008080FF',white:'FFFFFFFF',yellow:'FFFF00FF',navy:'000080FF',fuchsia:'FF00FFFF',
        aqua:'00FFFFFF',lime:'00FF00FF',transparent:'00000000',
    };
    const toByte=f=>M.round(Math.fround(255*clamp(f)));
    function fromHtml(value){
        const s=typeof value==='string'?value.trim().toLowerCase():'';
        if(s[0]!=='#')return Object.prototype.hasOwnProperty.call(htmlColors,s)?htmlColors[s]:null;
        if(!/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s))return null;
        const hex=s.length<6?s.slice(1).replace(/./g,c=>c+c):s.slice(1);
        return hex.length===6?hex+'ff':hex;
    }
    S.fromHtml=fromHtml;S.identity=identity;
    S.screen={width,fullScreen:true,visible:true,cursor:null,hotspot:v2()};
    const mainDisplay={$type:'Display'};
    // Lens input may supply a mouse packet between script frames. Coalesce
    // wheel deltas, keep button state, and expose both edges of a quick click.
    const screen=S.screen;
    screen.displays=[mainDisplay];
    // Screen space belongs to the virtual panel. Defer shape changes to the
    // next frame so all cameras, pointer deltas and canvases change together.
    const startup=(doc.aspect||1.5)<1?1:3;
    let requested=0,nextSize=null;
    screen.mode=1;
    screen.orientation=startup;
    screen.allowed=[false,true,true,true,true];
    const axes=['','Portrait','PortraitUpsideDown','LandscapeLeft','LandscapeRight'];
    function selectMode(mode){
        if(Number.isInteger(mode)&&mode>=0&&mode<=3){screen.mode=mode;screen.fullScreen=mode!==3}
    }
    function rotatePanel(){
        screen.resize=null;
        const size=nextSize||[width,Math.max(1,Math.round(width/(doc.aspect||1.5)))];
        let [w,h]=size;
        const was=screen.orientation;
        if(requested===5){
            requested=[startup,was,1,3,2,4].find(i=>screen.allowed[i])||was;
        }
        if(requested){
            if((requested<=2)!==(w<h))[w,h]=[h,w];
            screen.orientation=requested;
        }else if(w!==h&&(was<=2)!==(w<h))screen.orientation=w<h?1:3;
        requested=0;nextSize=null;
        if(w===width&&h===Math.round(width/(doc.aspect||1.5)))return;
        S.contacts?.suspend();
        screen.width=doc.viewportWidth=width=w;doc.aspect=w/h;
        for(const n of S.cameras.all())S.cameras.adjust(n.projection);
        if(S.canvasSpace)for(const n of S.screens)if(!n.dead&&!n.prefab)S.canvasSpace.resizeScreen(n,false);
        S.alignScreens();
    }
    const rate=(numerator,denominator=1)=>({$type:'RefreshRate',$struct:true,numerator,denominator});
    const hz=r=>r.numerator/r.denominator;
    const rateText=r=>String(Number(hz(r).toPrecision(15)));
    screen.setMouse=data=>{
        const wheel=data?.scroll;
        const x=wheel?.x??wheel?.[0]??0,y=wheel?.y??wheel?.[1]??0;
        if(!Number.isFinite(x)||!Number.isFinite(y))throw S.exception('Expected a finite scroll vector');
        const m=screen.mouse||(screen.mouse={mask:0,down:0,up:0,scroll:v2(),dx:0,dy:0});
        const mask=(data?.click?1:0)|(data?.secondaryClick?2:0)|(data?.tertiaryClick?4:0);
        m.dx+=x;m.dy+=y;
        m.nextDown|=mask&~m.mask;
        m.nextUp|=m.mask&~mask;
        m.mask=mask;
    };
    screen.beginFrame=()=>{
        const m=screen.mouse;
        if(!m)return;
        m.scroll=v2(m.dx,m.dy);
        m.down=m.nextDown;m.up=m.nextUp;
        m.dx=m.dy=m.nextDown=m.nextUp=0;
    };
    let sceneRandom,frameRate=-1;
    // Instance IDs live only for one scene session. They are intentionally
    // independent of scene document IDs (components share a GameObject).
    // Reserve handles when a scene object or clone is registered. With
    // ordered searches, inspecting a component's hash or querying another
    // type first must never change which matching object sorts first.
    let serial=0;
    function nextId(){
        if(serial>=0x7fffffff)throw Error('Entity ID capacity exceeded');
        return ++serial;
    }
    const identities=new WeakMap(),resources=Object.create(null),emptyArrays=new Map();
    const componentCache=new Map();
    const index=doc.resourceIndex?polyResourceIndex(S,resources,lookup,identity):null;
    if(index)S.resources=index;
    if(doc.orderedEntities)S.reserveIdentities=node=>{
        const reserve=c=>{
            // A negative entry is reserved but is not yet in the resource
            // or transform index. No weak reference is needed until read.
            if(c&&!identities.has(c))identities.set(c,-nextId());
        };
        reserve(node.components.GameObject);
        for(const c of S.candidates(node,'Component',true)||[])reserve(c);
    };
    function identity(o){
        if(o===null||typeof o!=='object')throw S.exception('Null reference at GetInstanceID','System.NullReferenceException');
        let key=identities.get(o);
        if(key>0)return key;
        key=key<0?-key:nextId();
        identities.set(o,key);
        if(index)index.track(o,key);
        if(S.transformJobs)S.transformJobs.identity(o,key);
        return key;
    }
    // The per-session handle stays exact. User-supplied EntityId values
    // retain all 64 bits via the same managed field and the CLI i8 operations.
    S.entityId=o=>doc.entityBits===64?{$type:'EntityId',$struct:true,m_rawData:identity(o)}:
        {$type:'EntityId',$struct:true,m_Data:identity(o)};
    if(doc.hierarchy)S.hierarchy=polyHierarchy(M,S,transform);
    function tupleText(x,fmt,type){
        const integral=type==='Color32'||type?.endsWith('Int');
        const decimals=type==='Color'?3:type==='Quaternion'?5:2;
        const digits=typeof fmt==='string'&&/^f[0-9]{1,2}$/i.test(fmt)?Number(fmt.slice(1)):decimals;
        const prefix=type==='Color'||type==='Color32'?'RGBA(':'(';
        return prefix+ar(x).map(n=>integral?String(n):n.toFixed(digits)).join(', ')+')';
    }
    // Unity formats a ray with the invariant number format unless the
    // caller supplies a provider. The camera and physics paths use the
    // same value shape, without a managed object wrapper.
    function rayText(ray,style,provider){
        const kind=ray.origin.z===undefined?'Vector2':'Vector3';
        const fmt=style||'F2';
        const info=provider??S.numbers?.info('get_InvariantInfo',null,[]);
        const part=p=>S.numbers?
            '('+ar(p).map(n=>S.numbers.format('System.Single',Math.fround(n),fmt,info)).join(', ')+')':
            tupleText(p,fmt,kind);
        return 'Origin: '+part(ray.origin)+', Dir: '+part(ray.direction);
    }
    function rayCall(type,name,target,args){
        const flat=type==='Ray2D',kind=flat?'Vector2':'Vector3',p=S.get(target);
        const dir=n=>M.vector(kind,'get_normalized',n,[]);
        const a=args[0];
        switch(name){
            case '.ctor':{
                // The in overload supplies two managed addresses. Snapshot
                // both before replacing the destination.
                const value={origin:M.single(S.get(a)),direction:dir(S.get(args[1]))};
                if(target?.$ref)S.write(target,value);
                else if(p)Object.assign(p,value);
                return value;
            }
            case 'set_origin':p.origin=M.single(a);return;
            case 'set_direction':p.direction=dir(a);return;
            case 'get_origin':return M.single(p.origin);
            case 'get_direction':return M.single(p.direction);
            case 'GetPoint':{
                const o=p.origin,d=p.direction,f=Math.fround,t=f(a);
                // Unity 6.7 stores the multiply-add once per component.
                if(flat)return v2(f(o.x+d.x*t),f(o.y+d.y*t));
                return v(f(o.x+d.x*t),f(o.y+d.y*t),f(o.z+d.z*t));
            }
            case 'ToString':return rayText(p,a,args[1]);
            default:throw Error('Unsupported ray member '+type+'.'+name);
        }
    }
    function poseText(x,f){
        return '('+tupleText(x.position,f,'Vector3')+', '+tupleText(x.rotation,f,'Quaternion')+')';
    }
    function samePose(a,b){
        const p=a?.$box?a.value:a,r=b?.$box?b.value:b;
        return !!(p?.position&&r?.position&&p.rotation&&r.rotation&&
            M.vector('Vector3','Equals',p.position,[r.position])&&M.quat('Equals',p.rotation,[r.rotation]));
    }
    function objectText(x,full=doc.types?.$objectNames?.[x?.$type]){
        if(!isAlive(x))return 'null';
        const type=x.$type;
        if(typeof full!=='string')full=doc.types?.$typeFacts?.[type]?.full||
            (doc.types&&Object.prototype.hasOwnProperty.call(doc.types,type)?type:'UnityEngine.'+type);
        return ((x.$node||x).name??'')+' ('+full+')';
    }
    function format(x,f) {
        if(x===null||x===undefined)return '';
        if(x.$box||x.$type==='System.RuntimeType')return S.boxes.label(x,f,format);
        if(x.$type==='System.Lazy`1'&&S.tasks)return S.tasks.readLazy('ToString',x);
        if((x.$type==='UIElements.TextShadow'||x.$type==='UIElements.StyleTextShadow'||x.$type==='UIElements.AuthoringIdPath'||x.$type==='UIElements.Length'||x.$type==='UIElements.StyleLength'||x.$type==='UIElements.TransformOrigin'||x.$type==='UIElements.StyleTransformOrigin'))return S.toolkit.call(x.$type,'ToString',x,[]);
        if(x.$type==='UIElements.UniqueStyleString')return x.text??'';
        const id=S.boxes?.override(x,'ToString');
        if(Number.isInteger(id))return S.run(id,[x]);
        if(S.actions&&x.$type){
            const label=S.actions.inputText(x);
            if(label!==undefined)return label;
        }
        if(typeof x==='number'&&typeof f==='string'&&f){
            if(/^0+$/.test(f)||/^D\d+$/i.test(f))return String(x).padStart(f[0]==='0'?f.length:Number(f.slice(1)),'0');
            if(/^F\d*$/i.test(f))return x.toFixed(f.length>1?Number(f.slice(1)):2);
            if(/^0\.0+$/.test(f))return x.toFixed(f.length-2);
        }
        if(S.civil&&(x.$type==='System.DateTime'||x.$type==='System.DateTimeOffset'))return S.civil.format(x,f);
        if(x.$type==='System.Decimal')return S.decimal.format(x,f);
        if(x.$type==='TextAsset'&&S.files)return S.files.call('get_text',x);
        const objectName=doc.types?.$objectNames?.[x.$type];
        if(typeof objectName==='string'||x.$node||x.$asset===true)return objectText(x,objectName);
        if(x.$type==='System.Text.StringBuilder')return x.text;
        if(x.origin?.x!==undefined&&x.direction?.y!==undefined&&!x.$type)return rayText(x,f);
        if(x.position?.x!==undefined&&x.rotation?.w!==undefined&&!x.$type)return poseText(x,f);
        if(typeof x.x==='number'&&typeof x.y==='number'&&x.width===undefined)
            return tupleText(x,f,x.$type);
        if(typeof x.r==='number'&&typeof x.a==='number')return tupleText(x,f,'Color');
        // Plain managed references inherit Object.ToString until they
        // override it. Keep the reported runtime type out of JS coercion.
        if(S.boxes&&typeof x==='object'&&Object.prototype.toString.call(x)==='[object Object]')
            return S.boxes.name(x);
        return String(x);
    }
    function fmt(template,args){
        if(args.length===1&&Array.isArray(args[0]))args=args[0];
        return template.replace(/{(\d+)(?::([^}]*))?}/g,(_,i,f)=>format(args[+i],f));
    }
    function isAlive(obj){return obj===null||obj===undefined||obj.$dead||obj.$node&&obj.$node.dead?null:obj}
    // Unity tests native lifetime only when one operand is a CLR null.
    // Two retained wrappers are still distinct after both objects die.
    function sameObject(a,b){
        if(a==null)return isAlive(b)==null;
        if(b==null)return isAlive(a)==null;
        return a===b;
    }
    const flags=x=>x.hideFlags??x.$node?.components.GameObject?.hideFlags??0;
    function singleComponent(node,key,param){
        if(param==='System.String'){
            if(!key)return null;
            const names=doc.types?.$componentNames;
            if(names){
                for(const c of S.candidates(node,'Component',true)||[]){
                    const kind=c.$type==='Transform'&&node.rect?'RectTransform':c.$type;
                    if(names[kind]?.includes(key))return c;
                }
                return null;
            }
        }else if(key==null)throw S.exception('Type cannot be null.','System.ArgumentException');
        return lookup(node,key,false,false)[0]||null;
    }
    function lookup(n,type,under,above,includeInactive=false) {
        const result=[];
        function visit(node){
            if(!node||node.dead)return;
            if(!includeInactive){
                // Children are searched relative to the supplied root. The
                // root may be inactive, including a prefab asset. A disabled
                // descendant prunes its branch. Parent searches instead skip
                // each inactive node but continue up to active ancestors.
                if(under&&node!==n&&!node.active)return;
                if(above&&!active(node))return visit(map[node.parent]);
            }
            const all=doc.types?.$queries&&S.candidates(node,type);
            if(all)result.push(...all);
            else if(node.volumes&&type==='Rendering.Volume')result.push(...node.volumes);
            else if(node.speakers&&type==='AudioSource')result.push(...node.speakers);
            else if(node.audioFilters&&S.sounds.filters.supports(type))result.push(...node.audioFilters.filter(c=>c.$type===type));
            else if(node.videoPlayers&&type==='Video.VideoPlayer')result.push(...node.videoPlayers);
            else if(node.scripts.length&&Object.prototype.hasOwnProperty.call(doc.types||{},type)){
                for(const script of node.scripts)if(S.matches(script,type))result.push(script);
            }else if(node.effectors2D&&type==='Effector2D'){
                for(const c of node.effectors2D)if(c.$type.endsWith('Effector2D'))result.push(c);
            }else if(node.joints3D&&typeof type==='string'&&type.endsWith('Joint')){
                for(const j of node.joints3D)if(S.physics.joints3D.matches(j,type))result.push(j);
            }else if(node.joints2D&&typeof type==='string'&&type.endsWith('Joint2D')){
                for(const j of node.joints2D)if(S.physics.planar.joints.matches(j,type))result.push(j);
            }else if(node.shapes&&typeof type==='string'&&type.includes('Collider')){
                for(const s of node.shapes)if(type===s.kind||type===(s.d2?'Collider2D':'Collider'))result.push(s.component);
            }else{
                const c=component(node,type);
                if(c&&node.scripts.includes(c)){
                    for(const script of node.scripts)if(S.matches(script,type))result.push(script);
                }else if(c)result.push(c);
            }
            if(under)for(const child of S.childNodes(node))visit(child);
            if(above)visit(map[node.parent]);
        }
        visit(n);return result;
    }
    function transform(n,name,args,second) {
        const [a,b,c,d]=args;
        if(name==='DetachChildren'){
            // Reparenting mutates the source set. Take a stable snapshot
            // and preserve every child's world pose, even on an inactive rig.
            for(const child of S.childNodes(n))if(!child.dead&&child.parent===n.id)S.detach(child,null,true);
            return;
        }
        if(name.endsWith('Points')||name.endsWith('Vectors')||name.endsWith('Directions')||
            name==='get_hierarchyCount'||name==='get_hierarchyCapacity'||name==='set_hierarchyCapacity')
            return S.hierarchy.operation(n,name,args);
        if(name==='set_rotation')return S.writeRotation(n,a);
        if(name==='set_position')return S.writePosition(n,a);
        if(name==='SetPositionAndRotation')return S.writePose(n,a,b);
        const w=S.unityWorld(n),local=S.unityLocal(n);
        const writable=local!==n&&S.physics.smooth.has(n)?n:local;
        if(name==='get_hasChanged'){
            if(n.changedAt&&n.changedAt!==w)n.changedAt=null;
            return +!n.changedAt;
        }
        if(name==='set_hasChanged'){
            n.changedAt=a?null:w;
            // Retain the intermediate transform when an ancestor moves
            // away and back between reads of a descendant's change flag.
            if(!a)for(let item=n;item;item=map[item.parent])item.watchTransform=true;
            return;
        }
        switch(name){
            case 'get_position':return copy(w.p);
            case 'get_rotation':return copy(w.q);
            case 'get_localPosition':return copy(local.p);
            case 'set_localPosition':writable.p=copy(a);return;
            case 'get_localRotation':return copy(local.q);
            case 'set_localRotation':writable.q=M.localRotation(a);return;
            case 'get_localScale':return copy(local.s);
            case 'set_localScale':if(writable===n)S.setLocalScale(n,a);return;
            case 'get_lossyScale':return S.canvasRoot?.(n)?M.transformScale(S.unityMatrix(n),w.q):copy(w.s);
            case 'get_eulerAngles':return angles(w.q);
            case 'set_eulerAngles':return S.unityTurn(n,M.quat('Euler',null,[a]));
            case 'get_localEulerAngles':return angles(local.q);
            case 'set_localEulerAngles':writable.q=M.localRotation(M.quat('Euler',null,[a]));return;
            case 'set_forward':return S.unityTurn(n,M.quat('LookRotation',null,[a]));
            case 'set_right':return S.unityTurn(n,M.fromTo(v(1),a));
            case 'set_up':return S.unityTurn(n,M.fromTo(v(0,1),a));
            case 'get_forward':return M.quat('op_Multiply',null,[w.q,v(0,0,1)]);
            case 'get_right':return M.quat('op_Multiply',null,[w.q,v(1)]);
            case 'get_up':return M.quat('op_Multiply',null,[w.q,v(0,1)]);
            case 'get_parent':return component(map[n.parent],'Transform');
            case 'set_parent':case 'SetParent':return S.detach(n,a?a.$node:null,b===undefined||!!b);
            case 'get_root':while(map[n.parent])n=map[n.parent];return component(n,'Transform');
            case 'get_childCount':case 'GetChildCount':return S.childrenForRead(n)?.size||0;
            case 'SetSiblingIndex':return S.reorder(n,a);
            case 'SetAsFirstSibling':return S.reorder(n,0);
            case 'SetAsLastSibling':return S.reorder(n,Infinity);
            case 'GetSiblingIndex':{
                if(!n.parent&&doc.mathVersion>=67)return 0;
                const siblings=n.parent?S.childNodes(map[n.parent]):S.nodes.filter(item=>!item.parent&&!item.generated&&!item.prefab&&!item.dead);
                return siblings.indexOf(n);
            }
            case 'IsChildOf':for(let item=n;item;item=map[item.parent])if(item===a?.$node)return 1;return 0;
            case 'GetChild':{
                const child=S.childNodes(n)[a];
                if(!child)throw S.exception('Transform child out of bounds','UnityException');
                return component(child,'Transform');
            }
            case 'Find':case 'FindChild':return component(S.find(a,n),'Transform');
            case 'GetPositionAndRotation':S.write(a,w.p);S.write(b,w.q);return;
            case 'GetLocalPositionAndRotation':S.write(a,local.p);S.write(b,local.q);return;
            case 'SetLocalPositionAndRotation':writable.p=copy(a);writable.q=M.localRotation(b);return;
            case 'Translate':{
                const xyz=typeof a==='number'?v(a,b,c):a,space=typeof a==='number'?d:b;
                return S.unityMove(n,add(w.p,space===0||space===null?xyz:rotate(space&&space.$node?S.unityWorld(space.$node).q:w.q,xyz)));
            }
            case 'Rotate':{
                const axis=typeof a==='object'&&args.length>1&&second!=='Space';
                const r=typeof a==='number'?euler(a,b,c):axis||args.length===3?M.axisAngle(b,a):euler(a);
                const space=typeof a==='number'?d:axis||args.length===3?c:b;
                return S.unityTurn(n,space===0?product(r,w.q):product(w.q,r));
            }
            case 'RotateAround':{
                if(args.length===2)return S.unityTurn(n,product(M.axisAngle(b*deg,a),w.q));
                const rot=M.axisAngle(c,b);
                S.unityMove(n,add(a,rotate(rot,sub(w.p,a))));S.unityTurn(n,product(rot,w.q));return;
            }
            case 'RotateAroundLocal':return S.unityTurn(n,product(w.q,M.axisAngle(b*deg,a)));
            case 'LookAt':if(a!=null)return S.unityTurn(n,M.look(sub(a.$node?S.unityWorld(a.$node).p:a,w.p),b));return;
            case 'get_localToWorldMatrix':case 'get_worldToLocalMatrix':{
                const inverse=name==='get_worldToLocalMatrix';
                const columns=S.unityMatrix(n,inverse);
                return S.values.call('Matrix4x4','.ctor',null,columns.map((u,i)=>q(u.x,u.y,u.z,+(i===3))));
            }
            case 'TransformVector':case 'InverseTransformVector':case 'TransformPoint':case 'InverseTransformPoint':
                return S.unityProject(n,typeof a==='number'?v(a,b,c):a,name.startsWith('Inverse'),name.endsWith('Vector'));
            case 'TransformDirection':case 'InverseTransformDirection':
                return S.unityProject(n,typeof a==='number'?v(a,b,c):a,name.startsWith('Inverse'),true,true);
            default:throw Error('Transform.'+name);
        }
    }
    // A disabled GameObject loses its simulated actor. Serialized properties
    // such as mass and damping remain writable. 2D retains the transform
    // pose, while 3D restores saved motion on the next activation.
    function inactiveBody(name,two){
        switch(name){
            case 'get_linearVelocity':case 'get_velocity':case 'get_centerOfMass':case 'get_worldCenterOfMass':
            case 'GetPointVelocity':case 'GetRelativePointVelocity':
                return two?v2():v();
            case 'get_angularVelocity':return two?0:v();
            case 'get_position':if(!two)return v();break;
            case 'get_rotation':if(!two)return q();break;
            case 'get_inertiaTensor':case 'GetAccumulatedForce':case 'GetAccumulatedTorque':return v();
            case 'get_inertiaTensorRotation':return q();
            case 'get_inertia':case 'get_linearVelocityX':case 'get_velocityX':
            case 'get_linearVelocityY':case 'get_velocityY':
            case 'get_solverIterations':case 'get_solverVelocityIterations':
            case 'get_maxAngularVelocity':case 'get_maxLinearVelocity':
            case 'get_sleepThreshold':case 'get_maxDepenetrationVelocity':case 'IsSleeping':return 0;
            case 'IsAwake':return 1;
            case 'set_inertia':case 'set_centerOfMass':if(two)return;break;
            case 'set_linearVelocity':case 'set_velocity':case 'set_angularVelocity':
            case 'set_linearVelocityX':case 'set_velocityX':case 'set_linearVelocityY':case 'set_velocityY':
            case 'set_solverIterations':case 'set_solverVelocityIterations':
            case 'set_maxAngularVelocity':case 'set_maxLinearVelocity':
            case 'set_sleepThreshold':case 'set_maxDepenetrationVelocity':
            case 'set_position':case 'set_rotation':case 'SetRotation':case 'PublishTransform':
            case 'Move':case 'MovePosition':case 'MoveRotation':case 'MovePositionAndRotation':
            case 'AddTorque':case 'AddRelativeTorque':case 'AddForce':case 'AddForceX':case 'AddForceY':
            case 'AddRelativeForce':case 'AddRelativeForceX':case 'AddRelativeForceY':
            case 'AddExplosionForce':case 'AddForceAtPosition':case 'Sleep':case 'WakeUp':return;
        }
        return null;
    }
    function body2D(n,name,args,second){
        const b=n.body,[a,p,mode]=args;
        const w=S.physics.pose(n,true),rotation=2*Math.atan2(w.q.z,w.q.w);
        const c=Math.cos(rotation),s=Math.sin(rotation);
        function project(u,local,point=true){
            if(local){
                const x=u.x-(point?w.p.x:0),y=u.y-(point?w.p.y:0);
                return v2(c*x+s*y,c*y-s*x);
            }
            return v2((point?w.p.x:0)+c*u.x-s*u.y,(point?w.p.y:0)+s*u.x+c*u.y);
        }
        const localCenter=()=>b.kinematic?v2():b.com||v2();
        const center=()=>project(localCenter(),false);
        function changeType(type){
            if(type===(b.bodyType??+!!b.kinematic))return;
            b.bodyType=type;b.kinematic=type!==0;
            b.sleep=false;b.totalForce=null;b.totalTorque=0;
            if(type===2){b.velocity=v();b.angular=v();return}
            if(type===0){
                // Box2D places static and kinematic centers at the origin.
                // Going dynamic restores the mass data. Preserve velocity
                // at the pivot when the center moves away from that origin.
                if(b.massDirty&&full)full.refreshMass(n);
                const shift=project(localCenter(),false,false);
                b.velocity.x-=b.angular.z*shift.y;
                b.velocity.y+=b.angular.z*shift.x;
            }
        }
        function setLocks(mask){
            if(b.constraints===mask)return;
            b.constraints=mask;
            S.physics.constrain(n,b);
        }
        const degrees=u=>typeof u==='number'?u:angles(u).z;
        const full=S.physics.planar;
        // A script can edit several colliders before reading a body. Cook
        // those edits once, at the first read, impulse or mode change.
        if(b.massDirty&&full&&(name==='get_mass'||name.endsWith('Mass')||
            name==='get_inertia'||name.startsWith('Add')||name.endsWith('PointVelocity')))full.refreshMass(n);
        switch(name){
            case 'get_isKinematic':return +(b.bodyType===1);
            case 'set_isKinematic':return changeType(a?1:0);
            case 'set_bodyType':return changeType(a);
            case 'set_constraints':return setLocks(a);
            case 'get_rotation':{
                const raw=rotation*deg;
                return b.angle==null?raw:raw+360*Math.round((b.angle-raw)/360);
            }
            case 'set_rotation':case 'SetRotation':b.angle=degrees(a);return body(n,'set_rotation',[b.angle]);
            case 'MoveRotation':if(full){b.turnTo=degrees(a);return}return body(n,'set_rotation',[degrees(a)]);
            case 'MovePosition':if(full){b.moveTo=copy(a);return}break;
            case 'MovePositionAndRotation':body2D(n,'MovePosition',[a]);body2D(n,'MoveRotation',[p]);return;
            case 'get_sharedMaterial':return b.material2D||null;
            case 'set_sharedMaterial':b.material2D=a;return;
            case 'get_totalForce':return copy(b.totalForce||v2());
            case 'set_totalForce':b.totalForce=copy(a);return;
            case 'get_totalTorque':return b.totalTorque||0;
            case 'set_totalTorque':b.totalTorque=a;return;
            case 'AddForceX':case 'AddForceY':case 'AddRelativeForceX':case 'AddRelativeForceY':
                return body2D(n,name.slice(0,-1),[name.endsWith('X')?v2(a):v2(0,a),p]);
            case 'AddForce':case 'AddRelativeForce':{
                if(b.kinematic)return;
                const f=name==='AddRelativeForce'?project(a,false,false):a;
                if(f.x||f.y)b.sleep=false;
                // The Transform can lag an explicitly assigned body pose until
                // publication. Both force modes use the current physics frame.
                if(p===1)return body(n,'AddForce',[f,p]);
                b.totalForce=v2((b.totalForce?.x||0)+f.x,(b.totalForce?.y||0)+f.y);
                return;
            }
            case 'get_centerOfMass':return copy(localCenter());
            case 'set_centerOfMass':b.com=b.customCom=copy(a);return;
            case 'get_worldCenterOfMass':return center();
            case 'get_inertia':return b.inertia||0;
            case 'set_inertia':b.inertia=b.customInertia=Math.max(0,a);return;
            case 'get_useAutoMass':return +!!b.autoMass;
            case 'set_useAutoMass':
                if(b.autoMass!==!!a){
                    b.autoMass=!!a;
                    if(b.autoMass&&full)full.refreshMass(n);
                }
                return;
            case 'set_mass':
                if(!b.autoMass){
                    b.mass=Math.max(.0001,a);
                    if(full)full.refreshMass(n);
                }
                return;
            case 'get_fixedAngle':case 'get_freezeRotation':return +!!(b.constraints&4);
            case 'set_fixedAngle':case 'set_freezeRotation':return setLocks(a?b.constraints|4:b.constraints&~4);
            case 'get_collisionDetectionMode':return +!!b.continuous;
            case 'set_collisionDetectionMode':b.continuous=!!a;return;
            case 'get_sleepMode':return b.sleepMode??1;
            case 'set_sleepMode':b.sleepMode=a;return;
            case 'get_includeLayers':return b.include||0;
            case 'get_excludeLayers':return b.exclude||0;
            case 'set_includeLayers':b.include=a;S.physics.refilter();return;
            case 'set_excludeLayers':b.exclude=a;S.physics.refilter();return;
            case 'get_useFullKinematicContacts':return +!!b.fullKinematic;
            case 'set_useFullKinematicContacts':b.fullKinematic=!!a;return;
            case 'IsSleeping':return +!!(b.sleep??b.asleep??(b.sleepMode===2));
            case 'IsAwake':return +!(b.sleep??b.asleep??(b.sleepMode===2));
            case 'Sleep':b.sleep=true;b.velocity=v();b.angular=v();b.totalForce=null;b.totalTorque=0;return;
            case 'WakeUp':b.sleep=false;return;
            case 'GetPoint':case 'GetVector':return project(a,true,name==='GetPoint');
            case 'GetRelativePoint':case 'GetRelativeVector':return project(a,false,name==='GetRelativePoint');
            case 'GetPointVelocity':case 'GetRelativePointVelocity':{
                const z=b.angular.z,k=center(),pt=name==='GetPointVelocity'?a:project(a,false);
                return v2(b.velocity.x-z*(pt.y-k.y),b.velocity.y+z*(pt.x-k.x));
            }
            case 'GetAttachedColliders':case 'get_attachedColliderCount':{
                const hits=S.physics.attached2D(n,args.length<2||!!p);
                if(name==='get_attachedColliderCount')return hits.length;
                if(second){a.length=0;for(const hit of hits)a.push(hit);return a.length}
                return writeHits(a,hits);
            }
            case 'AddForceAtPosition':case 'AddTorque':{
                if(b.kinematic)return;
                let torque=a;
                if(name==='AddForceAtPosition'){
                    body2D(n,'AddForce',[a,mode]);
                    const k=center();
                    torque=(p.x-k.x)*a.y-(p.y-k.y)*a.x;
                }
                if(torque)b.sleep=false;
                const impulse=(name==='AddTorque'?p:mode)===1;
                if(!impulse)b.totalTorque=(b.totalTorque||0)+torque;
                else if(b.inertia>0&&!(b.constraints&4))b.angular.z+=torque/b.inertia;
                return;
            }
        }
        return body(n,name,args);
    }
    function spatialBody(n,name,args){
        if(name==='get_mass')return n.body.mass;
        const b=n.body,[a,c,d]=args,p=S.physics,full=p.spatial(n),settings=p.spatialSettings;
        const current=p.pose(n,false);
        const center=()=>add(current.p,rotate(current.q,b.com||v()));
        // Unity keeps authored values when a body uses automatic mass
        // properties. PhysX owns the effective values. A kinematic body
        // defers recomputation until it returns to dynamic simulation.
        function rememberMass(){
            if(b.authoredMass)return b.authoredMass;
            return b.authoredMass={
                center:b.savedCenter?v(...b.savedCenter):b.customCom&&b.com?copy(b.com):v(),
                tensor:b.savedInertia?v(...b.savedInertia):b.customInertia&&b.inertia?copy(b.inertia):v(1,1,1),
                rotation:b.savedInertiaRotation?q(...b.savedInertiaRotation):b.customInertia&&b.inertiaRotation?copy(b.inertiaRotation):q()
            };
        }
        function refreshMass(lock=false){
            if(b.kinematic||b.customCom&&b.customInertia)return;
            const saved=b.authoredMass;
            if(b.customCom&&saved)b.com=copy(saved.center);
            else if(!b.customCom&&!full)b.com=v();
            if(b.customInertia&&saved){
                b.inertia=copy(saved.tensor);b.inertiaRotation=copy(saved.rotation);
            }
            b.massDirty=false;
            if(full)full.mass(n,lock);
        }
        if(b.massDirty&&(/^(get_|set_)(centerOfMass|worldCenterOfMass|isKinematic|inertiaTensor|inertiaTensorRotation|automaticInertiaTensor|automaticCenterOfMass)$/.test(name)||
            name==='AddTorque'||name==='AddRelativeTorque'||name==='AddForceAtPosition'||name==='AddExplosionForce'||
            name==='GetAccumulatedTorque'||name==='GetPointVelocity'))refreshMass();
        const bodyVector=local=>full?full.relative(current.q,local):rotate(current.q,local);
        function setLocks(mask){
            const removed=b.constraints&~mask&112;
            b.constraints=mask;
            if(doc.physicsVersion>=67&&full)refreshMass(!!mask);
            else if(removed&&!b.customInertia)refreshMass();
            if(mask&14&&!(b.customCom&&b.customInertia))p.anchor(n);
            p.constrain(n,b);
        }
        function accumulated(angular){
            return full?full.accumulated(n,angular,a>0?a:time.fixedDeltaTime):v();
        }
        function at(force,point,mode){
            body(n,'AddForce',[force,mode]);
            body(n,'AddTorque',[M.cross(sub(point,center()),force),mode]);
        }
        function nearest(point,boundsOnly){
            let answer=center(),distance=Infinity;
            for(const shape of p.all(false,-1,p.domain(n,false))){
                if(shape.owner!==n||shape.source.trigger)continue;
                const test=boundsOnly?v(clamp(point.x,shape.min.x,shape.max.x),clamp(point.y,shape.min.y,shape.max.y),clamp(point.z,shape.min.z,shape.max.z)):
                    p.closest(shape,point);
                const size=len(sub(test,point));
                if(size<distance){answer=test;distance=size}
            }
            return answer;
        }
        switch(name){
            case 'Move':spatialBody(n,'MovePosition',[a]);spatialBody(n,'MoveRotation',[c]);return;
            case 'MovePosition':if(full&&b.kinematic){b.sleeping=false;b.motionPosition=copy(a);return}break;
            case 'MoveRotation':
                if(full&&b.kinematic){b.sleeping=false;b.motionRotation=copy(a);return}
                // Dynamic MoveRotation uses the same pose write as rotation.
            case 'set_rotation':
                if(full&&doc.physicsVersion>=67)return full.orientation(n,a);
                break;
            case 'PublishTransform':return p.publish(n);
            case 'get_maxLinearVelocity':return b.maxLinearVelocity??1e16;
            case 'set_maxLinearVelocity':b.maxLinearVelocity=Math.max(0,a);return;
            case 'get_maxAngularVelocity':return b.maxAngularVelocity??settings.maxAngularVelocity;
            case 'get_maxDepenetrationVelocity':return b.depenetration??settings.depenetration;
            case 'set_maxDepenetrationVelocity':b.depenetration=Math.max(0,a);return;
            case 'get_freezeRotation':return +((b.constraints&112)===112);
            case 'set_freezeRotation':return setLocks(a?(b.constraints|112):(b.constraints&~112));
            case 'set_constraints':return setLocks(a);
            case 'set_angularVelocity':
                // Explicit writes use the published Transform. A pending
                // Rigidbody rotation takes effect on the next simulation.
                b.angular=p.angular(n,copy(a),0,S.world(n).q);return;
            case 'set_velocity':case 'set_linearVelocity':
                body(n,name,args);
                if(b.constraints&2)b.velocity.x=0;
                if(b.constraints&4)b.velocity.y=0;
                if(b.constraints&8)b.velocity.z=0;
                return;
            case 'get_solverIterations':return b.iterations??settings.iterations;
            case 'set_solverIterations':b.iterations=clamp(a,1,255);return;
            case 'get_solverVelocityIterations':return b.velocityIterations??settings.velocityIterations;
            case 'set_solverVelocityIterations':b.velocityIterations=clamp(a,1,255);return;
            case 'get_sleepThreshold':return b.sleepThreshold??settings.sleepThreshold;
            case 'set_sleepThreshold':b.sleepThreshold=Math.max(0,a);return;
            case 'get_collisionDetectionMode':return b.ccd??+!!b.continuous;
            case 'set_collisionDetectionMode':b.ccd=a;b.continuous=!!a;return;
            case 'get_includeLayers':return b.include||0;
            case 'set_includeLayers':b.include=a;return;
            case 'get_excludeLayers':return b.exclude||0;
            case 'set_excludeLayers':b.exclude=a;return;
            case 'set_isKinematic':
                if(b.kinematic!==!!a){
                    b.kinematic=!!a;b.forces=b.motionPosition=b.motionRotation=null;
                    // The native actor update can be coalesced when a body
                    // is suspended and resumed before a simulation step.
                    if(a){b.velocity=v();b.angular=v();b.sleeping=true;b.sleepChange=null}
                    else {b.sleeping=false;b.sleepChange=32}
                    refreshMass();
                }
                return;
            case 'set_mass':{
                const value=Math.max(.0001,a);
                if(value!==b.mass){
                    b.mass=value;
                    // Mass does not rebuild an explicitly authored tensor.
                    if(!b.customInertia)refreshMass();
                }
                return;
            }
            case 'get_centerOfMass':return copy(b.com||v());
            case 'get_worldCenterOfMass':return center();
            case 'set_centerOfMass':
                rememberMass().center=copy(a);b.customCom=true;
                if(b.customInertia)b.com=copy(a);else refreshMass();
                return;
            case 'get_automaticCenterOfMass':return +!b.customCom;
            case 'set_automaticCenterOfMass':case 'ResetCenterOfMass':
                rememberMass();b.customCom=name!=='ResetCenterOfMass'&&!a;
                refreshMass();return;
            case 'get_inertiaTensor':return p.moments(b);
            case 'get_inertiaTensorRotation':return copy(b.inertiaRotation||q());
            case 'set_inertiaTensor':
                rememberMass().tensor=copy(a);b.customInertia=true;
                if(b.customCom)b.inertia=copy(a);else refreshMass();
                return;
            case 'set_inertiaTensorRotation':
                rememberMass().rotation=copy(a);b.customInertia=true;
                if(b.customCom)b.inertiaRotation=copy(a);else refreshMass();
                return;
            case 'get_automaticInertiaTensor':return +!b.customInertia;
            case 'set_automaticInertiaTensor':case 'ResetInertiaTensor':
                if(name==='ResetInertiaTensor'&&!b.customInertia&&!b.massDirty)return;
                rememberMass();b.customInertia=name!=='ResetInertiaTensor'&&!a;
                refreshMass();return;
            case 'IsSleeping':return +!!b.sleeping;
            case 'Sleep':b.sleeping=true;b.sleepChange=16;b.velocity=v();b.angular=v();b.forces=null;return;
            case 'WakeUp':b.sleeping=false;b.sleepChange=32;return;
            case 'GetPointVelocity':case 'GetRelativePointVelocity':{
                const point=name==='GetPointVelocity'?a:add(current.p,bodyVector(a));
                return add(b.velocity,M.cross(b.angular,sub(point,center())));
            }
            case 'GetAccumulatedForce':return accumulated(false);
            case 'GetAccumulatedTorque':return accumulated(true);
            case 'AddRelativeTorque':{
                const xyz=typeof a==='number',value=xyz?v(a,c,d):a;
                return body(n,'AddTorque',[bodyVector(value),xyz?args[3]:c]);
            }
            case 'AddForceAtPosition':return at(a,c,d);
            case 'AddExplosionForce':{
                // Falloff uses the original source. Shift only the apparent
                // origin used to choose the point and direction of the lift.
                const closest=nearest(c,true),distance=len(sub(closest,c));
                if(d>0&&distance>=d)return;
                const origin=args[3]?sub(c,v(0,args[3],0)):c;
                const contact=args[3]?nearest(origin,true):closest;
                const delta=sub(contact,origin),inside=len(delta)<1e-7;
                const point=inside?center():contact;
                const direction=inside?sub(point,origin):unit(delta);
                return at(scale(direction,a*(d>0?1-distance/d:1)),point,args[4]);
            }
            case 'ClosestPointOnBounds':return nearest(a,true);
            case 'SetDensity':{
                // This obsolete method has an empty body in Unity 6.7.
                if(doc.physicsVersion>=67)return;
                let volume=0;
                for(const box of p.all(false,-1,p.domain(n,false))){
                    if(box.owner!==n||box.source.trigger)continue;
                    if(box.round)volume+=Math.PI*box.r*box.r*(4*box.r/3+2*box.span);
                    else if(box.surface){
                        if(!box.surface.model.convex)continue;
                        const {points,indices}=box.surface.model;
                        let size=0;
                        for(let i=0;i<indices.length;i+=4)size+=M.dot(points[indices[i]],M.cross(points[indices[i+1]],points[indices[i+2]]));
                        const s=box.surface.w.s;
                        volume+=Math.abs(size*s.x*s.y*s.z)/6;
                    }else volume+=8*box.half.x*box.half.y*box.half.z;
                }
                if(a>0&&volume>0){b.mass=a*volume;refreshMass()}
                return;
            }
        }
        return body(n,name,args);
    }
    function body(n,name,args) {
        const b=n.body,[a,mode]=args;
        function planar(x){return b.d2?v2(x.x,x.y):copy(x)}
        switch(name){
            case 'get_interpolation':return b.interpolation||0;
            case 'set_interpolation':b.interpolation=clamp(a|0,0,2);S.physics.track(n);return;
            case 'get_position':return planar(S.physics.pose(n).p);
            case 'MovePosition':case 'set_position':return S.physics.assign(n,'p',b.d2?v(a.x,a.y,world(n).p.z):a);
            case 'get_rotation':return b.d2?angles(S.physics.pose(n).q).z:copy(S.physics.pose(n).q);
            case 'MoveRotation':case 'set_rotation':return S.physics.assign(n,'q',b.d2?euler(0,0,a):a);
            case 'get_velocityX':case 'get_linearVelocityX':return b.velocity.x;
            case 'get_velocityY':case 'get_linearVelocityY':return b.velocity.y;
            case 'set_velocityX':case 'set_linearVelocityX':b.velocity.x=a;return;
            case 'set_velocityY':case 'set_linearVelocityY':b.velocity.y=a;return;
            case 'get_maxAngularVelocity':return b.maxAngularVelocity===undefined?7:b.maxAngularVelocity;
            case 'set_maxAngularVelocity':b.maxAngularVelocity=Math.max(0,a);return;
            case 'AddForceX':case 'AddForceY':case 'AddRelativeForceX':case 'AddRelativeForceY':
                return body(n,name.slice(0,-1),[name.endsWith('X')?v(a):v(0,a),mode]);
            case 'get_linearVelocity':case 'get_velocity':return planar(b.velocity);
            case 'set_linearVelocity':case 'set_velocity':b.velocity=v3(a);if(!b.d2&&len(b.velocity)){b.sleeping=false;b.sleepChange=null}return;
            case 'get_angularVelocity':return b.d2?b.angular.z*deg:copy(b.angular);
            case 'set_angularVelocity':b.angular=b.d2?v(0,0,a*rad):copy(a);return;
            case 'get_linearDamping':case 'get_drag':return b.drag;
            case 'set_linearDamping':case 'set_drag':b.drag=Math.max(0,a);return;
            case 'get_angularDamping':case 'get_angularDrag':return b.angularDrag;
            case 'set_angularDamping':case 'set_angularDrag':b.angularDrag=Math.max(0,a);return;
            case 'get_constraints':return b.constraints;
            case 'set_constraints':b.constraints=a;return;
            case 'get_detectCollisions':return +(b.detect!==false);
            case 'set_detectCollisions':b.detect=!!a;return;
            case 'get_simulated':return +(b.simulated!==false);
            case 'set_simulated':b.simulated=!!a;return;
            case 'get_bodyType':return b.bodyType===undefined?+!!b.kinematic:b.bodyType;
            case 'set_bodyType':b.bodyType=a;b.kinematic=a!==0;return;
            case 'get_useGravity':return +!!b.gravity;
            case 'set_useGravity':b.gravity=+!!a;return;
            case 'get_gravityScale':return b.gravity;
            case 'set_gravityScale':b.gravity=a;return;
            case 'get_isKinematic':return +!!b.kinematic;
            case 'set_isKinematic':b.kinematic=!!a;return;
            case 'get_mass':return b.mass;
            case 'set_mass':b.mass=Math.max(.0001,a);return;
            case 'AddForce':case 'AddRelativeForce':case 'AddTorque':{
                const xyz=typeof a==='number'&&args.length>=3;
                const force=xyz?v(a,args[1],args[2]):typeof a==='number'?v(0,0,a):v3(a);
                let m=xyz?args[3]:mode;
                if(!b.d2&&b.kinematic)return;
                if(!b.d2&&!(doc.physicsVersion>=67)&&name==='AddTorque'&&(b.constraints&112)){
                    if(m===2)m=1;
                    if(m===5)m=0;
                }
                if(!b.d2&&len(force)>0){b.sleeping=false;b.sleepChange=null}
                const applied=name==='AddRelativeForce'?rotate(S.physics.pose(n,b.d2).q,force):force;
                if(!b.d2&&S.physics.world3D)return S.physics.spatial(n).force(n,applied,m,name==='AddTorque');
                if(!b.d2&&name==='AddTorque'){
                    const p=S.physics;
                    const delta=m===2||m===5?p.angular(n,force):b.inertia?p.angular(n,force,-1):scale(force,1/b.mass);
                    b.angular=add(b.angular,scale(delta,m===1||m===2?1:time.fixedDeltaTime));
                    return;
                }
                const factor=(m===1||m===2?1:time.fixedDeltaTime)/(m===2||m===5?1:b.mass);
                const k=name==='AddTorque'?'angular':'velocity';
                b[k]=add(b[k],scale(applied,factor));return;
            }
            default:throw Error('Body.'+name);
        }
    }
    // Critically damped spring, using the same time constant and overshoot
    // guard as Unity. The velocity argument is a mutable ref in C#.
    function damp(type,name,args){
        const scalar=type==='Mathf';
        const from=scalar?v(args[0]):args[0];
        const to=scalar?v(name==='SmoothDampAngle'?from.x+M.scalar('DeltaAngle',args):args[1]):args[1];
        const ref=args[2],velocity=scalar?v(S.get(ref)):S.get(ref);
        const duration=Math.max(.0001,args[3]),limit=args.length>=5?args[4]*duration:Infinity;
        const dt=args.length>=6?args[5]:time.deltaTime;
        const omega=2/duration,u=omega*dt,decay=1/(1+u+.48*u*u+.235*u*u*u);
        const delta=M.vector('Vector3','ClampMagnitude',null,[sub(from,to),limit]);
        const drift=scale(add(velocity,scale(delta,omega)),dt);
        let next=scale(sub(velocity,scale(drift,omega)),decay);
        let value=add(sub(from,delta),scale(add(delta,drift),decay));
        if(M.dot(sub(to,from),sub(value,to))>0){value=to;next=v()}
        const cast=x=>scalar?x.x:type==='Vector2'?v2(x.x,x.y):v3(x);
        S.write(ref,cast(next));return cast(value);
    }
    // Collider queries can deliberately use the pose at SyncTransforms.
    // Renderers see the current, interpolated transform and the full affine
    // matrix, including shear under a rotated, non-uniform parent.
    const rendererBoxes=new WeakMap();
    function box(center,h){
        return {center,size:scale(h,2),extents:h,min:sub(center,h),max:add(center,h)};
    }
    function rendererBox(n,local=false){
        const base=rendererEnvelope(n,local);
        return !local&&n.fx&&!n.fx.graph&&!n.fixedBox&&!n.localBox&&S.particles?
            S.particles.volume(n.fx,base):base;
    }
    function rendererEnvelope(n,local){
        if(!local&&n.fixedBox)return n.fixedBox;
        if(n.trail)S.trails.refresh(n);
        if(n.worldText)S.worldText.layout(n);
        const data=n.bounds,custom=n.localBox,c=data?.center,s=data?.size;
        let cache=rendererBoxes.get(n);
        // Mesh and sprite updates replace n.bounds. Also compare the six
        // components for streams which edit their storage in place.
        if(!cache||cache.custom!==custom||cache.h!==n.flipX||cache.v!==n.flipY||
            cache.cx!==c?.[0]||cache.cy!==c?.[1]||cache.cz!==c?.[2]||
            cache.sx!==s?.[0]||cache.sy!==s?.[1]||cache.sz!==s?.[2]){
            const center=c?v(c[0],c[1],c[2]||0):v();
            if(n.flipX)center.x=-center.x;
            if(n.flipY)center.y=-center.y;
            const half=s?v(s[0]*.5,s[1]*.5,(s[2]||0)*.5):v(.5,.5,.5);
            rendererBoxes.set(n,cache={custom,h:n.flipX,v:n.flipY,local:custom||box(center,half),
                cx:c?.[0],cy:c?.[1],cz:c?.[2],sx:s?.[0],sy:s?.[1],sz:s?.[2]});
        }
        if(local)return cache.local;
        // A skinned local AABB is in root-bone space. The renderer's
        // own localToWorldMatrix stays in GameObject space. SpriteSkin
        // and command draws have separate coordinate conventions.
        const root=n.kind==='SkinnedMeshRenderer'&&n.skin&&map[n.skin.root];
        const basis=root&&!root.dead?root:n;
        const pose=S.viewWorld(basis);
        if(cache.pose===pose&&cache.basis===basis)return cache.value;
        cache.basis=basis;
        const m=S.unityMatrix(basis,false,undefined,false),e=cache.local.extents;
        const center=M.single(add(m[3],M.transformColumn(m,cache.local.center)));
        const radius=k=>Math.fround(Math.abs(m[0][k]*e.x)+Math.abs(m[1][k]*e.y)+Math.abs(m[2][k]*e.z));
        cache.value=box(center,v(radius('x'),radius('y'),radius('z')));
        cache.pose=pose;
        return cache.value;
    }
    function bounds(n,shape) {
        const c=shape||(n.bounds?{center:vec(n.bounds.center),size:vec(n.bounds.size)}:
            n.shapes&&n.shapes[0]||{center:v(),size:v(1,1,1)});
        if(shape&&(shape.enabled===false||!active(n)))
            return {center:v(),size:v(),extents:v(),min:v(),max:v()};
        const b=S.physics.shape(n,c);
        if(c.d2){
            // Keep the hit margin out of the published planar AABB. The
            // broad phase still covers the complete rounded geometry.
            const r=c.edge||0;
            const h=v(Math.max(0,b.h.x-r),Math.max(0,b.h.y-r),0);
            const center=v(b.center.x,b.center.y,world(n).p.z);
            return {center,size:scale(h,2),extents:h,min:sub(center,h),max:add(center,h)};
        }
        return {center:b.center,size:scale(b.h,2),extents:b.h,min:b.min,max:b.max};
    }
    // Common IL dispatch paths are shared by the fast and generic calls.
    // Keep behaviour lifecycle callbacks here so inlining a setter never
    // bypasses modality, selection or activation changes.
    function enabled(type,x,a){
        const n=x.$node;
        if(n.ui&&S.layout&&x.$enabled!==!!a)S.layout.controller(x,!!a);
        if(type==='Renderer'){
            n.visible=!!a;
            if(x===n.document&&x.renderer){x.$enabled=n.visible;S.toolkit.notifyPanel(x)}
        }
        else if(x.shape&&typeof x.shape==="object"){
            if(x.shape.d2&&!a)return S.physics.disableShape(x.shape);
            if(x.shape.enabled!==!!a){
                S.physics.clearQueries();
                const actor=S.physics.attached(x);
                if(actor)actor.body.massDirty=true;
            }
            x.shape.enabled=x.$enabled=!!a;
            if(a&&x.shape.tileChanges)S.tileCollision.flush(x.$node.tilemap);
            if(x.shape.merged||x.shape.bodyPaths)S.composites?.changed(x.shape);
        }
        else if(x.$type==='ArticulationBody')S.physics.articulations.enable(x,!!a);
        else if(x.$type==='Light')n.light.enabled=x.$enabled=!!a;
        else if(x.$type==='UI.Image'||x.$type==='UI.RawImage'||x.$type==='UI.Text'||(n.label&&x.$type===n.kind)){x.$enabled=!!a;n.visible=!!a}
        else if(x.$enabled!==!!a){
            x.$enabled=!!a;
            if(n.document===x)S.toolkit.notifyPanel(x);
            if(x.$type==='Rendering.Volume')S.post.activate(x,active(n));
            if(x.$type==='UI.CanvasScaler')S.canvasSpace.scaleActive(n,active(n));
            if(x.$type==='UI.Mask'||x.$type==='UI.RectMask2D'){
                if(x.$type==='UI.Mask')n.ui.isMask=n.ui.isMasking=!!a;
                S.ui.clipping?.notify(x,x.$type==='UI.Mask');
            }
            if(n.ui?.effects?.includes(x))n.ui.effectRevision++;
            if(n.ui?.customGraphic&&n.components[n.kind]===x){n.visible=x.$enabled;n.ui.dirty=true}
            if(n.control?.derived===x)n.control.$enabled=x.$enabled;
            else if(n.control===x&&x.derived)x.derived.$enabled=x.$enabled;
            if(n.control&&(n.control===x||n.control.derived===x))S.ui.transition(n.control,true);
            if(x.sound&&S.sounds)S.sounds.enable(x,S.active(n));
            if(x===n.terrain)S.terrain.show(x);
            if(x.$type==='U2D.Animation.SpriteSkin')S.visual.bindSprite(n);
            if(!a&&S.interaction)S.interaction.deactivate(n,x);
            if((x===n.player||x===n.playerManager||n.onScreen?.includes(x)||x===n.uiModule)&&S.actions)S.actions.activate(n);
            S.activate(n,null,x);
        }
    }
    function nextItem(x){
        const receiver=x;
        if(x?.$box)x=x.value;
        if(x?.$hierarchy)return S.hierarchy.iter(x,'MoveNext');
        if(x?.$inputTrace||x?.$inputControls)return S.actions.events.iter('MoveNext',x);
        if(x?.$hostNext)return +x.$hostNext();
        if(x?.$enumerator&&x.items?.$buffer){
            // Preserve a native cursor across interface calls. A snapshot
            // would miss element edits and outlive invalidated allocations.
            if(!S.buffers.call(x.$type,'MoveNext',x,[])){delete x.current;return 0}
            x.current=S.buffers.get(x.items,x.index);
            return 1;
        }
        if(x?.$nativeSequence)return +S.reactive.advance(x);
        if(x?.$next>=0)return +S.run(x.$next,[S.receiver(receiver)]);
        if(((x.source||x.values).$version||0)!==x.version)throw S.exception('Collection was modified during enumeration','System.InvalidOperationException');
        if(++x.index>=x.values.length){delete x.current;return 0}
        x.current=S.at(x.values,x.index);
        return 1;
    }
    function currentItem(x,object=false){
        const receiver=x;
        if(x?.$box)x=x.value;
        if(x?.$hierarchy)return S.hierarchy.iter(x,'get_Current');
        if(x?.$inputTrace||x?.$inputControls)return S.actions.events.iter('get_Current',x);
        if(x?.$current>=0)return S.run(x.$current,[S.receiver(receiver)]);
        if(x?.$nativeSequence)return null;
        if(x?.$next>=0)return copy(x['<>2__current']);
        if(!Object.prototype.hasOwnProperty.call(x,'current')){
            if(x.objects||object||x.strict)throw S.exception('Enumerator is outside the collection','System.InvalidOperationException');
            return copy(x.initial??null);
        }
        const item=copy(x.current);
        if(!S.boxes||!object&&!x.objects)return item;
        return x.shape?S.boxes.toObject(item,x.shape):S.boxes.load(x.values||x.items,item);
    }
    function graphicColor(x,value){
        const n=x.$node;
        const managed=n.ui?.customGraphic||n.ui?.meshGraphic;
        const dest=managed?n.ui:n.label||n.light||n.parts[0],key=managed?'ink':'color',old=dest[key];
        if(old&&old.r===value.r&&old.g===value.g&&old.b===value.b&&old.a===value.a)return;
        dest[key]=copy(value);
        if(managed){n.ui.dirty=true;S.canvasUpdates?.dirty(x,'SetVerticesDirty')}
        if(n.ui)S.canvasUpdates?.notify(x,'SetVerticesDirty');
    }
    Object.assign(S,{isAlive,sameObject,mix:M.mix,enabled,nextItem,currentItem,graphicColor,rendererBounds:rendererBox,spatialBody});
    function perlin(x,y){
        const grid=S.doc.noise;
        const u=Math.abs(Math.fround(x)),w=Math.abs(Math.fround(y));
        const i=Math.floor(u),j=Math.floor(w),fx=u-i,fy=w-j;
        function gradient(dx,dy){
            const pair=grid.points.charCodeAt(((i+dx)&255)+(((j+dy)&255)<<8))-65;
            return (pair%3-1)*(fx-dx)+(Math.floor(pair/3)-1)*(fy-dy);
        }
        const fade=t=>t*t*t*(t*(t*6-15)+10);
        const h=fade(fx),a=M.mix(gradient(0,0),gradient(1,0),h);
        const noise=fy===0?a:M.mix(a,M.mix(gradient(0,1),gradient(1,1),h),fade(fy));
        return grid.origin+grid.gain*noise;
    }
    function writeHits(buffer,hits){
        if(!buffer)return 0;
        const count=Math.min(hits.length,buffer.length);
        for(let i=0;i<count;i++)buffer[i]=hits[i];
        return count;
    }
    function writeHit(out,hit){
        if(out)S.write(out,hit||S.zero('RaycastHit'));
        return +!!hit;
    }
    const lightKinds=['Spot','Directional','Point','Rectangle','Disc','Pyramid','Box','Tube'];
    const lightFields={spotAngle:'angle',innerSpotAngle:'inner',cullingMask:'mask',
        colorTemperature:'temperature',useColorTemperature:'useTemperature',bounceIntensity:'bounce'};
    // Some Light setters validate the complete record, whereas direct
    // scalar writes remain observable until the next validation pass.
    function validateLight(l){
        l.inner=clamp(l.inner,0,l.angle);
        l.bounce=Math.max(0,l.bounce);
        l.luxAtDistance=Math.max(0,l.luxAtDistance);
        l.shadowBias=Math.max(0,l.shadowBias);
        l.shadowNormalBias=Math.max(0,l.shadowNormalBias);
        l.shadowNearPlane=clamp(l.shadowNearPlane,Math.min(Math.fround(.1),Math.fround(Math.fround(.01)*l.range)),10);
    }
    function lightMember(name,x,args){
        const [a,b]=args;
        if(name==='GetLights'){
            const matches=[];
            for(const node of S.lamps||[]){
                const l=node.light;
                if(l?.enabled&&!node.prefab&&!node.dead&&active(node)&&l.type===lightKinds[a]&&
                    ((l.mask??-1)&(1<<b)))matches.push(node.components.Light);
            }
            return matches;
        }
        if(name==='Reset')return S.resetLight(x);
        const l=x.$node.light,key=name.slice(4),field=lightFields[key]||key;
        if(name.startsWith('get_')){
            switch(key){
            case 'color':return copy(l.color);
            case 'type':return lightKinds.indexOf(l.type);
            case 'layerShadowCullDistances':return l[field]?.slice()||Array(32).fill(0);
            case 'boundingSphereOverride':return l[field]?q(...l[field]):q(0,0,0,0);
            case 'shadowMatrixOverride':return l[field]?S.values.decode('Matrix4x4',l[field]):
                    S.values.call('Matrix4x4','get_identity',null,[]);
            case 'cookieSize2D':return v2(...(l[field]||[.5,.5]));
            case 'areaSize':return v2(...(l[field]||[1,1]));
            case 'cookie':return S.visual.texture(l.cookie);
            case 'bakingOutput':return {$type:'LightBakingOutput',$struct:true,
                probeOcclusionLightIndex:-1,occlusionMaskChannel:-1,lightmapBakeType:4,
                mixedLightingMode:2,isBaked:0,...l[field]};
            case 'dilatedRange':{
                // Only area emitters enlarge the culling volume. The
                // rectangle reaches a corner, the disc reaches its rim.
                const [w,h]=l.areaSize||[1,1];
                const size=l.type==='Rectangle'?Math.hypot(w,h):l.type==='Disc'?w:0;
                return Math.fround(l.range+.5*size);
            }
            default:return typeof l[field]==='boolean'?+l[field]:l[field];
            }
        }
        switch(key){
        case 'type':l.type=lightKinds[a]||'Point';break;
        case 'color':l.color=copy(a);break;
        case 'cookie':l.cookie=a?.id||null;break;
        case 'areaSize':case 'cookieSize2D':l[field]=[Math.max(0,a.x),Math.max(0,a.y)];validateLight(l);break;
        case 'boundingSphereOverride':l[field]=ar(a);break;
        case 'shadowMatrixOverride':
            l[field]=Array.from({length:16},(_,i)=>a['m'+(i%4)+(i>>2)]);break;
        case 'layerShadowCullDistances':
            if(a?.length!==32)throw S.exception('Specify one shadow distance per layer','System.ArgumentException');
            l[field]=a.slice();break;
        case 'bakingOutput':l[field]={...a};break;
        case 'shadowStrength':l[field]=clamp(a);break;
        case 'spotAngle':l.angle=clamp(a,1,179);validateLight(l);break;
        case 'innerSpotAngle':l.inner=a;validateLight(l);break;
        case 'shapeRadius':case 'intensity':case 'range':l[field]=Math.max(0,a);break;
        case 'enableSpotReflector':case 'useColorTemperature':case 'forceVisible':case 'useViewFrustumForShadowCasterCull':
        case 'useBoundingSphereOverride':case 'useShadowMatrixOverride':l[field]=!!a;break;
        default:l[field]=a;break;
        }
    }

    // Resolve a declaration family once per type in this player. Only the
    // family is stable. An interface call can see a different receiver,
    // a new overload or a newly loaded subsystem on every invocation.
    const routes=Object.create(null);
    function family(type){
        switch(type){
            case 'Time':return clockMember;
            case 'Pose':return poseMember;
            case 'LayerMask':return layerMember;
            case 'Unity.XR.CoreUtils.TransformExtensions':return transformExtension;
            case 'Rigidbody':return rigidMember;
            case 'System.Linq.Enumerable':return collectionMember;
            case 'Profiling.Profiler':case 'Profiling.CustomSampler':
            case 'Profiling.Sampler':case 'Profiling.Recorder':return profileMember;
        }
        if(type.startsWith('Unity.Profiling.'))return profileMember;
        if(type.startsWith('InputForUI.')||type==='UIElements.WorldSpaceInput'||type==='UIElements.PointerDeviceState'||
            type==='UIElements.PanelInputConfiguration')return panelInputMember;
        if(type.startsWith('UIElements.'))return panelMember;
        if(type.startsWith('System.Collections.')&&!type.endsWith('Exception'))return collectionMember;
        if(type.startsWith('XR.Interaction.Toolkit.Interactables.')||type.startsWith('XR.Interaction.Toolkit.Interactors.'))
            return actorMember;
        if(type.startsWith('XR.Interaction.Toolkit.')||type.startsWith('PolySpecs.XR.'))return interactionMember;
        return otherMember;
    }
    // Serialization stores the original message. The displayed value is
    // computed on demand because ActualValue may have a mutable ToString.
    function exceptionMessage(x){
        let s=x.managedMessage??x.message??'';
        if(x.objectName)s+="\nObject name: '"+x.objectName+"'.";
        if(x.paramName)s+='\nParameter name: '+x.paramName;
        if(x.actualValue!=null)s+='\nActual value was '+format(x.actualValue)+'.';
        return s;
    }
    S.exceptionMessage=exceptionMessage;
    function errorCode(type){
        switch(type){
        case 'System.ObjectDisposedException':return -2146232798;
        case 'System.ArgumentNullException':return -2147467261;
        case 'System.ArgumentOutOfRangeException':return -2146233086;
        case 'System.ArgumentException':return -2147024809;
        case 'System.SystemException':return -2146233087;
        case 'System.InvalidOperationException':return -2146233079;
        default:return -2146233088;
        }
    }
    function call(type,name,target,args,generic,param,second) {
        if(name==='ToString'&&S.frames&&target!=null){
            if(target.$type==='System.Diagnostics.StackFrame'||target.$type==='System.Diagnostics.StackTrace')
                return S.frames.stringify(target);
            if(target.managed===true&&target instanceof Error)return S.frames.format(target);
        }
        if(type==='Device.Application'||type==='Device.SystemInfo'||type==='Device.Screen')type=type.slice(7);
        if(second?.result2D)return S.queries2D.collect(type,name,target,args,second,call);
        if(type==='ColliderArray2D')return S.buffers.fixed(type,name,S.get(target),args[0],args[1]);
        const route=routes[type]||(routes[type]=family(type));
        return route(type,name,target,args,generic,param,second);
    }
    function panelInputMember(type,name,target,args,generic,param,second){
        return S.panelSpace.call(type,name,target,args,param,second);
    }
    function panelMember(type,name,target,args,generic,param,second){
        // Some panel interfaces expose both data binding and visual APIs.
        // Which member owns the operation still depends on the call site.
        if(S.panelData&&S.panelData.handles(type,name))return S.panelData.call(type,name,target,args,generic,param);
        return S.toolkit.call(type,name,target,args,generic,param,second);
    }
    function profileMember(type,name,target,args){
        return S.host.profile(type,name,target,args);
    }
    function clockMember(type,name,target,args){
        const a=args[0];
        if(name==='get_timeAsRational')return S.integerTime.read();
        if(name==='get_captureDeltaTimeRational')return S.integerTime.capture();
        if(name==='set_captureDeltaTimeRational')return S.integerTime.set(a);
        const asDouble=name.endsWith('AsDouble');if(asDouble)name=name.slice(0,-8);
        if(name==='get_realtimeSinceStartup')return asDouble?S.realtime():Math.fround(S.realtime());
        if(name==='get_renderedFrameCount')return time.frameCount;
        if(name==='get_unscaledTime'&&time.inFixedTimeStep)
            return asDouble?time.fixedUnscaledTime:Math.fround(time.fixedUnscaledTime);
        if(name==='get_captureFramerate')return time.captureDeltaTime?Math.round(1/time.captureDeltaTime):0;
        if(name==='set_captureDeltaTime'||name==='set_captureFramerate'){
            if(S.doc.mathVersion>=67||S.integerTime){
                const dt=name==='set_captureFramerate'?Math.fround(1/a):Math.fround(a);
                const ticks=Number.isFinite(dt)&&dt>0?Math.trunc(dt*141120000):0;
                if(S.integerTime)S.integerTime.regular(ticks);
                else time.captureDeltaTime=ticks/141120000;
                return;
            }
            const rate=name==='set_captureFramerate'?a:Math.round(1/a);
            const rational=name==='set_captureFramerate'||rate>0&&Math.fround(1/rate)===a;
            time.captureDeltaTime=Number.isFinite(a)&&a>0?(rational?1/rate:a):0;return;
        }
        if(name==='set_maximumDeltaTime'||name==='set_maximumParticleDeltaTime'){
            if(!Number.isFinite(a)||a<=0)throw Error('Time interval must be positive');
            time[name.slice(4)]=Math.max(a,name==='set_maximumDeltaTime'?time.fixedDeltaTime:.001);return;
        }
        if(name==='set_fixedDeltaTime'){
            if(!Number.isFinite(a)||a<=0)throw Error('fixedDeltaTime must be positive');
            time.fixedStepAssigned=true;
            time.fixedDeltaTime=S.doc.mathVersion>=67?
                Math.fround(Math.max(1,Math.trunc(Math.fround(a)*141120000))/141120000):a;
            time.maximumDeltaTime=Math.max(time.maximumDeltaTime,time.fixedDeltaTime);return;
        }
        if(name==='get_timeSinceLevelLoad'){
            const elapsed=time.time-(time.loadedAt||0);
            return asDouble?elapsed:Math.fround(elapsed);
        }
        if(name==='set_timeScale'){time.timeScale=clamp(a,0,100);return}
        const value=time[name.slice(4)];return asDouble||name==='get_frameCount'||typeof value!=='number'?value:Math.fround(value);
    }
    function poseMember(type,name,target,args){
        const a=args[0],b=args[1];
        if(name==='.ctor'){
            const value={position:copy(a),rotation:copy(b)};
            if(target?.$ref)S.write(target,value);
            return value;
        }
        const x=S.get(target);
        if(name==='ToString')return poseText(x,a);
        if(name==='Equals')return +samePose(x,a);
        if(name==='op_Equality')return +samePose(a,b);
        if(name==='op_Inequality')return +!samePose(a,b);
        if(name==='GetHashCode')return M.vector('Vector3','GetHashCode',x.position,[])^(M.quat('GetHashCode',x.rotation,[])<<1);
        if(name==='get_identity')return {position:v(),rotation:q()};
        if(name==='GetTransformedBy'){
            const parent=a.$node?world(a.$node):{p:a.position,q:a.rotation,s:v(1,1,1)};
            return {position:add(parent.p,rotate(parent.q,mul(parent.s,x.position))),rotation:product(parent.q,x.rotation)};
        }
        return rotate(x.rotation,name==='get_forward'?v(0,0,1):name==='get_up'?v(0,1):v(1));
    }
    function layerMember(type,name,target,args){
        const a=args[0],x=S.get(target);
        const index=value=>Object.prototype.hasOwnProperty.call(doc.layers||{},value)?doc.layers[value]:-1;
        switch(name){
            case 'get_value':return x;
            case 'set_value':return S.write(target,a);
            case 'op_Implicit':return a;
            case 'LayerToName':return Object.keys(doc.layers||{}).find(k=>doc.layers[k]===a)||'';
            case 'NameToLayer':return index(a);
            case 'GetMask':return a.reduce((mask,key)=>mask|(index(key)<0?0:1<<index(key)),0);
        }
        throw Error('Unsupported layer operation '+name);
    }
    function transformExtension(type,name,target,args){
        const a=args[0],b=args[1];
        const node=a.$node;
        if(name==='SetLocalPose'){node.p=copy(b.position);node.q=M.qnorm(b.rotation);return}
        if(name==='SetWorldPose'){S.move(node,b.position);S.turn(node,b.rotation);return}
        const pose=name==='GetWorldPose'?world(node):node;
        return {position:copy(pose.p),rotation:copy(pose.q)};
    }
    function rigidMember(type,name,target,args){
        const n=S.get(target).$node,a=args[0],b=args[1];
        if(name==='SweepTest'||name==='SweepTestAll'){
            const all=name==='SweepTestAll',k=all?1:2;
            const hits=S.physics.sweeps.body(n,a,args[k],args[k+1]);
            return all?hits:writeHit(b,hits[0]);
        }
        if(doc.physicsVersion>=67&&!active(n)){
            const value=inactiveBody(name,false);
            if(value!==null)return value;
        }
        return spatialBody(n,name,args);
    }
    function collectionMember(type,name,target,args,generic,param,second){
        const x=S.get(target);
        if(S.actions?.events&&x&&type.startsWith('System.Collections.')){
            if(x.$inputTrace||x.$inputControls)return S.actions.events.iter(name,x);
            if((x.$type==='InputSystem.LowLevel.InputEventTrace'||x.$type==='InputSystem.InputControlExtensions+InputEventControlCollection')&&name==='GetEnumerator')
                return S.actions.events.call(x.$type,name,x,args);
        }
        if(S.ar){
            if(type.startsWith('System.Collections.')&&
                (x?.$box?x.value:x)?.$type?.startsWith('Unity.XR.CoreUtils.Collections.ReadOnlyList')){
                const list=x.$box?x.value:x;
                return S.ar.lists.call(list.$type,name,list,args);
            }
            if(name==='GetEnumerator'&&x?.$type==='XR.ARSubsystems.XRReferenceImageLibrary'&&type.startsWith('System.Collections.'))
                return S.ar.images.call(x.$type,name,x,args);
        }
        return S.collections.call(type,name,target,args,generic,param,second);
    }
    function actorMember(type,name,target,args,generic,param,second){
        if(S.interaction)return S.interaction.call(type,name,S.get(target),args,generic);
        return otherMember(type,name,target,args,generic,param,second);
    }
    function interactionMember(type,name,target,args,generic,param,second){
        const x=S.get(target),a=args[0],b=args[1],c=args[2];
        if(S.reactive&&type.startsWith('XR.Interaction.Toolkit.Utilities.Tweenables.'))
            return S.reactive.call(type,name,x,args,target);
        if(S.ui?.raycasters&&type==='XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster'&&x?.$tracked&&
            (name==='Raycast'||/^(get|set)_(eventCamera|ignoreReversedGraphics|blockingMask|checkFor[23]DOcclusion|raycastTriggerInteraction)$/.test(name)))
            return S.ui.raycasters.call(x,name,args);
        if(type==='XR.Interaction.Toolkit.Utilities.ComponentLocatorUtility`1'){
            if(name==='SetComponentCache'){componentCache.set(generic,a);return}
            let value=componentCache.get(generic);
            if(value?.$dead||value?.$node?.dead)value=null;
            if(name==='get_componentCache')return value||null;
            if(!value)for(const item of S.nodes)if(!item.dead&&S.active(item)&&(value=component(item,generic)))break;
            componentCache.set(generic,value||null);
            S.write(a,value);return +!!value;
        }
        if(type==='XR.Interaction.Toolkit.Inputs.XRInputTrackingAggregator'&&name==='TryGetHandSubsystem'){
            const system=S.spatial?.subsystem;S.write(a,system?.running?system:null);return +!!system?.running;
        }
        if(type==='XR.Interaction.Toolkit.Inputs.InputActionPropertyExtensions'){
            const prop=S.get(a);
            if(prop?.action&&!prop.reference)S.actions.call('InputSystem.InputAction',name==='EnableDirectAction'?'Enable':'Disable',prop.action,[]);
            return;
        }
        if(S.affordances&&type.startsWith('XR.Interaction.Toolkit.AffordanceSystem.'))return S.affordances.call(type,name,x,args,param);
        if(S.readers&&type.startsWith('XR.Interaction.Toolkit.Inputs.Readers.'))return S.readers.call(type,name,x,args,generic);
        if(S.comfort&&type.startsWith('XR.Interaction.Toolkit.Locomotion.Comfort.'))return S.comfort.call(type,name,x,a);
        if(S.locomotion&&type.startsWith('XR.Interaction.Toolkit.Locomotion.'))
            return S.locomotion.call(type,name,x,args);
        if(S.interaction)return S.interaction.call(type,name,x,args,generic);
        return otherMember(type,name,target,args,generic,param,second);
    }
    function otherMember(type,name,target,args,generic,param,second){
        const x=S.get(target),n=x&&x.$node,[a,b,c]=args;
        if(type==='ArticulationBody')return S.physics.articulations.call(x,name,args);
        if(type==='ArticulationReducedSpace'||type==='ArticulationDrive'||type==='ArticulationJacobian')
            return polyArticulationMember(S,type,name,target,args);
        if(type==='TagHandle'&&name==='GetExistingTag')return {$type:type,$struct:true,m_TagIndex:tagId(a)};
        if(name==='ToString'&&(type==='TagHandle'||x?.$type==='TagHandle'))return tagName(x?.$box?x.value:x);
        if(type==='System.IFormatProvider'){
            if(!x)S.nullCall();
            if(x.$type==='System.Globalization.CultureInfo'||x.$type==='System.Globalization.NumberFormatInfo'||
                x.$type==='System.Globalization.DateTimeFormatInfo')return call(x.$type,name,x,args);
            throw S.exception('Missing IFormatProvider implementation','System.InvalidCastException');
        }
        if(type==='System.ICustomFormatter'){
            if(x==null)S.nullCall();
            throw S.exception('Missing ICustomFormatter implementation','System.InvalidCastException');
        }
        if(type==='System.IFormattable'){
            if(x==null)S.nullCall();
            const k=S.boxes.name(x),raw=x.$box?x.value:x;
            if(S.numbers.has(k))return S.numbers.format(k,raw,a,b);
            if(k==='System.DateTime'||k==='System.DateTimeOffset')return S.civil.format(raw,a,b);
            if(x.$box)return S.boxes.label(x,a,format);
            return call(k,'ToString',x,args);
        }
        if(type==='System.IConvertible'){
            if(x==null)S.nullCall();
            return S.numbers.convert(name==='ToType'?'ChangeType':name,[x,...args],'System.Object',
                name==='ToType'?'System.Object|System.Type|System.IFormatProvider':'System.Object|System.IFormatProvider');
        }
        if(type==='System.Delegate'&&name==='DynamicInvoke'){
            if(x==null)S.nullCall();
            if(!S.typeInfo)S.typeInfo=polyTypeInfo(S);
            const key=S.boxes.name(x);
            const method=S.retainedMethods(key).find(m=>m.delegate);
            if(!method)throw S.exception('No retained delegate signature '+key,'System.NotSupportedException');
            return S.typeInfo('System.Reflection.MethodBase','Invoke',method,[x,args[0]]);
        }
        if(type==='System.Delegate'&&name==='get_Method'){
            if(!x)S.nullCall();
            if(!S.typeInfo)S.typeInfo=polyTypeInfo(S);
            return S.delegateMethod(x);
        }
        if(type==='TransformHandle'||type.startsWith('TransformHandle+'))return S.hierarchy.handleCall(type,name,target,args,second);
        if(type==='System.IDisposable'&&name==='Dispose'&&S.actions?.disposable(x))return S.actions.release(x);
        if(type==='System.Char'&&name==='GetHashCode')return M.numberHash(type,x);
        if(type==='System.String'&&name==='GetHashCode'&&!args.length)return S.boxes.hash(x);
        if(type==='System.Object'&&name==='MemberwiseClone'){
            const source=S.get(x);
            if(source==null)throw S.exception('Null object','System.NullReferenceException');
            const clone=Object.create(Object.getPrototypeOf(source));
            for(const key of Object.keys(source))
                Object.defineProperty(clone,key,{value:S.val(source[key]),enumerable:true,writable:true,configurable:true});
            return clone;
        }
        if((type==='System.Object'||type==='System.ValueType')&&S.boxes){
            if(name==='ReferenceEquals')return +(a===b);
            if(name==='Equals'&&args.length===2)return a==null||b==null?+(a==null&&b==null):+S.boxes.equal(a,b);
            if(name==='Equals'&&x!=null){
                if(a==null&&!isAlive(x)&&(x.$node||x.$asset||S.matches(x,'Object')))return 1;
                return +S.boxes.equal(x,a,true);
            }
            if(x==null&&name!=='.ctor')throw S.exception('Null object','System.NullReferenceException');
            if(name==='GetType')return S.boxes.name(x);
            if(name==='GetHashCode')return S.boxes.hash(x,true);
            if(name==='ToString'&&x?.$box)return S.boxes.label(x,null,format,true);
        }
        if(S.spawn&&(type.startsWith('AsyncInstantiateOperation')||
            type==='Object'&&(name==='InstantiateAsync'||name==='Instantiate'&&second)))
            return S.spawn.call(type,name,x,args,generic,second);
        if(S.muscles&&(type==='HumanTrait'||type==='HumanPose'||type==='HumanPoseHandler'||type==='Avatar'||
            type==='HumanLimit'||type==='HumanBone'||type==='HumanDescription'))
            return S.muscles.call(type,name,target,args);
        if(type==='TextCore.LowLevel.FontEngine'||type==='Font'&&
            (name==='GetPathsToOSFonts'||name==='GetOSInstalledFontNames'))
            return S.fontEngine(name,args,param);
        if(S.textCore&&type.startsWith('TextCore.'))return S.textCore(type,name,target,args,param);
        if(doc.expressions&&type.startsWith('System.Linq.Expressions.')){
            if(!S.expressionOps)S.expressionOps=polyExpressions(S);
            return S.expressionOps(name,x,args,generic);
        }
        if(S.regex&&(type.startsWith('System.Text.RegularExpressions.')||
            type==='System.Object'&&name==='ToString'&&x?.$type?.startsWith('System.Text.RegularExpressions.')))
            return S.regex.call(type,name,x,args,param,second);
        if(S.numbers){
            if(type==='System.Threading.Thread'&&name.endsWith('Culture'))
                return S.civil.call('System.Globalization.CultureInfo',name,null,args);
            if(type==='System.Globalization.NumberFormatInfo')return S.numbers.info(name,x,args);
            if(type==='System.Convert'&&!name.includes('Base64'))return S.numbers.convert(name,args,
                name==='DefaultToType'?'System.Object':param,second);
            if((name==='Parse'||name==='TryParse'||name==='ToString'||name==='TryFormat')&&S.numbers.has(type))
                return S.numbers.call(type,name,x,args,second);
        }
        if(S.civil&&(type==='System.TimeZoneInfo'||type==='System.DateTime'||type==='System.DateTimeOffset'||type==='System.Globalization.CultureInfo'||type==='System.Globalization.TextInfo'||
            type==='System.Globalization.DateTimeFormatInfo'||type==='System.Globalization.Calendar'||type==='System.Globalization.GregorianCalendar'))
            return S.civil.call(type,name,target,args,second);
        if(type==='System.Decimal')return S.decimal.call(name,target,args,generic,param,second);
        if(type==='Unity.Jobs.LowLevel.Unsafe.JobsUtility'&&name==='get_IsExecutingJob')return +!!S.executingJob;
        if(type==='System.Runtime.CompilerServices.ConditionalWeakTable`2'){
            // Reference keys never appear in a strongly held value or list.
            // The bridge interns Type handles and JS strings as primitives.
            if(name==='.ctor'||name==='Clear'){
                const instance=name==='.ctor'?{$type:type}:x;
                if(instance==null)S.nullCall();
                instance.weakKeys=new WeakMap();
                instance.literalKeys=new Map();
                if(name==='.ctor')return instance;
                return;
            }
            if(!x)S.nullCall();
            if(a==null||name==='GetValue'&&b==null)
                throw S.exception('Missing key or callback','System.ArgumentNullException');
            const store=typeof a==='object'||typeof a==='function'?x.weakKeys:x.literalKeys;
            switch(name){
                case 'Remove':return +store.delete(a);
                case 'TryGetValue':
                    S.write(b,store.get(a)??null);
                    return +store.has(a);
                case 'GetValue':case 'GetOrCreateValue':
                    if(store.has(a))return store.get(a);
                    break;
                case 'AddOrUpdate':store.set(a,b);return;
                case 'Add':break;
                default:throw S.exception('Unsupported weak table operation','System.NotSupportedException');
            }
            const value=name==='Add'?b:name==='GetValue'?S.broadcast(b,[a]):generic();
            // Factories may re-enter the same table. The inner insertion wins.
            if(store.has(a))throw S.exception('Duplicate key','System.ArgumentException');
            store.set(a,value);
            if(name!=='Add')return value;
            return;
        }
        if(type==='System.WeakReference'||type==='System.WeakReference`1'){
            // SPECS engines with WeakRef retain no strong handle. On older
            // engines release explicitly destroyed Unity objects on access.
            const assign=(w,v)=>{
                const weak=typeof WeakRef==='function'&&v!=null&&typeof v==='object';
                w.weak=weak?new WeakRef(v):null;
                w.value=weak?null:v;
                return w;
            };
            if(name==='.ctor')return assign({$type:type,resurrect:!!b},a);
            if(name==='SetTarget'||name==='set_Target'){assign(x,a);return}
            if(name==='get_TrackResurrection')return +x.resurrect;
            const v=isAlive(x.weak?x.weak.deref():x.value);
            if(v==null)x.value=null;
            if(name==='get_Target')return v;
            if(name==='TryGetTarget')S.write(a,v);
            return +(v!=null);
        }
        if(S.scheduling&&(type.startsWith('System.Threading.')&&type!=='System.Threading.Interlocked'||
            type==='System.Environment'&&name!=='get_NewLine'||type==='System.GC'||type==='System.TimeSpan'||
            type==='System.Diagnostics.Stopwatch'||type==='System.Runtime.ExceptionServices.ExceptionDispatchInfo'||
            type==='LowLevel.PlayerLoop'||type==='LowLevel.PlayerLoopSystem'||name==='get_destroyCancellationToken'||
            name==='get_exitCancellationToken'))
            return S.scheduling.call(type,name,target,args,param,second);
        if(doc.managedText&&(type==='System.Boolean'||type==='System.Int32'||type==='System.UInt32'||type==='System.Single'||type==='System.Double')&&
            (name==='TryParse'||name==='Parse')){
            if(!S.textOps)S.textOps=polyTextOps(S,format,fmt);
            return S.textOps(type,name,x,args,param,second);
        }
        if(doc.managedText&&(type==='System.Text.StringBuilder'||x?.$type==='System.Text.StringBuilder'&&name==='ToString'||
            type==='System.String'||type==='System.Char')){
            if(!S.textOps)S.textOps=polyTextOps(S,format,fmt);
            return S.textOps(type,name,x,args,param,second,generic);
        }
        const lookupMethods=type==='System.Type'&&(name==='GetMethod'||name==='GetMethods');
        if((doc.types?.$members||lookupMethods&&doc.types?.$reflection)&&(type==='System.Activator'||type==='System.Attribute'||type.startsWith('System.Reflection.CustomAttribute')||
            type==='System.Reflection.FieldInfo'||type==='System.Reflection.PropertyInfo'||
            type==='System.Reflection.ConstructorInfo'||type==='System.Reflection.EventInfo'||type==='System.Reflection.ParameterInfo'||
            type==='System.Reflection.MethodBase'&&['GetParameters','get_CallingConvention','get_IsConstructor','get_IsAbstract','get_IsVirtual','get_IsFinal','get_IsPrivate','get_IsFamily','get_IsFamilyOrAssembly','get_IsFamilyAndAssembly','get_IsAssembly','get_IsSpecialName','get_IsHideBySig','get_Attributes'].includes(name)||
            type==='System.Reflection.MethodInfo'&&name==='get_ReturnParameter'||
            type==='System.Type'&&['GetFields','GetField','GetProperties','GetProperty','GetMethod','GetMethods','GetConstructor','GetConstructors',
                'GetEvent','GetEvents','GetMember','GetMembers'].includes(name)||
            (type==='System.Type'||type.startsWith('System.Reflection.'))&&
                !(type==='System.Reflection.Module'&&name==='get_MetadataToken')&&
                ['HasSameMetadataDefinitionAs','GetCustomAttributes','GetCustomAttributesData','get_CustomAttributes','IsDefined','get_ReflectedType','get_MetadataToken','get_MemberType'].includes(name)||
            type==='System.Reflection.MemberInfo'&&name==='get_DeclaringType'&&typeof x==='string')){
            if(!S.memberInfo)S.memberInfo=polyMemberInfo(S);
            return S.memberInfo(type,name,x,args,generic);
        }
        if(doc.types?.$reflection&&(type==='System.RuntimeTypeHandle'||type==='System.RuntimeMethodHandle'||type==='System.RuntimeFieldHandle'||type==='System.ModuleHandle'||
            type==='System.Xml.Serialization.XmlSerializer'||type.startsWith('System.Reflection.')&&!type.endsWith('Exception')||type==='System.Type'||type==='System.Nullable'||type==='System.AppDomain'||type==='Assemblies.CurrentAssemblies'||type==='System.Enum'&&name!=='HasFlag')){
            if(!S.typeInfo)S.typeInfo=polyTypeInfo(S);
            return S.typeInfo(type,name,x,args,generic);
        }
        if(type==='CullingGroup'||type==='CullingGroupEvent'||type==='BoundingSphere'){
            if(!S.culling)S.culling=polyCullingGroups(M,S);
            return S.culling.call(type,name,target,args,param);
        }
        if(S.addresses&&(type.startsWith('AddressableAssets.')||type.startsWith('ResourceManagement.AsyncOperations.')||
            type==='ResourceManagement.ResourceLocations.IResourceLocation'||
            type==='ResourceManagement.ResourceProviders.SceneInstance'||
            type.startsWith('ResourceManagement.Exceptions.AsyncOperationHandleException')))
            return S.addresses.call(type,name,target,args,generic,param,second);
        if(S.files&&(type==='TextAsset'||type==='ResourceRequest'||name==='ToString'&&x?.$type==='TextAsset'))
            return S.files.call(name,x,a);
        if(S.requests&&(type.startsWith('Networking.')||type==='WWWForm'||type==='System.Uri'||type==='System.Text.Encoding'||
            type==='System.Convert'||x?.$type==='System.Uri'&&type==='System.Object'&&(name==='ToString'||name==='Equals')))
            return S.requests.call(type,name,x,args,param,second);
        if(S.transformJobs){
            if(type==='Jobs.TransformAccessArray'||name==='Dispose'&&x?.$type==='Jobs.TransformAccessArray')
                return S.transformJobs.array(name,target,args);
            if(type==='Jobs.TransformAccess')return S.transformJobs.access(name,target,args);
        }
        if(type==='ScriptableObject'&&name==='CreateInstance'){
            const aliases=doc.types?.$assetNames;
            const key=generic||((param==='System.String'&&aliases&&Object.prototype.hasOwnProperty.call(aliases,a))?aliases[a]:a);
            if(key==='InputSystem.InputActionAsset')return S.actions.setup.asset();
            if(key==='InputSystem.InputActionReference')return S.actions.call(key,'Create',null,[null]);
            if(S.post?.assetType(key))return S.post.create(key);
            if(key==='GUISkin')return S.imgui.call('GUISkin','.ctor',null,[]);
            return S.createAsset(key);
        }
        if((type==='GameObject'||type==='Component')&&(name==='SendMessage'||name==='SendMessageUpwards'||name==='BroadcastMessage'))
            return S.send(n,name,a,second?null:b,(second?b:c)!==1);
        if(S.imgui&&(type==='Event'||type.startsWith('GUI')))return S.imgui.call(type,name,x,args);
        if(type==='System.Guid')return S.guids.call(name,target,args);
        if(type==='SubsystemManager'){
            if(name==='GetSubsystemDescriptors'||name==='GetAllSubsystemDescriptors'||name==='GetSubsystems'||name==='GetInstances')
                return findSubsystems(generic,a,name==='GetSubsystemDescriptors'||name==='GetAllSubsystemDescriptors');
            return providerCall(name,a);
        }
        if(type==='SubsystemsImplementation.SubsystemDescriptorStore')return providerCall(name,a);
        if((type==='ISubsystem'||type==='ISubsystemDescriptor'||type.startsWith('IntegratedSubsystem')||
            type.startsWith('XR.XRMeshSubsystem'))&&S.ar?.meshes?.owns(x))
            return S.ar.meshes.call(x,name,args);
        if((type==='ISubsystem'||type==='ISubsystemDescriptor'||type.startsWith('IntegratedSubsystem')||
            type.startsWith('XR.XRInputSubsystem'))&&S.xrSystems?.owns(x))
            return S.xrSystems.call(x,name,args);
        if((type==='IntegratedSubsystem'||type==='ISubsystem')&&name==='get_running'&&
            x?.$type==='XR.XRDisplaySubsystemDefault')return 0;
        if(type==='XR.XRDisplaySubsystem'&&
            (name==='TryGetDisplayRefreshRate'||name==='TryGetMotionToPhoton'||name==='TryGetCompositorGPUTimeLastFrame')){
            // Unlike XRDisplaySubsystemDefault's virtual queries, these
            // non-virtual calls validate the native handle before writing.
            throw S.exception('No native XR display handle','System.NullReferenceException');
        }
        if(providers&&(type==='ISubsystem'||type==='ISubsystemDescriptor'||type.startsWith('SubsystemsImplementation.Subsystem'))){
            if(S.spatial?.provider?.owns(x))return S.spatial.provider.call(x,name,args);
            const entry=providers[x?.$type]?.[name];
            if(entry!=null)return S.run(entry,[x,...args]);
        }
        if(S.ar){
            if(x?.subsystemDescriptor&&x.manager&&
                (type==='ISubsystem'||type.startsWith('SubsystemsImplementation.SubsystemWithProvider')))
                return S.ar.service(x,name,args);
            if(x?.id&&x.$type?.startsWith('XR.ARSubsystems.')){
                if(name==='get_id')return x.id;
                if(name==='Create')return S.ar.create(x);
            }
            if(type==='WebCamDevice'||type==='WebCamTexture')return S.ar.camera.call(type,name,target,args);
            if(type.startsWith('XR.ARFoundation.')||type.startsWith('XR.ARSubsystems.')||
                type.startsWith('Unity.XR.CoreUtils.Collections.ReadOnlyList')||
                type==='Unity.XR.CoreUtils.XROrigin'&&name==='get_TrackablesParent')
                return S.ar.call(type,name,target,args,generic,param);
            if(type==='System.IDisposable'&&(x?.$box?x.value:x)?.$type?.startsWith('Unity.XR.CoreUtils.Collections.ReadOnlyList')){
                const list=x.$box?x.value:x;
                return S.ar.lists.call(list.$type,name,list,args);
            }
            if(name==='ToString'&&S.ar.values.owns(x?.$type))return S.ar.values.format(x.$box?x.value:x);
        }
        if(name==='ToString'&&type==='System.Object'){
            if(S.panelData&&['Unity.Properties.PropertyPath','Unity.Properties.PropertyPathPart','UIElements.BindingId'].includes(x?.$type))
                return S.panelData.call(x.$type,name,target,args,generic,param);
            if((x?.$type==='UIElements.TextShadow'||x?.$type==='UIElements.StyleTextShadow'||x?.$type==='UIElements.AuthoringIdPath'||x?.$type==='UIElements.Length'||x?.$type==='UIElements.StyleLength'||x?.$type==='UIElements.TransformOrigin'||x?.$type==='UIElements.StyleTransformOrigin')||x?.$type==='UIElements.Angle'||x?.$type==='UIElements.UniqueStyleString')return S.toolkit.call(x.$type,name,target,args,generic,param);
        }
        if(name==='ToString'&&x?.$type==='Hash128'&&S.hashes)return S.hashes.text(x.$box?x.value:x);
        if(name==='ToString'&&x?.$type==='System.Guid')return S.guids.format(x,a);
        if(name==='ToString'&&/^(?:Vector[234]|Quaternion|Color(?:32)?)$/.test(type))
            return tupleText(x,a,type);
        if(type==='Ray'||type==='Ray2D')return rayCall(type,name,target,args);
        if(type==='CharacterController')return S.characters.call(x,name,a);
        if(type==='ControllerColliderHit')return copy(x[name.slice(4)]);
        if(type==='JsonUtility'||type==='System.IO.File'||type==='System.IO.Path')return S.storage.call(type,name,args,generic);
        if(type==='Microphone')return S.sounds.microphone.call(name,args);
        if(type==='Application'&&name==='HasUserAuthorization')return S.mediaAccess.has(a);
        if(type==='Application'&&name==='RequestUserAuthorization')return S.mediaAccess.request(a);
        if(type==='Application'&&name==='get_persistentDataPath')return S.storage.root;
        if(type==='System.Enum'&&name==='HasFlag'){
            if(a==null)throw S.exception('Flag is required','System.ArgumentNullException');
            if(x?.$box&&a?.$box&&x.$type!==a.$type)
                throw S.exception('Flags must have the same enum type','System.ArgumentException');
            const value=x?.$box?x.value:x,flag=a?.$box?a.value:a;
            if(value?.$i64||flag?.$i64||Math.abs(value)>2147483647||Math.abs(flag)>2147483647)
                return S.i64?+(S.i64.compare(S.i64.op('and',value,flag),flag)===0):+((value&flag)===(flag|0));
            return +((value&flag)===(flag|0));
        }
        if(type==='SortingLayer')return S.sorting.lookup(name,x,a);
        if(type==='Rendering.SortingGroup'&&name==='UpdateAllSortingGroups')return S.sorting.update();
        if((type==='Rendering.SortingGroup'||type==='Renderer')&&name.includes('_sortingLayer'))return S.sorting.layer(name,x,a);
        if(type==='System.Type'&&(name==='op_Equality'||name==='op_Inequality'))return +(name==='op_Equality'?a===b:a!==b);
        if((name==='Equals'||name==='CompareTo'||name==='GetHashCode')&&
            /^System\.(?:[SU]?Byte|U?Int(?:16|32|64)|Single|Double|Boolean)$/.test(type)){
            if(name==='GetHashCode')return M.numberHash(type,x);
            if(param==='System.Object'&&(!a?.$box||a.$type!==type)){
                if(name==='Equals')return 0;
                if(a==null)return 1;
                throw S.exception('The argument type must be '+type,'System.ArgumentException');
            }
            const cmp=M.numberCompare(type,x,a?.$box?a.value:a,S.i64);
            return name==='Equals'?+(cmp===0):cmp;
        }
        if((type==='System.Single'||type==='System.Double')&&name.startsWith('Is')){
            if(name==='IsNaN')return +Number.isNaN(a);
            if(name==='IsFinite')return +Number.isFinite(a);
            if(name==='IsInfinity')return +(Math.abs(a)===Infinity);
            return +(a===(name==='IsPositiveInfinity'?Infinity:-Infinity));
        }
        if(S.reactive&&(type.startsWith('Unity.XR.CoreUtils.Bindings.')||type.startsWith('Unity.Mathematics.float')))
            return S.reactive.call(type,name,x,args,target);
        if(S.fabric&&(type==='Cloth'||type==='ClothSphereColliderPair'||
            type==='Physics'&&Object.prototype.hasOwnProperty.call(S.fabric.physics,name.slice(4))))
            return S.fabric.call(type,name,x,args,target);
        if(S.nav?.handles(type))return S.nav.call(type,name,x,args,target);
        if(S.directors?.handles(type))return S.directors.call(type,name,x,args,generic,target);
        if(S.playables?.handles(type))return S.playables.call(type,name,x,args,generic,param);
        if(S.propertyBindings?.handles(type))return S.propertyBindings.call(type,name,x,args);
        if(S.animationJobs?.handles(type))return S.animationJobs.call(type,name,x,args,param);
        if(type.startsWith('Animations.'))return S.constraints.call(type,name,x,args);
        if(type==='Light'&&!name.includes('CommandBuffer')&&name!=='get_commandBufferCount')return lightMember(name,x,args);
        if(S.shaderKeys){
            if(S.shaderKeys.handles(type))return S.shaderKeys.call(type,name,target,args);
            if((type==='Shader'||type==='Material'||type==='ComputeShader')&&S.shaderKeys.typed(name,a))
                return S.shaderKeys.select(type,name,x,args);
        }
        if(S.post&&type.startsWith('Rendering.')&&S.post.handles(type))
            return S.post.call(type,name,x,args,generic,param);
        if(type==='Rendering.RenderPipeline'||type==='Rendering.RenderPipeline+StandardRequest'||
            type==='Rendering.Universal.UniversalRenderPipeline+SingleCameraRequest'||
            type==='Rendering.Universal.UniversalRenderPipeline'&&name==='RenderSingleCamera')
            return S.targets.request(type,name,a,b);
        if(type==='Rendering.Universal.UniversalRenderPipelineAsset'&&(name==='GetRenderer'||name==='get_scriptableRenderer'))
            return S.features.byIndex(name==='GetRenderer'?a:-1);
        if(S.features&&type.startsWith('Rendering.')&&S.features.handles(type))
            return S.features.call(type,name,target,args,generic,param,second);
        if(type==='Rendering.Universal.CameraExtensions'||type==='Rendering.Universal.UniversalAdditionalCameraData')
            return S.cameras.extension(name,n,args);
        if(type==='Rendering.Universal.PixelPerfectCamera')return S.cameras.gridCall(n,name,a);
        if(type==='Rendering.Universal.Light2D')return S.light2D.call(name,x,a);
        if(type==='Rendering.Universal.ShadowCaster2D')return S.shadow2D.call(name,x,a);
        if(type.startsWith('Unity.Cinemachine.'))return S.cinema.call(type,name,x,args);
        if(type.startsWith('U2D.IK.'))return S.ik.call(type,name,x,args);
        if(type.startsWith('Tilemaps.'))return S.tiles.call(type,name,x,args,generic);
        if(type==='GridLayout'||type==='Grid')return S.grid.call(type,name,x,args);
        if(type==='UnityEditor.AssetDatabase'&&name==='GetAssetPath'){
            if(a?.$type!=='UnityEditor.SceneAsset')throw S.exception('Only bundled SceneAsset paths are available in the Lens');
            return a.path;
        }
        if(type==='Application'&&name==='get_isLoadingLevel'&&!S.scenes)return 0;
        if(S.scenes&&(type==='Application'&&(name==='CanStreamedLevelBeLoaded'||name==='get_isLoadingLevel')||
            type.startsWith('SceneManagement.')||type==='Unity.Loading.LoadableSceneId'||type==='UnityEditor.SceneManagement.EditorSceneManager'||
            type==='AsyncOperation'||type==='Object'&&name==='DontDestroyOnLoad'||type==='GameObject'&&name==='get_scene'))
            return S.scenes.call(type,name,target,args,identity);
        if(type==='WaitForSecondsRealtime'){
            if(name==='.ctor')return {waitTime:a};
            if(name==='get_waitTime')return x.waitTime;
            x.waitTime=a;return;
        }
        if(type==='System.UInt32'){
            const n=x>>>0;
            if(name==='ToString'){
                if(typeof a==='string'&&/^[xX]\d*$/.test(a)){
                    const str=n.toString(16).padStart(Math.min(99,Number(a.slice(1))||0),'0');
                    return a[0]==='X'?str.toUpperCase():str;
                }
                return format(n,a);
            }

        }
        if(type==='System.Int64'||type==='System.UInt64'){
            const u=type==='System.UInt64';
            if(name==='ToString')return S.i64.string(x,u,a);

        }
        if(S.localization&&type.startsWith('Unity.Localization.'))return S.localization.call(type,name,target,args,generic);
        if(S.panelData&&S.panelData.handles(type,name))return S.panelData.call(type,name,target,args,generic,param);
        if(type.startsWith('Pool.'))return S.collections.pool(type,name,x,args,generic);
        if(type==='Camera+GateFitParameters')return S.cameras.gate(name,target,args);
        if(type==='Rendering.SphericalHarmonicsL2')return S.harmonics.call(name,target,args);
        if(type==='LightProbes'||type==='LightmapSettings'&&name.endsWith('_lightProbes'))
            return S.lightProbes.call(name,x,args,param);
        if(type==='LightmapSettings'||type==='LightmapData')return S.lightmaps.call(type,name,x,a);
        if(type==='Skybox'){
            if(name==='get_material')return S.harmonics.material(x);
            x.material=a;return;
        }
        if(type==='DynamicGI'&&name==='UpdateEnvironment')return S.harmonics.refresh();
        if(type==='RenderSettings'&&!name.includes('_fog'))
            return S.probes?S.probes.setting(name,a):S.harmonics.setting(name,a);
        if(S.values?.has(type))return S.values.call(type,name,target,args,param);
        if(type==='System.Threading.Interlocked'){
            // Managed scripts execute on the scene thread. Capture the prior
            // value before mutating the exact address supplied by ld(fld|loc)a.
            const before=S.get(a)??null,wide=param==='System.Int64';
            if(name==='Read')return before;
            if(name==='CompareExchange'||name==='Exchange'){
                if(name==='Exchange'||(wide?S.i64.compare(before,c)===0:before===c))S.write(a,b);
                return before;
            }
            const delta=name==='Add'?b:name==='Increment'?1:-1;
            const value=wide?S.i64.op('add',before,delta):(before+delta)|0;
            S.write(a,value);return value;
        }
        if(type==='System.Nullable`1'){
            if(name==='get_HasValue')return +(x!=null);
            if(name==='GetValueOrDefault')return copy(x??a??generic);
            if(name==='get_Value'||name==='op_Explicit'){
                const value=name==='get_Value'?x:a;
                if(value==null)throw S.exception('Nullable object must have a value.');
                return copy(value);
            }
            if(target?.$ref)S.write(target,a);
            return copy(a);
        }
        if(type==='System.Tuple'||type.startsWith('System.Tuple'+String.fromCharCode(96))){
            if(name==='Create'||name==='.ctor'){
                const tuple={$type:'System.Tuple'+String.fromCharCode(96)+args.length};
                for(let i=0;i<args.length;i++)tuple['Item'+(i+1)]=copy(args[i]);
                return tuple;
            }
            if(name.startsWith('get_Item'))return copy(x[name.slice(4)]);
            if(name==='get_Rest')return x.Item8;
            if(name==='ToString')return '('+Object.keys(x).filter(k=>k.startsWith('Item')).map(k=>format(x[k])).join(', ')+')';
            if(name==='Equals')return +(x.$type===a?.$type&&Object.keys(x).every(k=>x[k]===a[k]));
        }
        if(type.startsWith('System.ValueTuple`')){
            const value={$type:type,$struct:true};
            for(let i=0;i<args.length;i++)value['Item'+(i+1)]=copy(args[i]);
            if(target?.$ref)S.write(target,value);
            return value;
        }
        if(type==='UnityException'||type.endsWith('Exception')&&(type.startsWith('System.')||S.doc.types?.$bases?.[type]?.includes('System.Exception'))){
            if(name==='.ctor'){
                const actual=x?.$type||type;
                const detailed=generic==='detail'||generic==='inner';
                let message=typeof a==='string'?a:null,inner=b instanceof Error?b:null;
                let objectName=null,paramName=null,actualValue=null;
                if(detailed){
                    if(generic==='inner')inner=args[args.length-1];
                    if(type==='System.ArgumentException'){
                        if(!args.length)message='Value does not fall within the expected range.';
                        if(args.length>=3||args.length===2&&generic!=='inner')paramName=b;
                    }else if(generic!=='inner'){
                        if(type==='System.ObjectDisposedException')objectName=a;
                        else paramName=a;
                        if(args.length===3)actualValue=b;
                        message=args.length>1?args[args.length-1]:
                            type==='System.ObjectDisposedException'?'Cannot access a disposed object.':
                            type==='System.ArgumentNullException'?'Value cannot be null.':
                            'Specified argument was out of the range of valid values.';
                    }
                }
                const text=message??"Exception of type '"+actual+"' was thrown.";
                const e=x instanceof Error?x:S.exception(text,actual);
                e.message=text;e.inner=inner;
                if(detailed)Object.assign(e,{objectName,paramName,actualValue,rawMessage:message,hResult:errorCode(type),detailType:type});
                e.token=args.find(q=>q?.$type==='System.Threading.CancellationToken');
                return e;
            }
            if(name==='GetType')return x.$type;
            if(name==='deserialize'){
                if(!a)throw S.exception('Expected a serialization record','System.ArgumentNullException');
                const [str,num,obj]=generic,read=k=>S.run(str,[a,k]);
                const string=read('Message'),e=x??S.exception(string,type);
                e.serialClass=read('ClassName');
                e.managedMessage=e.message=string??"Exception of type '"+e.serialClass+"' was thrown.";
                e.inner=S.run(obj,[a,'InnerException',S.boxes.typeObject('System.Exception')]);
                e.rawMessage=string;
                if(type==='System.ObjectDisposedException')e.objectName=read('ObjectName');
                if(type.startsWith('System.Argument'))e.paramName=read('ParamName');
                if(type==='System.ArgumentOutOfRangeException')e.actualValue=S.run(obj,[a,'ActualValue',S.boxes.typeObject('System.Object')]);
                e.detailType=type;
                e.helpLink=read('HelpURL');e.managedTrace=read('StackTraceString');
                e.remoteTrace=read('RemoteStackTraceString');e.remoteIndex=S.run(num,[a,'RemoteStackIndex']);
                e.source=read('Source');e.hResult=S.run(num,[a,'HResult']);
                if(!e.serialClass||!e.hResult)throw S.exception('Missing exception information','System.Runtime.Serialization.SerializationException');
                try{e.data=S.run(obj,[a,'Data',S.boxes.typeObject('System.Collections.IDictionary')])}
                catch(err){if(err.$type!=='System.Runtime.Serialization.SerializationException')throw err}
                return e;
            }
            if(name==='get_ObjectName')return x.objectName??'';
            if(name==='get_ParamName')return x.paramName??null;
            if(name==='get_ActualValue')return x.actualValue??null;
            if(name==='get_HResult'||name==='get_ErrorCode')return x.hResult??errorCode(x.$type);
            if(name==='set_HResult'){x.hResult=a;return}
            if(name==='set_HelpLink'){x.helpLink=a;return}
            if(name==='get_HelpLink')return x.helpLink??null;
            if(name==='set_Source'){x.source=a;return}
            if(name==='GetObjectData'){
                if(a==null)throw S.exception('Expected a serialization record','System.ArgumentNullException');
                const add=(k,v,t='System.String')=>S.run(generic,[a,k,v,S.boxes.typeObject(t)]);
                const number=(k,v)=>add(k,S.boxes.wrap('System.Int32',v),'System.Int32');
                add('ClassName',x.$type);
                add('Message','rawMessage' in x?x.rawMessage:x.managedMessage??x.message);
                add('Data',x.data??null,'System.Collections.IDictionary');
                add('InnerException',x.inner??null,'System.Exception');
                add('HelpURL',x.helpLink??null);
                add('StackTraceString',S.frames?.stackText(x)??x.managedTrace??null);
                add('RemoteStackTraceString',x.remoteTrace??null);
                number('RemoteStackIndex',x.remoteIndex??0);
                add('ExceptionMethod',null,'System.Object');
                number('HResult',x.hResult??errorCode(x.$type));
                add('Source',x.source??null);
                const detail=x.detailType??x.$type;
                if(detail==='System.ObjectDisposedException')add('ObjectName',x.objectName??'');
                if(detail.startsWith('System.Argument'))add('ParamName',x.paramName??null);
                if(detail==='System.ArgumentOutOfRangeException')add('ActualValue',x.actualValue??null,'System.Object');
                return;
            }
            if(name==='get_Message')return exceptionMessage(x);
            if(name==='get_InnerException')return x.inner??null;
            if(name==='get_StackTrace')return S.frames?S.frames.stackText(x):x.managedTrace??null;
            if(name==='get_TargetSite')return S.frames?.target(x)??x.site??null;
            if(name==='get_Source')return x.source??null;
            if(name==='get_CancellationToken')return x.token??S.zero('System.Threading.CancellationToken');
            if(name==='GetBaseException'){let p=x;while(p.inner)p=p.inner;return p}
            if(name==='ToString')return x.$type+': '+exceptionMessage(x)+(x.stack?'\n'+x.stack:'');
        }
        if(type==='System.Object'&&name==='GetType'){
            if(x==null)throw S.exception('Null reference at GetType','System.NullReferenceException');
            return x.$type||({string:'System.String',boolean:'System.Boolean',number:'System.Double'})[typeof x]||'System.Object';
        }
        if(name==='SmoothDamp'||name==='SmoothDampAngle')return damp(type,name,args);
        if(type==='PolySpecs.PolyVolume'&&name==='Recenter'){if(S.adapter.send)S.adapter.send('polyspecs.recenter','');return}
        if(type==='GameObject'&&name==='get_scene')return {$type:'SceneManagement.Scene',valid:!!(n&&!n.dead&&!n.prefab)};
        if(type==='SceneManagement.Scene'){
            const valid=!!x?.valid;
            if(name==='get_name')return valid?doc.name:'';
            return +valid;
        }
        if(S.spatial?.provider&&(x?.$type==='XR.Hands.XRHandSubsystem'||x?.$type==='XR.Hands.XRHandSubsystemDescriptor')&&
           (type.startsWith('SubsystemsImplementation.Subsystem')||type==='ISubsystemDescriptor'||type==='ISubsystem'))
            return S.spatial.provider.call(x,name,args);
        if(type==='SubsystemsImplementation.SubsystemWithProvider'||type==='ISubsystem'){
            if(name==='get_running')return +!!x?.running;
            if(S.spatial&&x===S.spatial.subsystem&&(name==='Start'||name==='Stop'))return S.spatial.setRunning(name==='Start');
        }
        if(type==='AnimationClip'&&S.clipPlayer?.edits&&(name==='.ctor'||name==='SetCurve'||name==='EnsureQuaternionContinuity'||
           name==='ClearCurves'||name==='set_legacy'||name==='set_frameRate'||name==='set_wrapMode'||name.endsWith('_localBounds')))
            return S.clipPlayer.edits.clipCall(name,x,args);
        if(S.clipPlayer&&(type==='AvatarMask'||type==='AnimatorOverrideController'||type==='Animator'&&name==='set_runtimeAnimatorController'||
           type==='AnimationClip'&&name==='SampleAnimation'||type==='RuntimeAnimatorController'&&x?.$type==='AnimatorOverrideController'))
            return S.clipPlayer.call(type,name,x,args);
        if(S.animation&&(type==='AnimationEvent'||type==='AnimationEventInfo'||type==='Animator'||type==='AnimatorClipInfo'||type==='AnimatorControllerParameter'||type==='Animation'||type==='AnimationState'||type==='AnimatorTransitionInfo'||type==='AnimatorStateInfo'||type==='AnimationClip'||type==='Motion'||type==='RuntimeAnimatorController'))
            return S.animation.call(type,name,x,args,generic);
        if(S.terrain&&(type==='TreePrototype'||type==='DetailPrototype'||type==='TerrainCallbacks'||type==='TerrainData'||type==='Terrain'||type==='TerrainLayer'||type==='TerrainCollider'&&
            name.endsWith('_terrainData')))return S.terrain.call(type,name,x,args);
        if(type==='TrailRenderer')return S.trails.call(n,name,args);
        if(type==='LineRenderer')return S.lines.call(n,name,args);
        if(type==='System.IDisposable'&&x?.$type==='VFX.VFXSpawnerState')type=x.$type;
        if(type==='VFX.VisualEffect'||type==='VFX.VisualEffectAsset'||type==='VFX.VFXManager'||type==='VFX.VFXSpawnerState')
            return S.graphs.call(type,name,x,args);
        if(type==='ParticleSystemRenderer')return S.particleApi.renderer(n,name,args);
        if(type==='ParticlePhysicsExtensions')return name.includes('TriggerParticles')?
            S.particles.triggers.transfer(name,args):S.particles.contacts.read(name,args);
        if(type==='ParticleCollisionEvent')return copy(x[name.slice(4)]);
        if(type.startsWith('U2D.Animation.Sprite')&&type!=='U2D.Animation.SpriteSkin')return S.libraries.call(type,name,x,args);
        if(type==='U2D.Animation.SpriteSkin'){
            const rig=n.spriteRig;
            if(name==='get_boneTransforms')return rig.bones.map(id=>component(map[id],'Transform'));
            if(name==='get_rootBone')return component(map[rig.root],'Transform');
            if(name==='get_autoRebind')return +!!rig.auto;
            if(name==='set_autoRebind'){rig.auto=!!a;S.visual.bindSprite(n);return}
        }
        if(type==='Mesh+MeshDataArray'||type==='Mesh+MeshData')return S.meshData.call(type,name,x,args,second);
        if(type==='MeshLodRange'||type==='Mesh+LodSelectionCurve')return S.meshData.descriptor(type,name,target,args);
        if(type==='CombineInstance')return S.meshes.assembly.instance(name,target,args);
        if(type==='Rendering.VertexAttributeDescriptor'||type==='Rendering.SubMeshDescriptor')
            return S.meshes.buffers.descriptor(type,name,target,args);
        if(type==='MeshRenderer'){
            if(name==='get_subMeshStartIndex')return n.raw.subMeshStart||0;
            if(name==='GetShaderUserValue')return n.shaderUser??n.raw.shaderUser??0;
            if(name==='SetShaderUserValue'){n.shaderUser=a>>>0;return}
        }
        if(type==='MeshFilter'||type==='MeshRenderer'&&name.endsWith('_additionalVertexStreams'))return S.meshes.call(type,name,x,args);
        if(type==='BlendShapeBufferRange')return x[name.slice(4)]??0;
        if(type==='BoneWeight1')return S.meshes.skins.one(name,x,args);
        if(type==='Mesh'){
            switch(name){
                case 'get_vertexCount':return x.vertexCount;
                case 'SetBindposes':case 'SetBoneWeights':
                case 'set_bindposes':case 'set_boneWeights':case 'AddBlendShapeFrame':case 'ClearBlendShapes':
                    return S.meshes.skins.edit(x,name,args);
                case 'get_skinWeightBufferLayout':case 'GetBoneWeightBuffer':
                case 'GetBlendShapeBuffer':case 'GetBlendShapeBufferRange':
                case 'GetAllBoneWeights':case 'GetBonesPerVertex':
                case 'get_bindposeCount':case 'get_bindposes':case 'GetBindposes':
                case 'get_boneWeights':case 'GetBoneWeights':case 'GetBlendShapeFrameVertices':
                    return S.meshes.skins.mesh(name,x,args);
                case 'get_blendShapeCount':return x.names.length;
                case 'GetBlendShapeName':return x.names[a]||'';
                case 'GetBlendShapeIndex':return x.names.indexOf(a);
                case 'GetBlendShapeFrameCount':return x.frames[a]?.length||0;
                case 'GetBlendShapeFrameWeight':return x.frames[a]?.[b]||0;
                default:return S.meshes.call(type,name,x,args,second);
            }
        }
        if(type==='SkinnedMeshRenderer'){
            if(name==='get_sharedMesh')return S.meshes?.skins?S.meshes.skins.shared(n):n.morph?.mesh||n.meshInfo||null;
            if(name==='GetVertexBuffer'||name==='GetPreviousVertexBuffer')
                return S.meshes.skins.vertexBuffer(n,name==='GetPreviousVertexBuffer');
            if(name==='get_vertexBufferTarget')return n.skinTarget??n.raw.skinTarget??1;
            if(name==='set_vertexBufferTarget'){n.skinTarget=a|0;return}
            if(name==='get_skinnedMotionVectors')return +(n.skinMotion??n.raw.skinMotion??true);
            if(name==='set_skinnedMotionVectors'){n.skinMotion=!!a;return}
            if(name==='get_forceMatrixRecalculationPerRender')return +(n.skinForce??n.raw.skinForce??false);
            if(name==='set_forceMatrixRecalculationPerRender'){n.skinForce=!!a;return}
            if(name==='GetShaderUserValue')return n.shaderUser??n.raw.shaderUser??0;
            if(name==='SetShaderUserValue'){n.shaderUser=a>>>0;return}
            if(name==='get_quality')return n.quality??n.raw.skinQuality??0;
            if(name==='get_updateWhenOffscreen')return +!!(n.updateOffscreen??n.raw.updateOffscreen);
            if(name==='set_updateWhenOffscreen'){n.updateOffscreen=!!a;return}
            if(name==='set_rootBone'){
                const id=a?.$node?.id||0;
                n.skin=n.skin?.optimized?{...n.skin,publicRoot:id,root:id||n.skin.originalRoot}:
                    {...n.skin,bones:n.skin?.bones||[],root:id};
                return;
            }
            if(name==='set_quality'||name==='set_bones'||name==='set_sharedMesh')return S.meshes.skins.change(n,name,a);
            if(name==='BakeMesh')return S.meshes.skins.bake(n,a,!!b,rendererBox(n,true));
            if(name==='GetBlendShapeWeight')return n.morph?.weights[a]||0;
            if(name==='SetBlendShapeWeight'){
                if(S.morphs)return S.morphs.set(n,a,b);
                if(n.morph&&Number.isInteger(a)&&a>=0&&a<n.morph.weights.length&&Number.isFinite(b)&&n.morph.weights[a]!==b){
                    n.morph.weights[a]=b;n.morph.version++;
                }
                return;
            }
            if(name==='get_bones')return n.skin&&!n.skin.optimized?n.skin.bones.map(id=>component(map[id],'Transform')):[];
            if(name==='get_rootBone')return n.skin?component(map[n.skin.optimized?n.skin.publicRoot:n.skin.root],'Transform'):null;
        }
        if(type==='Renderer'&&(name.endsWith('ProbeUsage')||name.endsWith('_shadowCastingMode')||
           name.endsWith('_allowOcclusionWhenDynamic')||name.endsWith('_receiveShadows'))){
            const flags=n.renderFlags||(n.renderFlags=n.raw.renderFlags?.slice()||[1,true,true,1,1]);
            const key=['shadowCastingMode','receiveShadows','allowOcclusionWhenDynamic','lightProbeUsage','reflectionProbeUsage'].indexOf(name.slice(4));
            if(name.startsWith('get_'))return +flags[key];
            flags[key]=key===1||key===2?!!a:a;
            return;
        }
        if(type==='Renderer')switch(name){
            case 'get_LODGroup':case 'get_lodGroupMask':case 'get_isLOD0':{
                // A disabled group retains its authored list, while the
                // individual renderers are ungrouped until it is active.
                const g=n.levelOwner,owner=g?.$enabled&&S.active(g.$node)?g:null;
                if(name==='get_LODGroup')return owner;
                const mask=owner?.links.get(n)??0;
                return name==='get_lodGroupMask'?mask:+(!owner||!!(mask&1));
            }
            case 'get_forceRenderingOff':return +!!n.forceRenderingOff;
            case 'set_forceRenderingOff':n.forceRenderingOff=!!a;return;
            case 'get_staticShadowCaster':return +!!n.staticShadowCaster;
            case 'set_staticShadowCaster':n.staticShadowCaster=!!a;return;
            case 'get_forceMeshLod':return n.forceMeshLod??-1;
            case 'get_motionVectorGenerationMode':return n.motionVectorGenerationMode??1;
            case 'get_rendererPriority':case 'get_meshLodSelectionBias':return n[name.slice(4)]??0;
            case 'set_forceMeshLod':case 'set_motionVectorGenerationMode':
            case 'set_rendererPriority':case 'set_meshLodSelectionBias':n[name.slice(4)]=a;return;
            case 'get_lightProbeProxyVolumeOverride':{
                const target=S.map[n.probeOverride];
                return target&&!target.dead?component(target,'GameObject'):null;
            }
            case 'set_lightProbeProxyVolumeOverride':n.probeOverride=a?.$node?.id||0;return;
            case 'get_probeAnchor':{
                const target=n.probeAnchor===undefined?S.map[n.raw.probeAnchor]:n.probeAnchor;
                return target&&!target.dead?component(target,'Transform'):null;
            }
            case 'set_probeAnchor':n.probeAnchor=a?.$node||null;return;
            case 'get_lightmapIndex':return S.lightmaps?.index(n)??n.lightmapIndex??n.raw.lightmapIndex??-1;
            case 'get_realtimeLightmapIndex':return n.realtimeLightmapIndex??n.raw.realtimeLightmapIndex??-1;
            case 'set_lightmapIndex':case 'set_realtimeLightmapIndex':{
                n[name.slice(4)]=a>=0&&a<65535?a:-1;
                return;
            }
            case 'get_lightmapScaleOffset':return q(...(n.lightmapST||n.raw.lightmapST||[1,1,0,0]));
            case 'set_lightmapScaleOffset':n.lightmapST=[a.x,a.y,a.z,a.w];return;
            case 'get_realtimeLightmapScaleOffset':return q(...(n.realLightmapST||n.raw.realLightmapST||[1,1,0,0]));
            case 'set_realtimeLightmapScaleOffset':n.realLightmapST=[a.x,a.y,a.z,a.w];return;
            // Internal culling and lighting share an immutable snapshot.
            // C# receives a separate value and can mutate its copy freely.
            case 'get_localBounds':return copy(rendererBox(n,true));
            case 'set_localBounds':n.localBox=copy(a);return;
            case 'ResetLocalBounds':n.localBox=null;return;
            case 'get_bounds':return copy(rendererBox(n));
            case 'set_bounds':n.fixedBox=copy(a);return;
            case 'ResetBounds':n.fixedBox=null;return;
            case 'get_localToWorldMatrix':case 'get_worldToLocalMatrix':return transform(n,name,args,second);
            case 'get_isPartOfStaticBatch':return +!!n.raw?.staticBatch;
            case 'get_renderingLayerMask':return n.renderingLayerMask??1;
            case 'set_renderingLayerMask':n.renderingLayerMask=a>>>0;return;
        }
        // Lens has no public graphics-queue fence. Returning a null native
        // handle selects the actual player's unsupported-platform path. The
        // managed getter throws for a missing capability, even after Execute.
        if(type==='Graphics'&&name==='CreateGPUFenceImpl')return 0;
        if(type==='Rendering.GraphicsFence'||type==='Graphics'&&name==='WaitOnGPUFenceImpl')
            throw S.exception('Native graphics fences are unavailable','System.NotSupportedException');
        if(type==='Rendering.CommandBufferPool'||type==='Rendering.RenderPipelineManager'||type==='Rendering.ScriptableRenderContext'||
            type==='Rendering.CommandBuffer'||type==='Rendering.RenderTargetIdentifier'||type==='RenderParams'||type==='SpriteParams'||
            type==='Graphics'&&(name.startsWith('ExecuteCommandBuffer')||name.startsWith('Draw')||name.startsWith('RenderPrimitives')||name==='RenderMeshIndirect'||name==='RenderMeshPrimitives'||name==='RenderMesh'||name==='RenderMeshInstanced'||name==='RenderSprite'||name==='RenderSpriteInstanced')||
            type==='Material'&&name==='SetPass'||(type==='Camera'||type==='Light')&&(name.includes('CommandBuffer')||name==='get_commandBufferCount'))
            return S.commands.call(type,name,target,args,param,generic,second);
        if(type==='Rendering.AsyncGPUReadback'||type==='Rendering.AsyncGPUReadbackRequest')
            return S.readbacks.call(name,x,args,second);
        if(type==='Graphics'&&name==='CopyBuffer')return S.compute.storage.copyBuffer(a,b);
        if(type==='ComputeBuffer'||type==='GraphicsBuffer'||type==='GraphicsBufferHandle')
            return S.compute.storage.call(type,name,x,args,second);
        if(type==='ComputeShader')return S.compute.shader(name,x,args);
        if(type==='CustomRenderTexture'||type==='CustomRenderTextureManager')
            return S.customTextures.call(type,name,x,args,generic);
        if(type==='Texture3D'||type==='Texture2DArray')return S.compute.images.call(type,name,x,args,second);
        if(S.compute&&(type==='MaterialPropertyBlock'||type==='Material'||type==='Shader')&&name.endsWith('Buffer'))
            return S.compute.property(type,name,x,args);
        if(type==='Video.VideoPlayer'||type==='Video.VideoClip')return S.video.call(type,name,x,args);
        if(type==='RenderTargetSetup'||type==='Rendering.RenderTargetBinding'||
            type==='RenderTexture'||type==='RenderTextureDescriptor'||type==='Graphics'||type==='GL'||
            type==='Camera'&&(name==='Render'||name==='RenderWithShader'||name==='SetReplacementShader'||
                name==='ResetReplacementShader'||name==='get_activeTexture'))return S.targets.call(type,name,target,args,generic);
        if(type==='System.TimeSpan'){
            const units={Days:86400000,Hours:3600000,Minutes:60000,Seconds:1000,Milliseconds:1};
            if(name.startsWith('From')){
                const ms=a*units[name.slice(4)];
                if(!Number.isFinite(ms)||Math.abs(ms)>922337203685477)throw S.exception('TimeSpan overflow');
                return {$type:type,$struct:true,ms:Math.trunc(ms+(ms<0?-.5:.5))};
            }
            if(name.startsWith('get_Total'))return x.ms/units[name.slice(9)];
            const field=name.slice(4),size={Milliseconds:1000,Seconds:60,Minutes:60,Hours:24};
            const total=Math.trunc(x.ms/units[field]);
            return field==='Days'?total:total%size[field];
        }
        if(type==='ScreenCapture')return S.capture.call(name,args,second);
        if(type==='ImageConversion')return S.images.call(name,args,second);
        if(type==='MipmapLimitDescriptor'){
            if(name==='.ctor')return {$type:type,$struct:true,useMipmapLimit:!!a,groupName:b};
            return name==='get_groupName'?x?.groupName??null:+!!x?.useMipmapLimit;
        }
        if(type==='Cubemap')return S.cubes.call(name,x,args,second);
        if(type==='Camera'&&name==='RenderToCubemap')return S.cubes.capture(n,n.projection,a,b);
        if(type==='ReflectionProbe')return S.probes.call(name,n,args);
        if(type==='Renderer'&&name==='GetClosestReflectionProbes')return S.probes.closest(n,rendererBox(n),a);
        if(type==='Texture2D'){
            if(!x&&name.startsWith('get_')&&doc.builtins?.[name.slice(4)])return S.visual.texture(doc.builtins[name.slice(4)]);
            return S.pixels.call(name,x,args,generic,second);
        }
        if(type==='U2D.SpriteDataAccessExtensions'||type==='U2D.SpriteRendererDataAccessExtensions'||
            type==='U2D.SpriteBone'||type==='BoneWeight')return S.spriteStreams.call(type,name,x,args,generic);
        if(type==='U2D.SpriteAtlas')return S.spriteAssets.atlasCall(name,x,args);
        if(type==='SecondarySpriteTexture')return S.spriteAssets.secondary(name,x,args);
        if(type==='SpriteRenderer'&&(name==='GetBlendShapeWeight'||name==='SetBlendShapeWeight'))
            return S.spriteBlend.weight(n,a,b,name==='SetBlendShapeWeight');
        if(type==='SpriteRenderer'&&name.endsWith('SpriteChangeCallback'))return S.spriteAssets.observe(name,x,a);
        if(type==='SpriteMask'||type==='SpriteRenderer'&&name.endsWith('_maskInteraction'))
            return S.spriteMasks.call(n,name,x,a);
        if(type==='SpriteRenderer'&&S.slices&&(name.endsWith('_size')||name.endsWith('Mode')||name.endsWith('Threshold')))
            return S.slices.call(n,name,a);
        if(type==='Renderer'&&name==='get_isVisible')return +S.targets.isVisible(n);
        if(type==='Texture'&&(name.endsWith('_globalMipmapLimit')||name.endsWith('_anisotropicFiltering')||name.endsWith('_masterTextureLimit')))
            return S.host.quality(type,name,null,args);
        if(type==='Sprite'&&name==='Create'&&param==='Rect')return S.spriteAssets.createGeometry(args);
        if(type==='Shader'||type==='Material'||type==='MaterialPropertyBlock'||type==='Rect'||type==='Texture'||type==='Sprite'||
            type==='SpriteRenderer'&&name.endsWith('_sprite')||
            type==='Renderer'&&(name.includes('aterial')||name.includes('PropertyBlock')))
            return S.visual.call(type,name,x,args);
        if((name==='get_maxHeight'||name==='get_maxWidth')&&(type==='UI.Text'||type==='UI.Image'||
            type==='UI.InputField'||type==='UI.ScrollRect'))return Infinity;
        if(S.layout&&(type==='RectTransform'||type==='RectOffset'||type==='UI.LayoutRebuilder'||
            type.startsWith('UI.ILayout')||type==='UI.LayoutElement'||type==='UI.LayoutUtility'||type==='UI.ContentSizeFitter'||
            type==='UI.AspectRatioFitter'||type.endsWith('LayoutGroup')))return S.layout.call(type,name,x,args);
        if(S.ui?.clipping&&(
            type==='UI.Clipping'||type==='UI.MaskUtilities'||type==='UI.ClipperRegistry'||
            type==='UI.IClipper'||type==='UI.IClippable'||type==='UI.IMaskable'||
            (type==='UI.MaskableGraphic'&&(name==='SetClipRect'||name==='SetClipSoftness'||name==='Cull'||name.endsWith('_isMaskingGraphic')))||
            type==='CanvasRenderer'&&(name.endsWith('RectClipping')||name.endsWith('_clippingSoftness')||name.endsWith('_isMask')||name==='get_hasMoved')))
            return S.ui.clipping.api(type,name,x,args);
        if(type==='UISystemProfilerApi'&&name==='AddMarker')return S.adapter.profilerMarker?.(a,b);
        if(S.canvasUpdates){
            if(type==='Canvas'&&(name==='GetDefaultCanvasMaterial'||name==='GetDefaultCanvasTextMaterial'))
                return S.canvasUpdates.defaultMaterial();
            if(type==='Canvas'&&name==='GetETC1SupportedCanvasMaterial')return S.canvasUpdates.etcMaterial();
            if(type==='CanvasRenderer'&&!x)return S.canvasUpdates.renderer(name,x,args);
            if(type==='UI.Graphic'&&(name==='get_defaultGraphicMaterial'||name.endsWith('Callback')))
                return S.canvasUpdates.graphic(name,x,args);
            if(type==='Canvas'&&(name.endsWith('RenderCanvases')||name.endsWith('_additionalShaderChannels')))
                return S.canvasUpdates.event(name,x,args);
            if(type==='UI.ICanvasElement')return S.canvasUpdates.element(name,x,args);
            if(type==='UI.CanvasUpdateRegistry')return S.canvasUpdates.registry(name,args);
            if(type==='UI.GraphicRegistry')return S.canvasUpdates.graphics(name,args);
            if(type==='UI.IMaterialModifier'||(type==='UI.Graphic'||type==='UI.MaskableGraphic')&&(
                name==='GetModifiedMaterial'||name.endsWith('_onCullStateChanged')||name==='OnCullingChanged'||
                name==='Rebuild'||name==='UpdateGeometry'||name==='UpdateMaterial'||name==='LayoutComplete'||name==='GraphicUpdateComplete'||
                name.endsWith('_material')||name.endsWith('_materialForRendering')||name==='get_defaultMaterial'))
                return S.canvasUpdates.graphic(name,x,args);
        }
        if((type==='UI.Toggle'||type==='UI.Slider'||type==='UI.Scrollbar')&&
            (name==='Rebuild'||name==='LayoutComplete'||name==='GraphicUpdateComplete'))return;
        if(type==='UI.CanvasScaler')return S.canvasSpace.scaler(x,name,a);
        if(type==='Canvas'&&name==='ForceUpdateCanvases')return S.ui?.refresh();
        if(type==='RectTransformUtility'||type==='Canvas')return S.canvasSpace.call(type,name,x,args);
        if(S.ui&&(type==='CanvasRenderer'||(type==='UI.Graphic'||type==='UI.MaskableGraphic')&&
            (name==='RecalculateClipping'||name==='RecalculateMasking'||name==='SetNativeSize'||name==='get_mainTexture'||name.endsWith('_raycastTarget')||name.endsWith('_raycastPadding')||name.endsWith('_maskable')||
            name==='get_canvas'||name==='get_canvasRenderer'||name==='CrossFadeColor'||name==='CrossFadeAlpha'||name==='GetPixelAdjustedRect')))
            return S.ui.call(type,name,x,args);
        if(n?.label&&n.kind===type){
            if(name==='set_alpha'){n.label.color.a=a;return}
            if(name==='get_alpha')return n.label.color.a;
        }
        if(type==='TextGenerator')return S.legacyText.call(name,x,args);
        if(type==='UI.Text'&&(name==='get_cachedTextGenerator'||name==='get_cachedTextGeneratorForLayout'||name==='GetGenerationSettings'))
            return S.legacyText.text(name,n,a);
        if(S.worldText&&(type==='TextMesh'||type==='Font'))return S.worldText.call(type,name,x,args);
        if(S.typography&&(type==='UI.Text'||type==='UI.Shadow'||type==='Font'))return S.typography.call(type,name,x,a);
        if(S.ui?.raycasters){
            if((type==='UI.Graphic'||type==='UI.MaskableGraphic')&&name==='Raycast')
                return +S.ui.raycasters.filters(n,a,b,type==='UI.MaskableGraphic'?n.ui?.maskable===false:c);
            if(type==='EventSystems.EventSystem'&&name==='RaycastAll')return S.ui.raycasters.all(a,b);
            if(type==='EventSystems.BaseRaycaster'||type==='UI.GraphicRaycaster'||
                type==='EventSystems.PhysicsRaycaster'||type==='EventSystems.Physics2DRaycaster')
                return S.ui.raycasters.call(x,name,args);
        }
        if(type==='UI.VertexHelper')return S.graphicMeshes.call(name,x,args);
        if(type==='UI.Graphic'&&name==='get_workerMesh')return S.graphicMeshes.worker();
        if(type==='UI.Graphic'||type==='UI.MaskableGraphic'){
            if(name==='.ctor'||name==='OnDestroy')return;
            if(name==='OnBeforeTransformParentChanged'||name==='OnTransformParentChanged')
                return S.canvasUpdates?.parentChanged(x,name==='OnBeforeTransformParentChanged',type==='UI.MaskableGraphic');
            if(name==='SetAllDirty'&&S.canvasUpdates)return S.canvasUpdates.dirtyAll(x);
            if(name==='OnPopulateMesh')return S.graphicMeshes.populate(n,a);
            if(name==='get_useLegacyMeshGeneration')return +(x.$legacy??(S.doc.ugui<27||!S.doc.ugui));
            if(name==='set_useLegacyMeshGeneration'){x.$legacy=!!a;return}
            if(name==='get_depth')return S.ui.raycasters.depth(n);
            if(name==='get_color'&&(n.ui?.customGraphic||n.ui?.meshGraphic))return copy(n.ui.ink);
            if(name==='set_color')return graphicColor(x,a);
            if(name==='OnEnable'||name==='OnDisable'||name==='OnRectTransformDimensionsChange'||
                name==='SetVerticesDirty'||name==='SetMaterialDirty'||name==='SetLayoutDirty'||name==='SetAllDirty'){
                if(n.ui?.customGraphic||n.ui?.meshGraphic)S.canvasUpdates.dirty(x,name);
                if(name!=='OnDisable')S.canvasUpdates?.notify(x,name);
                if(n.ui?.sprite!==undefined)n.ui.rebuild=true;
                if(name!=='SetVerticesDirty'&&name!=='SetMaterialDirty')S.layout?.mark(n);
                return;
            }
        }
        if(type==='UI.Button'&&name==='.ctor')return;
        if(type==='EventSystems.UIBehaviour'){
            if(name==='IsDestroyed')return +!!(!x||x.$dead||n?.dead);
            if(name==='IsActive')return +!!(n&&!x.$dead&&x.$enabled&&S.active(n));
            return;
        }
        if((type==='UI.Button'||type==='UI.Selectable')&&second===true&&name.startsWith('On')){
            const user=n?.control?.derived,method=user&&doc.types?.[user.$type]?.[name];
            if(Number.isInteger(method))return S.run(method,[user,...args]);
            // A virtual pointer press on a Selectable must also run the
            // concrete control's hit test. The latter invokes the base
            // selection behavior once and handles its own grab offset.
            const control=n?.control;
            if((control?.$type==='UI.Slider'||control?.$type==='UI.Scrollbar')&&
               (name==='OnPointerDown'||name==='OnPointerUp'))
                return S.ui.call(control.$type,name,x,args);
            // callvirt may name the Selectable declaration even when a
            // concrete InputField receives the pointer or focus message.
            if(n?.control?.$type==='UI.InputField'&&
               (name==='OnSelect'||name==='OnDeselect'||name==='OnPointerDown'))
                S.ui.text.call(n.control,name,a);
        }
        if(type==='UI.Selectable'&&name==='OnDestroy')return;
        if(type==='UI.Navigation'){
            if(name==='.ctor'||name==='get_defaultNavigation'){
                const nav=S.zero(type);
                if(name==='get_defaultNavigation')nav.mode=3;
                if(target?.$ref)S.write(target,nav);
                return nav;
            }
            if(name==='Equals')return +(x.mode===a.mode&&['Up','Down','Left','Right'].every(d=>x['selectOn'+d]===a['selectOn'+d]));
            if(name.startsWith('get_'))return name==='get_wrapAround'?+!!x.wrapAround:x[name.slice(4)]??null;
            if(name.startsWith('set_')){x[name.slice(4)]=a;return}
        }
        if(type==='RangeInt'){
            if(name==='get_end')return (x.start+x.length)|0;
            const q={$type:type,$struct:true,start:a|0,length:b|0};
            if(target?.$ref)S.write(target,q);
            return q;
        }
        if(type==='EventSystems.BaseInput'){
            if(name==='get_mouseScrollDeltaPerTick')return 1;
            return call('Input',name,null,args,generic,param,second);
        }
        if(type==='TouchScreenKeyboard'||type==='Input'&&
            (name==='get_inputString'||name==='get_compositionString'||name.endsWith('_imeCompositionMode')||name.endsWith('_compositionCursorPos')))
            return S.softInput.call(name,x,args);
        if(type==='InputSystem.UI.ExtendedPointerEventData'){
            if(name==='.ctor')return Object.assign(S.call('EventSystems.PointerEventData','.ctor',null,[a]),
                {$type:type,control:null,device:null,touchId:0,pointerType:0,uiToolkitPointerId:0,
                trackedDevicePosition:v(),trackedDeviceOrientation:q(0,0,0,0)});
            if(name.startsWith('get_'))return copy(x[name.slice(4)]);
            if(name.startsWith('set_')){x[name.slice(4)]=copy(a);return}
        }
        if(type==='InputSystem.UI.InputSystemUIInputModule'&&S.ui?.navigation?.modules){
            if(name==='ActivateModule')return S.ui.navigation.call('EventSystems.BaseInputModule',name,x,args);
            return S.ui.navigation.modules.call(name,x,args);
        }
        if(type==='EventSystems.EventSystem'||type==='EventSystems.BaseInputModule'||type==='UI.Navigation'||type==='EventSystems.BaseEventData'&&name!=='.ctor'||
            type==='UI.Selectable'&&(name.endsWith('_navigation')||name.startsWith('FindSelectable')||
                name.startsWith('get_allSelectable')||name==='AllSelectablesNoAlloc')){
            if(!S.ui?.navigation){
                if(name==='get_current')return null;
                if(name==='get_allSelectablesArray')return [];
                if(name==='get_defaultNavigation')return {$type:'UI.Navigation',mode:3};
                return 0;
            }
            return S.ui.navigation.call(type,name,x,args);
        }
        if(type.startsWith('EventSystems.')){
            if(type.endsWith('Handler')&&name.startsWith('On')&&S.ui)return S.ui.execute(x,name,a);
            if(type==='EventSystems.PointerEventData'&&name==='.ctor')
                return Object.assign(x||{$type:type},{system:a,used:0,hovered:[],pointerId:-1,position:v2(),delta:v2(),pressPosition:v2(),scrollDelta:v2(),
                    button:0,clickCount:0,clickTime:0,dragging:0,eligibleForClick:0,useDragThreshold:1,displayIndex:0,
                    pointerEnter:null,pointerPress:null,rawPointerPress:null,lastPress:null,pointerDrag:null,pointerClick:null,
                    pointerCurrentRaycast:S.zero('EventSystems.RaycastResult'),pointerPressRaycast:S.zero('EventSystems.RaycastResult')});
            if(type==='EventSystems.RaycastResult'&&name==='Clear'){
                Object.assign(x,S.zero(type));x.worldNormal=v(0,1);return;
            }
            if(name==='.ctor')return Object.assign(x||{$type:type},{system:a,moveVector:v2(),moveDir:4,used:0});
            if(name==='Reset'){x.used=0;return}
            if(name==='Use'){x.used=1;return}
            if(name==='IsPointerMoving')return +(x.delta.x!==0||x.delta.y!==0);
            if(name==='IsScrolling')return +(x.scrollDelta.x!==0||x.scrollDelta.y!==0);
            if(name==='get_isValid')return +!!(x.gameObject&&x.module);
            if(name==='get_enterEventCamera'||name==='get_pressEventCamera'){
                const r=name==='get_enterEventCamera'?x.pointerCurrentRaycast:x.pointerPressRaycast;
                if(r?.module?.$node&&r.module.$caster)return S.ui.raycasters.camera(r.module);
                return r?.module?.eventCamera??x[name.slice(4)]??null;
            }
            const key=name.slice(4);
            if(name.startsWith('set_')){
                if(key==='pointerPress'&&x.pointerPress!==a)x.lastPress=x.pointerPress;
                x[key]=copy(a);return;
            }
            return copy(x[key]);
        }
        if(S.ui&&(type==='EventSystems.IScrollHandler'||type==='UI.ToggleGroup'||type.endsWith('+OptionData')||type.endsWith('+OptionDataList')||type==='UI.ScrollRect'||type==='UI.RectMask2D'||type==='UI.Mask'||type==='CanvasGroup'||type==='RectTransform'||
            type==='UI.Button'||type==='UI.Selectable'||type==='UI.Toggle'||type==='UI.Slider'||type==='UI.Scrollbar'||
            type==='UI.InputField'||type==='UI.Dropdown'||(x===n?.control&&type===x?.$type&&(x.edit||x.options))||type==='UI.Image'||type==='UI.RawImage'||type==='UI.ColorBlock'||type==='UI.SpriteState'||type==='UI.AnimationTriggers'||name==='get_rectTransform'))
            return S.ui.call(type,name,x,args);
        if(S.actions&&(type.startsWith('InputSystem.')||type==='XR.Hands.XRHandDevice'||type==='XR.Hands.MetaAimHand'))
            return S.actions.call(type,name,x,args,generic,target,param);
        if(S.xrDevices?.supports(type))return S.xrDevices.call(type,name,target,args,generic);
        if(S.spatial&&(type==='XR.InputDevice'||type==='XR.InputDevices'||type==='SubsystemManager'||type.startsWith('XR.Hands.')||type==='PolySpecs.SpatialInput'||type==='PolySpecs.SpatialPointer'||type==='PolySpecs.SpecsSurface'||type==='PolySpecs.SpecsHands'))
            return S.spatial.call(type,name,x,args);
        if(S.locomotion&&type==='Unity.XR.CoreUtils.ARTrackablesParentTransformChangedEventArgs')
            return S.locomotion.call(type,name,target,args);
        if(S.locomotion&&type==='Unity.XR.CoreUtils.XROrigin')return S.locomotion.call(type,name,x,args);
        if(type==='System.Delegate')return S.delegateCall(name,x,args);
        if(type.startsWith('Video.VideoPlayer+')&&type.endsWith('EventHandler')||type==='System.EventHandler`1'||type.startsWith('System.Action')||type.startsWith('Events.UnityAction')||type.startsWith('System.Func`')||
            type==='System.Predicate`1'||type==='System.Comparison`1'||type==='System.Converter`2'){
            if(name==='.ctor')return {id:b,receiver:a,args:type.startsWith('System.Func')?+type.split('`')[1]-1:
                type==='System.Comparison`1'||type==='System.EventHandler`1'?2:type==='System.Converter`2'?1:type.includes('`')?+type.split('`')[1]:0};
            return S.broadcast(x,args);
        }
        if(type.startsWith('Events.UnityEvent')){
            if(name==='.ctor'){
                // newobj creates the event. A managed subclass calling its
                // base constructor must initialize that same receiver.
                return Object.assign(x||{$type:type},{signals:Object.create(null),key:'Invoke'});
            }
            if(!x)throw S.exception('Null UnityEvent','System.NullReferenceException');
            if(!x.signals)throw Error('UnityEvent requires a bound event source');
            return S.listen(x,name,args);
        }
        if(S.shapes2D&&(type==='PhysicsShapeGroup2D'||type==='PhysicsShape2D'||type==='CustomCollider2D'||
            type==='Rigidbody2D'&&(name==='GetShapes'||name==='get_localToWorldMatrix')||
            type==='Collider2D'&&['GetShapes','get_localToWorldMatrix','GetShapeBounds','GetShapeHash','CreateMesh'].includes(name)))
            return S.shapes2D.call(type,name,x,args);
        // Static overlap overloads use the world of the source collider,
        // including the version with an explicit position and angle.
        if(type==='PhysicsScene2D'&&name==='OverlapCollider'&&!x)type='Physics2D';
        if(S.contactEvents&&(type==='ContactPairHeader'||type==='ContactPair'||type==='ContactPairPoint'||type==='ModifiableContactPair'||
            type==='Physics'&&(name==='add_ContactEvent'||name==='remove_ContactEvent'||name.includes('ContactModify'))))
            return S.contactEvents.call(type,name,target,args);
        if(S.immediatePhysics&&(type.startsWith('LowLevelPhysics.')||type==='Collider'&&(name==='get_GeometryHolder'||name==='GetGeometry')))
            return S.immediatePhysics.call(type,name,target,args,generic);
        if(S.physicsCommands?.supports(type))return S.physicsCommands.call(type,name,target,args);
        if(type==='PhysicsSceneLoadScope')return S.scenePhysics.scope(name,target,args);
        if(S.scenePhysics&&(type.startsWith('PhysicsScene')||name==='get_defaultPhysicsScene'))
            return S.scenePhysics.call(type,name,x,args,second||0,call);
        if(S.queries2D&&S.queries2D.handles(type,name,args)){
            const source=n||(type==='Physics2D'&&(name==='OverlapCollider'?(a?.shape?a:c):a)?.$node);
            if(source&&S.scenePhysics)return S.physics.query(S.physics.domain(source,true),
                ()=>S.queries2D.call(type,name,target,args,second||0));
            return S.queries2D.call(type,name,target,args,second||0);
        }
        if(type==='PhysicsMaterial'){
            if(name==='.ctor')return S.physics.surfaceMaterial({name:a||''});
            const key=name.slice(4);
            if(name.startsWith('get_'))return x[key];
            x[key]=key==='bounciness'?clamp(a,0,1):Math.max(0,a);return;
        }
        if(type==='PhysicsMaterial2D'){
            if(name==='.ctor')return S.physics.material({name:a||''});
            if(name==='GetCombinedValues')return S.physics.combineMaterial(...args);
            if(name.startsWith('get_'))return x[name.slice(4)];
            x[name.slice(4)]=a;return;
        }
        if(type==='LODGroup'||type==='LOD')return S.levels.call(name,target,args);
        if(S.generators&&type.startsWith('Audio.')&&!type.startsWith('Audio.AudioMixer'))
            return S.generators.call(type,name,target,args,generic);
        if(name==='.ctor'){
            let value;
            switch(type){
                case 'Vector2':value=S.fv2(a,b);break;
                case 'Vector3':value=S.fv(a,b,c);break;
                case 'Color32':value=color(...args);break;
                case 'ColorUtility':return {$type:type};
                case 'Color':value=S.fcolor(...args);break;
                case 'Quaternion':value=S.fq(...args);break;
                case 'GameObject':{
                    const go=component(S.makeNode({name:a}),'GameObject');
                    if(b)for(const key of b)call('GameObject','AddComponent',go,[key]);
                    return go;
                }
                case 'WaitForSeconds':return {$type:type,seconds:Math.fround(a)};
                case 'WaitForFixedUpdate':return {$type:type,phase:'fixed'};
                case 'WaitForEndOfFrame':return {$type:type,phase:'end'};
                case 'WaitUntil':case 'WaitWhile':return {$type:type,predicate:a,whileTrue:type==='WaitWhile'};
                case 'System.Object':return x??{$type:'System.Object'};
                default:throw Error('Unknown constructor '+type);
            }
            if(target&&target.$ref)S.write(target,value);
            return value;
        }
        if(type==='ColorUtility'){
            if(name==='TryParseHtmlString'){
                const hex=fromHtml(a);
                const channels=(hex||'FFFFFFFF').match(/../g).map(pair=>Math.fround(parseInt(pair,16)/255));
                S.write(b,color(...channels));
                return +!!hex;
            }
            return ar(a).slice(0,name==='ToHtmlStringRGB'?3:4).map(z=>('0'+toByte(z).toString(16)).slice(-2)).join('').toUpperCase();
        }
        if(type==='Color'||type==='Color32'){
            if(name==='get_Item'||name==='set_Item'){
                if(a<0||a>3)throw S.exception('Color index out of range');
                const key='rgba'[a];
                if(name==='get_Item')return x[key];
                x[key]=b;if(target?.$ref)S.write(target,x);return;
            }
            if(name==='Equals')return +(a!=null&&x.r===a.r&&x.g===a.g&&x.b===a.b&&x.a===a.a);
            if(name==='GetHashCode'){
                if(type==='Color32')return x.r|(x.g<<8)|(x.b<<16)|(x.a<<24);
                const h=M.floatHash;
                return h(x.r)^(h(x.g)<<2)^(h(x.b)>>2)^(h(x.a)>>1);
            }
            if(name==='RGBToHSV'){
                const hsv=M.rgbToHsv(a);
                for(let i=0;i<3;i++)S.write(args[i+1],Math.fround(hsv[i]));
                return;
            }
        }
        if(type==='Color32'){
            if(name==='op_Implicit')return color(...ar(a).map(z=>param==='Color'?toByte(z):Math.fround(z/255)));
            const t=name==='Lerp'?clamp(c):c,to=ar(b);
            return color(...ar(a).map((z,i)=>Math.trunc(M.mix(z,to[i],t))&255));
        }
        if(type==='Color')return M.tint(name,args,x);
        if(type==='Experimental.Rendering.GraphicsFormatUtility')return S.formats.utility(name,args,generic);
        if(type==='SystemInfo'&&S.formats&&generic)return S.formats.system(name,args,generic);
        if(type==='SystemInfo')return S.host.device(name,a,b);
        if(type==='QualitySettings'||type==='TextureMipmapLimitGroups'||type==='Rendering.GraphicsSettings'||type==='Rendering.Universal.UniversalRenderPipeline'||
           type==='Rendering.Universal.UniversalRenderPipelineAsset')return S.host.quality(type,name,x,args);
        if(type==='FrameTimingManager')return S.host.frames(name,a,b);
        if(type==='Cursor'){
            if(name==='get_lockState')return S.screen.lockState||0;
            if(name==='set_lockState'){S.screen.lockState=a;return}
            if(name==='get_visible')return +S.screen.visible;
            if(name==='set_visible'){S.screen.visible=!!a;return}
            S.screen.cursor=a;S.screen.hotspot=copy(b);return;
        }
        if(type==='RefreshRate'){
            switch(name){
                case 'get_value':return hz(x);
                case 'Equals':return +(a?.$type==='RefreshRate'&&hz(x)===hz(a));
                case 'CompareTo':return hz(x)>hz(a)?1:hz(x)<hz(a)?-1:0;
                case 'ToString':return rateText(x);
            }
        }
        if(type==='Resolution'){
            if(name==='ToString')return x.width+' x '+x.height+' @ '+rateText(x.refreshRateRatio)+'Hz';
            if(name==='get_refreshRate')return M.round(hz(x.refreshRateRatio))|0;
            if(name==='set_refreshRate'){x.refreshRateRatio=rate(a>>>0);return}
            if(name.startsWith('set_')){x[name.slice(4)]=copy(a);return}
            return copy(x[name.slice(4)]);
        }
        if(type==='Display'){
            switch(name){
                case 'get_main':return mainDisplay;
                case 'get_colorBuffer':case 'get_depthBuffer':return S.targets.attachments.buffer(null,name==='get_depthBuffer');
                case 'get_renderingWidth':case 'get_systemWidth':return width;
                case 'get_renderingHeight':case 'get_systemHeight':return Math.round(width/(doc.aspect||1.5));
                case 'get_active':return 1;
                case 'RelativeMouseAt':return v();
            }
        }
        if(type==='Screen'||type==='DisplayInfo'){
            if(name==='get_dpi')return S.displayDpi();
            const height=Math.round(width/(doc.aspect||1.5));
            const current=()=>({$type:'Resolution',$struct:true,width,height,refreshRateRatio:rate(60)});
            const panel=()=>({$type:'DisplayInfo',$struct:true,handle:1,name:'SPECS',width,height,refreshRate:rate(60),
                workArea:{$type:'RectInt',$struct:true,x:0,y:0,width,height},physicalDpi:S.displayDpi()});
            if(name==='get_mainWindowPosition')return {$type:'Vector2Int',$struct:true,x:0,y:0};
            if(name==='get_mainWindowDisplayInfo')return panel();
            if(name==='GetLayout'||name==='GetDisplayLayout'){
                if(!Array.isArray(a))throw S.exception('Supply a display list','System.ArgumentNullException');
                a.length=0;a.push(panel());a.$version=(a.$version||0)+1;return;
            }
            if(type==='DisplayInfo'){
                const d=S.get(target);
                if(name==='get_resolutions')return d?.handle===1?[current()]:[];
                if(name==='Equals'){
                    const u=d?.workArea,v=a?.workArea,r=d?.refreshRate,t=a?.refreshRate;
                    return +!!(a&&d&&d.handle===a.handle&&d.name===a.name&&d.width===a.width&&d.height===a.height&&
                        d.physicalDpi===a.physicalDpi&&u?.x===v?.x&&u?.y===v?.y&&u?.width===v?.width&&u?.height===v?.height&&
                        (r?.numerator===t?.numerator&&r?.denominator===t?.denominator||r&&t&&hz(r)===hz(t)));
                }
                throw S.exception('Unsupported display query '+name);
            }
            if(name==='get_msaaSamples'||name==='get_currentBackbufferMSAASamples')return 1;
            if(name==='get_currentSwapChainPreTransform')return 0;

            if(name==='get_currentResolution')return current();
            if(name==='get_resolutions')return [current()];
            if(name==='get_fullScreen')return +S.screen.fullScreen;
            if(name==='set_fullScreen'){selectMode(a?1:3);return}
            if(name==='get_fullScreenMode')return screen.mode;
            if(name==='set_fullScreenMode'){selectMode(a);return}
            if(name==='SetResolution'){
                if(!(a>0&&b>0))return;
                selectMode(generic==='System.Boolean'||typeof c==='boolean'?(c?1:3):c);
                nextSize=[Math.min(a|0,32768),Math.min(b|0,32768)];
                screen.resize=rotatePanel;return;
            }
            if(name==='get_safeArea')return {x:0,y:0,width,height};
            if(name==='get_cutouts')return [];
            if(name==='get_orientation')return screen.orientation;
            if(name==='set_orientation'){
                if(a>=1&&a<=5){requested=a;screen.resize=rotatePanel}
                return;
            }
            if(name.slice(4,16)==='autorotateTo'){
                const i=axes.indexOf(name.slice(16));
                if(name.startsWith('get_'))return +!!screen.allowed[i];
                if(i>0)screen.allowed[i]=!!a;
                return;
            }
            if(name==='get_width')return width;
            if(name==='get_height')return height;
            throw S.exception('Unknown display query '+name);
        }
        if(type==='Random'){
            if(!sceneRandom)sceneRandom=polySceneRandom(M,S.adapter.randomSeed?.()??0x554e4954);
            return sceneRandom(name,args,param);
        }
        if(type==='PolySpecs.SpecsInput'){
            if(name==='get_Pointer')return copy(input.point);
            if(name==='get_Move')return v2(input.point.x*2-1,input.point.y*2-1);
            return +input[name.slice(4).toLowerCase()];
        }
        if(type==='PolySpecs.LensBridge'){
            if(name==='Send'){
                if(!a||a.length>64||b&&b.length>4096)throw Error('Invalid LensBridge message');
                if(S.adapter.send)S.adapter.send(a,b||'');return;
            }
            if(name==='Receive')return S.receive(a,b);
            return S.inbox[a]===undefined?b:S.inbox[a];
        }
        if(type==='Touch'){
            const key=name.slice(4);
            if(name.startsWith('set_')){x[key]=copy(a);return}
            return copy(x[key]??0);
        }
        if(type==='LocationService'||type==='Gyroscope')return S.sensors.call(type,name,args);
        if(type==='Input'){
            if(name==='get_imeIsSelected')return +!!S.softInput?.imeSelected();
            if(name==='get_eatKeyPressOnTextFieldFocus')return +eatKeyPress;
            if(name==='set_eatKeyPressOnTextFieldFocus'){eatKeyPress=!!a;return}
            if(eatKeyPress&&/^(GetKey|get_anyKey)/.test(name)&&(S.ui?.text?.editing||S.softInput?.editing))return 0;
            if(S.sensors?.handles(name))return S.sensors.input(name,args);
            const mouse=S.screen.mouse;
            if(name==='get_mousePresent')return 1;
            if(S.legacy&&(/^(?:GetAxis|GetButton|GetMouseButton|GetKey|get_anyKey)/.test(name)||
                name==='ResetInputAxes'||name==='GetJoystickNames'||name==='IsJoystickPreconfigured'))
                return S.legacy.read(name,a);
            if(name==='get_mouseScrollDelta')return mouse?copy(mouse.scroll):v2();
            if((name==='GetAxis'||name==='GetAxisRaw')&&a==='Mouse ScrollWheel')return (mouse?.scroll.y||0)*.1;
            if(name.startsWith('GetMouseButton')){
                const flags=name.endsWith('Down')?mouse?.down:name.endsWith('Up')?mouse?.up:mouse?.mask;
                if(a>=0&&a<3&&flags&(1<<a))return 1;
            }
            if(name==='get_anyKey')return +(!!input.held||!!mouse?.mask||!!S.panel?.anyHeld?.());
            if(name==='get_anyKeyDown'&&mouse?.down)return 1;
            if(S.contacts){
                if(/touch/i.test(name))return S.contacts.input(name,a);
                if(!S.contacts.simulateMouse&&name.startsWith('GetMouseButton'))return 0;
            }
            if(name==='get_mousePosition')return v(input.point.x*width,input.point.y*Math.round(width/(doc.aspect||1.5)));
            if(S.panel&&doc.display){
                if(name==='GetAxis'||name==='GetAxisRaw')return a==='Horizontal'?S.panel.axis.x:a==='Vertical'?S.panel.axis.y:0;
                if(name.startsWith('GetKey'))return S.panel.legacy(a,name);
                if(name==='get_anyKeyDown')return +(input.down||S.panel.anyDown());
            }
            if(name==='GetAxis'||name==='GetAxisRaw')return a==='Horizontal'?input.point.x*2-1:a==='Vertical'?input.point.y*2-1:0;
            if(name.includes('Mouse')&&a!==0||name.startsWith('GetKey')&&a!==32&&a!==13)return 0;
            return +(name.endsWith('Down')?input.down:name.endsWith('Up')?input.up:input.held);
        }
        if(type==='PlayerPrefs'){
            if(!S.preferences)S.preferences=polyPreferences(S);
            return S.preferences(name,a,b);
        }
        if(type==='Gizmos'){
            if(S.gizmos)return S.gizmos.call(name,args);
            if(name==='get_color')return color();
            if(name==='get_matrix')return S.values.call('Matrix4x4','get_identity',null,[]);
            return;
        }
        if(type==='DebugLogHandler'){
            const error=name==='Internal_LogException';
            const text=error?(a?.message??a?.Message??format(a)):c;
            if(S.host)S.host.log(text,error?4:a,error?0:b,undefined,error?a:null);
            else S.adapter.log?.(text);
            return;
        }
        if(type==='Debug'){
            const logger=doc.types?.$logger;
            if(logger){
                if(name==='get_unityLogger'||name==='get_logger'){
                    if(!S.sharedLogger){
                        const handler=S.make('DebugLogHandler',logger.output,[]);
                        S.sharedLogger=S.make('Logger',logger.create,[handler]);
                    }
                    return S.sharedLogger;
                }
                if(Number.isInteger(generic)&&logger.calls[generic]>=0)return S.run(logger.calls[generic],args);
            }
            if(name==='DrawLine'||name==='DrawRay'){
                // Editor gizmos are available to a simulator harness and
                // consume no draw calls in a standalone release.
                const end=name==='DrawRay'?add(a,b):copy(b);
                if(S.gizmos)S.gizmos.debug(a,end,c||color(),args[3]||0,args[4]!==0);
                S.adapter.debugLine?.(copy(a),end,copy(c||color()),args[3]||0,args[4]!==0);
                return;
            }
            if(name==='get_isDebugBuild')return +!!S.host?.debug;
            if(name==='Break')return; // In Unity only the Editor pauses.
            if((name==='Assert'||name==='AssertFormat')&&a)return;
            const category=name.includes('Warning')?2:name.includes('Error')?0:name.includes('Assert')?1:name==='LogException'?4:3;
            let message;
            if(name.endsWith('Format')){
                // The last two arguments are always format and object[], even
                // for context or LogType / LogOption overloads.
                message=fmt(args[args.length-2],args[args.length-1]||[]);
            }else if(name==='LogException')message=a?.message??a?.Message??format(a);
            else message=format(name==='Assert'?b||'Assertion failed':a);
            if(S.host){
                const options=name==='LogFormat'&&args.length===5;
                S.host.log(message,options?a:category,options?b:0,doc.types?.$logLabels?.[generic],category===4?a:null);
            }
            else if(S.adapter.log)S.adapter.log(message);
            return;
        }
        if(type==='SceneManagement.SceneManager'){
            if(name==='GetActiveScene')return {name:doc.name,buildIndex:0};
            if(a!==0&&a!==doc.name)throw Error('Only current scene reload supported');
            return S.reset();
        }
        if(type==='System.Array'){
            if(name==='GetEnumerator'||name==='AsReadOnly')return S.collections.call(type,name,target,args,generic,param,second);
            if(name==='Empty'){
                if(!emptyArrays.has(generic))emptyArrays.set(generic,S.boxes?S.boxes.tag([],generic+'[]'):[]);
                return emptyArrays.get(generic);
            }
            if(name==='IndexOf'){
                const hit=a.indexOf(b,c||0);
                return args.length>3&&hit>=c+args[3]?-1:hit;
            }
            if(S.rectArrays)return S.rectArrays.call(name,x,args);
            const from=args.length===3?0:b,to=args.length===3?0:args[3],dest=args.length===3?b:c;
            const values=a.slice(from,from+args[args.length-1]);values.forEach((value,i)=>S.put(dest,to+i,value));return;
        }
        if(type==='System.Reflection.MemberInfo'&&name==='get_Name')return x.split(/[.+]/).pop();
        if(type==='System.Type'){
            if(name==='get_FullName')return x;
            if(name==='get_Namespace')return x.slice(0,x.lastIndexOf('.')<0?0:x.lastIndexOf('.'))||null;
            return a;
        }
        if(type==='System.Environment'&&name==='get_NewLine')return '\n';
        if(type==='System.String'){
            switch(name){
                case 'Normalize':case 'IsNormalized':{
                    const form=({1:'NFC',2:'NFD',5:'NFKC',6:'NFKD'})[args.length?a:1];
                    if(!form)throw S.exception('Unknown normalization form','System.ArgumentException');
                    for(let i=0;i<x.length;i++){
                        const u=x.charCodeAt(i);
                        if(u<0xd800||u>0xdfff)continue;
                        if(u<0xdc00&&(x.charCodeAt(++i)&0xfc00)===0xdc00)continue;
                        throw S.exception('Unpaired UTF-16 surrogate','System.ArgumentException');
                    }
                    const value=x.normalize(form);
                    return name==='Normalize'?value:+(x===value);
                }
                case 'Concat':return (Array.isArray(a)?a:args).map(k=>format(k)).join('');
                case 'Format':return fmt(a,args.slice(1));
                case 'op_Equality':return +(a===b);
                case 'op_Inequality':return +(a!==b);
                case 'IsNullOrEmpty':return +!a;
                case 'IsNullOrWhiteSpace':return +(!a||!a.trim());
                case 'get_Chars':
                    if(a<0||a>=x.length)throw S.exception('String index out of range');
                    return x.charCodeAt(a);
                case 'Insert':
                    if(a<0||a>x.length||b==null)throw S.exception('Invalid string insertion');
                    return x.slice(0,a)+b+x.slice(a);
                case 'Remove':
                    if(a<0||a>x.length||b<0||a+b>x.length||b===undefined&&a===x.length)throw S.exception('Invalid removal range');
                    return x.slice(0,a)+(b===undefined?'':x.slice(a+b));
                case 'Trim':case 'TrimStart':case 'TrimEnd':{
                    if(!args.length||Array.isArray(a)&&!a.length)return name==='TrimStart'?x.trimStart():name==='TrimEnd'?x.trimEnd():x.trim();
                    const chars=new Set(Array.isArray(a)?a:[a]);
                    let start=0,end=x.length;
                    if(name!=='TrimEnd')while(start<end&&chars.has(x.charCodeAt(start)))start++;
                    if(name!=='TrimStart')while(end>start&&chars.has(x.charCodeAt(end-1)))end--;
                    return x.slice(start,end);
                }
                case 'get_Length':return x.length;
                case 'Contains':return +x.includes(a);
                case 'StartsWith':return +x.startsWith(a);
                case 'EndsWith':return +x.endsWith(a);
                case 'ToUpper':return x.toUpperCase();
                case 'ToLower':return x.toLowerCase();
                case 'Substring':return x.slice(a,b===undefined?undefined:a+b);
            }
        }
        // A non-virtual call to base.ToString() must not redispatch to
        // the managed override that called it.
        if(name==='ToString'&&type==='Object')return objectText(x);
        if(name==='ToString')return type==='System.Boolean'?(x?'True':'False'):format(x,a);
        if(name==='ReferenceEquals'||name==='Equals'&&type!=='Object'&&type!=='TrackedReference')
            return +(target===null?a===b:x===a);
        if(name==='CompareTo'){
            if(type==='RaycastHit2D')return !x.collider?1:!a.collider?-1:Math.sign(x.fraction-a.fraction);
            return Math.sign(x-a);
        }
        if(type==='RenderSettings'&&S.fog){
            const k={fog:'enabled',fogColor:'color',fogDensity:'density',fogStartDistance:'start',fogEndDistance:'end',fogMode:'mode'}[name.slice(4)];
            if(k){
                if(name.startsWith('set_')){S.fog[k]=k==='enabled'?!!a:copy(a);return}
                return k==='enabled'?+S.fog[k]:copy(S.fog[k]);
            }
        }
        if(type==='XR.XRSettings')return S.cameras.xr(name,a);
        if(type==='ScalableBufferManager')return S.cameras.scaleCall(name,a,b);
        if(type==='U2D.PixelPerfectRendering'){
            if(name==='get_pixelSnapSpacing')return S.pixelSnapSpacing||0;
            S.pixelSnapSpacing=a;return;
        }
        if(type==='Camera')return S.cameras.call(name,n,args);
        if(type==='GeometryUtility')return S.cameras.geometry(name,args);
        if(type==='Transform')return transform(n,name,args,second);
        if(type==='JointMotor'||type==='JointLimits'||type==='SoftJointLimit'||type==='SoftJointLimitSpring'||type==='JointDrive'||
            type==='JointMotor2D'||type==='JointAngleLimits2D'||type==='JointTranslationLimits2D'||type==='JointSuspension2D'){
            const field=name.slice(4);
            if(name.startsWith('get_'))return x[field]??0;
            x[field]=a;return;
        }
        if(type.endsWith('Effector2D')||type==='ConstantForce2D')return S.physics.planar.fields.call(x,name,a);
        if(type==='WheelHit'||type==='WheelFrictionCurve'){
            if(name.startsWith('set_')){x[name.slice(4)]=copy(a);return}
            return copy(x[name.slice(4)]);
        }
        if(type.endsWith('Joint')&&x?.$joint3D)return S.physics.joints3D.call(x,name,a);
        if(type.endsWith('Joint2D'))return S.physics.planar.joints.call(x,name,a);
        if(type==='Rigidbody2D'){
            if(doc.physicsVersion>=67&&!active(n)){
                const value=inactiveBody(name,true);
                if(value!==null)return value;
            }
            return body2D(n,name,args,second);
        }
        if(type==='ConstantForce'){
            const key=name.slice(4);
            if(name.startsWith('get_'))return copy(x[key]);
            x[key]=copy(a);return;
        }
        if(type==='RenderingLayerMask'){
            const info=doc.renderingLayers;
            const keys=info?.names||['Default'],values=info?.values||[1];
            const index=name=>{
                const i=keys.indexOf(name);
                return i<0?-1:31-Math.clz32(values[i]);
            };
            switch(name){
                case 'get_value':return x>>>0;
                case 'set_value':return S.write(target,a>>>0);
                case 'get_defaultRenderingLayerMask':return info?.defaultMask??1;
                case 'op_Implicit':return generic==='System.Int32'||generic==='Int32'?a|0:a>>>0;
                case 'RenderingLayerToName':{
                    if(a<0||a>=32)return '';
                    const i=values.indexOf(1<<a);
                    return i>=0?keys[i]:'';
                }
                case 'NameToRenderingLayer':return index(a);
                case 'GetMask':{
                    if(a==null)throw S.exception('Layer names cannot be null','System.ArgumentNullException');
                    const names=Array.isArray(a)?a:S.spans(a.$type,'ToArray',a,[],'System.String');
                    let mask=0;
                    for(const key of names){
                        const i=keys.indexOf(key);
                        if(i>=0)mask|=values[i];
                    }
                    return mask>>>0;
                }
                case 'GetDefinedRenderingLayerCount':return keys.length;
                case 'GetLastDefinedRenderingLayerIndex':return info?.last??0;
                case 'GetDefinedRenderingLayersCombinedMaskValue':return info?.mask??1;
                case 'GetDefinedRenderingLayerNames':return keys.slice();
                case 'GetDefinedRenderingLayerValues':return values.slice();
                case 'GetRenderingLayerCount':return info?.count??1;
            }
        }
        if(type==='IntegrationInfo'&&name.startsWith('get_'))return x[name.slice(4)];
        if(type==='Physics'||type==='Physics2D'){
            const two=type==='Physics2D';
            const p=S.physics;
            if(name==='IgnoreLayerCollision'){p.layer(a,b,c===undefined?true:!!c,two);return}
            if(name==='GetIgnoreLayerCollision')return +p.layer(a,b,undefined,two);
            if(name==='IgnoreCollision'){p.ignore(a?.shape,b?.shape,c===undefined?true:!!c);return}
            if(name==='GetIgnoreCollision')return +p.ignores(a?.shape,b?.shape);
            if(name==='SyncTransforms')return p.sync(two);
            if(name==='get_autoSyncTransforms')return +!!(two?p.simulation:p.spatialSettings).autoSyncTransforms;
            if(name==='set_autoSyncTransforms'){
                (two?p.simulation:p.spatialSettings).autoSyncTransforms=!!a;
                if(a)p.sync(two);
                return;
            }
            if(!two) {
                const settings=p.spatialSettings;
                if(name==='GetCurrentIntegrationInfo'){
                    const native=!!p.world3D;
                    return {$type:'IntegrationInfo',$struct:true,id:native?settings.integrationId??4072204805:0,
                        name:native?'PhysX':'PolySpecs Compact',isFallback:+!native,
                        description:native?'NVIDIA PhysX 4.1.2 via PolySpecs':'PolySpecs compact collision solver'};
                }
                if(name==='RebuildBroadphaseRegions'){
                    if(!(settings.flags&256))return;
                    if(!Number.isInteger(b)||b<1||b>16||['x','y','z'].some(k=>!(a.min[k]<a.max[k])||
                        Math.abs(a.min[k])>1e7||Math.abs(a.max[k])>1e7))
                        throw S.exception('Invalid broadphase bounds or subdivision count','System.ArgumentException');
                    settings.region=[M.ar(a.min),M.ar(a.max),b];
                    return;
                }
                if(name==='get_autoSimulation')return +(settings.simulationMode===0);
                if(name==='set_autoSimulation'){settings.simulationMode=a?0:2;return}
                if(name==='get_improvedPatchFriction')return +!!(settings.flags&16);
                if(name==='set_improvedPatchFriction'){settings.flags=a?settings.flags|16:settings.flags&~16;return}
                if(name==='BakeMesh')return S.cooking.bake(a,b,c);
                if(name==='get_generateOnTriggerStayEvents')return +settings.generateOnTriggerStayEvents;
                if(['invokeCollisionCallbacks','reuseCollisionCallbacks'].includes(name.slice(4))){
                    if(name.startsWith('get_'))return +settings[name.slice(4)];
                    settings[name.slice(4)]=!!a;return;
                }
                if(name==='Simulate'){if(settings.simulationMode===2)p.simulate3D(a);return}
                const key=({simulationMode:'simulationMode',defaultSolverIterations:'iterations',defaultSolverVelocityIterations:'velocityIterations',
                    defaultMaxAngularSpeed:'maxAngularVelocity',defaultMaxDepenetrationVelocity:'depenetration',
                    defaultContactOffset:'contactOffset',sleepThreshold:'sleepThreshold',bounceThreshold:'bounceThreshold'})[name.slice(4)];
                if(key){
                    if(name.startsWith('get_'))return settings[key];
                    settings[key]=key==='iterations'||key==='velocityIterations'?clamp(a,1,255):
                        key==='simulationMode'?clamp(a,0,2):Math.max(key==='contactOffset'?.000001:0,a);
                    return;
                }
            }
            if(two){
                if(name==='get_jobOptions')return {$type:'PhysicsJobOptions2D',$struct:true,...doc.jobOptions2D};
                if(name==='set_jobOptions'){doc.jobOptions2D=copy(a);return}
                // The explicit overload without a mask always requests
                // all layers. Only the automatic tick uses simulationLayers.
                if(name==='Simulate')return S.physics.simulate(a,b??-1);
                if(name==='GetLayerCollisionMask'||name==='SetLayerCollisionMask')return p.layerMask(a,b);
                if(name==='get_queriesStartInColliders')return +(doc.queriesStartInColliders!==false);
                if(name==='set_queriesStartInColliders'){doc.queriesStartInColliders=!!a;return}
                const raw=name.slice(4),settings=p.simulation;
                const key=raw==='maxTranslationSpeed'?'maxTranslation':raw==='maxRotationSpeed'?'maxRotation':raw;
                if(Object.prototype.hasOwnProperty.call(settings,key)){
                    if(name.startsWith('get_'))return typeof settings[key]==='boolean'?+settings[key]:settings[key];
                    if(typeof settings[key]==='boolean')settings[key]=!!a;
                    else switch(key){
                        case 'simulationLayers':settings[key]=a|0;break;
                        case 'simulationMode':settings[key]=clamp(a,0,2);break;
                        case 'minSubStepFPS':settings[key]=Math.max(1,a);break;
                        case 'maxSubStepCount':settings[key]=Math.max(2,a|0);break;
                        case 'positionIterations':case 'velocityIterations':settings[key]=clamp(a,1,128);break;
                        case 'defaultContactOffset':settings[key]=clamp(a,.0001,1);break;
                        case 'bounceThreshold':settings[key]=Math.max(0,a);break;
                        case 'contactThreshold':settings[key]=clamp(a,0,1);break;
                        default:settings[key]=Math.max(.0001,a);
                    }
                    return;
                }
            }
            if(!two&&(name.startsWith('BoxCast')||name.startsWith('SphereCast')||name.startsWith('CapsuleCast')))
                return S.physics.sweeps.query(name,args,writeHit,writeHits);
            if(name==='get_queriesHitBackfaces')return +!!doc.queriesHitBackfaces;
            if(name==='set_queriesHitBackfaces'){doc.queriesHitBackfaces=!!a;return}
            const triggerProperty=two?'queriesHitTriggers2D':'queriesHitTriggers';
            if(name==='get_queriesHitTriggers')return +(doc[triggerProperty]!==false);
            if(name==='set_queriesHitTriggers'){doc[triggerProperty]=!!a;return}
            if(name==='ClosestPoint')return copy(S.physics.closest(S.physics.placed(b,c,args[3]),a));
            if(name==='ComputePenetration'){
                const first=S.physics.placed(a,b,c),second=S.physics.placed(args[3],args[4],args[5]);
                const hit=S.physics.penetration(first,second);
                S.write(args[6],hit?.normal||v());S.write(args[7],hit?.penetration||0);
                return +(!!hit&&hit.penetration>0);
            }
            if(name==='get_gravity')return copy(two?S.gravity2:S.gravity);
            if(name==='set_gravity'){if(two)S.gravity2=copy(a);else S.gravity=copy(a);return}
            if(name.startsWith('Check')||name.startsWith('Overlap')){
                const check=name.startsWith('Check'),box=name.includes('Box'),point=name.includes('Point');
                const capsule=name.includes('Capsule'),bounded=name.endsWith('NonAlloc');
                const base=point?1:box||capsule?3:2;
                const offset=base+(bounded?1:0);
                const mask=args.length>offset?args[offset]:two||check?-5:-1;
                const orientation=box?(two?euler(0,0,c):(bounded?args[3]:c)||q()):q();
                const radius=point?0:two&&box?scale(b,.5):b;
                const hits=capsule?S.physics.overlapCapsule(a,b,c,mask,args[offset+1]):
                    S.physics.overlap(a,radius,mask,two?0:args[offset+1],two,args[offset+1],args[offset+2],orientation);
                // OverlapBoxNonAlloc puts the buffer before the optional orientation.
                if(bounded)return writeHits(box?c:args[base],hits);
                return check?+(hits.length>0):two&&!name.endsWith('All')?hits[0]||null:hits;
            }
            if(two){
                const line=name.startsWith('Line');
                const direction=line?sub(b,a):b;
                const offset=line?2:3;
                const hits=S.physics.cast({origin:a,direction},line?len(direction):c,args[offset],0,true,args[offset+1],args[offset+2]);
                return name.endsWith('All')?hits:hits[0]||S.zero('RaycastHit2D');
            }
            return rayQuery(name,args);
        }
        if(type==='RaycastHit2D'){
            if(name==='op_Implicit')return +!!a?.collider;
            if(name.startsWith('set_')){x[name.slice(4)]=copy(a);return}
            return copy(x[name.slice(4)]);
        }
        if(type==='Bounds'&&name==='Contains')return +['x','y','z'].every(k=>a[k]>=x.min[k]&&a[k]<=x.max[k]);
        if((type==='Collision2D'||type==='Collision')&&name==='get_contacts')return (x.contacts||(x.contactCount?[x]:[])).slice();
        if((type==='Collision2D'||type==='Collision')&&name==='GetContacts'){
            const list=x.contacts||(x.contactCount?[x]:[]);
            if(second){a.length=0;for(const item of list)a.push(item);return a.length}
            return writeHits(a,list);
        }
        if((type==='Collision2D'||type==='Collision')&&name==='GetContact'){
            if(!Number.isInteger(a)||a<0||a>=x.contactCount)
                throw S.exception('Contact index is out of range','System.ArgumentOutOfRangeException');
            return x.contacts?.[a]||x;
        }
        if(type==='ResourcesAPI'){
            if(name==='set_overrideAPI'){resourceOverride=a;return}
            if(name==='get_overrideAPI')return resourceOverride;
            return resourceOverride??(defaultResources??={$type:'ResourcesAPI'});
        }
        if(type==='ResourcesAPIInternal'&&name==='FindShaderByName')
            return call('Shader','Find',null,args);
        if(type==='Resources'||type==='ResourcesAPIInternal'){
            if(name==='LoadAsyncInternal')name='LoadAsync';
            if(name==='GetBuiltinResource'){
                const kind=generic||(args.length===1?'Font':a),path=args.length===1?a:b;
                return kind==='Font'&&path==='LegacyRuntime.ttf'?S.typography?.fonts[doc.legacyFont]||null:null;
            }
            if(name!=='Load'&&name!=='LoadAsync'&&name!=='LoadAll')return index.call(name,a,b,generic);
            const all=name==='LoadAll',kind=generic||b||'Object',prefix=(all?'all:':'one:')+kind+'/';
            const records=doc.resources||{},path=String(a??'').toLowerCase(),literal=prefix+a;
            const id=Object.prototype.hasOwnProperty.call(records,literal)?literal:prefix+path;
            function resolve(key){
                if(!Object.prototype.hasOwnProperty.call(resources,key))
                    resources[key]=Object.prototype.hasOwnProperty.call(records,key)?S.decode(records[key]):(all?[]:null);
                return resources[key];
            }
            if(all&&doc.resourceTrees?.[kind]&&!Object.prototype.hasOwnProperty.call(records,id)){
                const root=prefix+(path?path.replace(/\/+$/,'')+'/':'');
                const result=[];
                // A fixed folder and a dynamic lookup can share a catalog.
                // Visit the source files only, never re-add a folder's cached contents.
                const tree=doc.resourceTrees[kind];
                if(Array.isArray(tree)){
                    for(const leaf of tree)if((prefix+leaf).startsWith(root))result.push(...resolve(prefix+leaf));
                }else for(const key of Object.keys(records))if(key.startsWith(root))result.push(...resolve(key));
                return result;
            }
            const value=resolve(id);
            return all?value.slice():name==='LoadAsync'?S.files.request(value):value;
        }
        if(type==='Application'){
            if(name==='Quit'){
                if(S.host)return S.host.application(name,a,b);
                if(S.adapter.send)S.adapter.send('polyspecs.quit',String(a||0));
                return;
            }
            if(name==='get_isPlaying'||name==='get_isMobilePlatform')return 1;
            if(name==='IsPlaying')return +!!(isAlive(a)&&(!a.$node||!a.$node.prefab));
            if(name==='get_isEditor')return 0;
            if(name==='get_isFocused')return +!S.paused;
            if(name==='get_targetFrameRate')return frameRate;
            if(name==='set_targetFrameRate'){frameRate=a;return}
            if(S.host)return S.host.application(name,a,b);
        }
        if(type==='TrackedReference'){
            // AnimationState can outlive the native state removed by its
            // Animation. A retained wrapper then compares equal to null.
            const live=h=>isAlive(h)&&(!h.owner||isAlive(h.owner))?h:null;
            if(name==='op_Implicit')return +!!live(a);
            if(name==='op_Equality')return +(live(a)===live(b));
            if(name==='op_Inequality')return +(live(a)!==live(b));
            if(name==='Equals')return +(live(x)===live(a));
            if(name==='GetHashCode')return live(x)?identity(x):0;
        }
        if(type==='Object') {
            switch(name){
                case 'MarkDirty':
                    if(!isAlive(x))throw S.exception('Missing object','System.NullReferenceException');
                    if(n?.ui){
                        n.ui.dirty=true;
                        S.canvasUpdates?.dirty(x,'SetVerticesDirty');
                    }
                    x.$revision=(x.$revision||0)+1;
                    return;
                case 'op_Implicit':return +!!isAlive(a);
                case 'op_Equality':return +sameObject(a,b);
                case 'op_Inequality':return +!sameObject(a,b);
                case 'Equals':return +sameObject(x,a);
                case 'GetHashCode':return S.boxes?S.boxes.hash(x,true):identity(x);
                case 'get_hideFlags':return flags(x);
                case 'set_hideFlags':
                    x.hideFlags=a;
                    if(x.$type==='GameObject'){
                        // Repeating the same assignment also replaces any local
                        // override. Newly attached components inherit lazily.
                        if(x.$node.partFlags){
                            for(const part of S.candidates(x.$node,'Component',true)||[])delete part.hideFlags;
                            x.$node.partFlags=false;
                        }
                    }else if(x.$node)x.$node.partFlags=true;
                    return;
                case 'GetInstanceID':return identity(x);
                case 'GetEntityId':return S.entityId(x);
                case 'get_name':return (n||x).name;
                case 'set_name':(n||x).name=a;return;
                case 'DestroyImmediate':
                case 'Destroy':{
                    if(!isAlive(a))return;
                    const now=name==='DestroyImmediate';
                    if(!now&&b>0){S.delay(null,()=>call('Object','Destroy',null,[a]),b);return}
                    // Mesh and texture assets own renderer state. Release all
                    // their users before considering ScriptableObject lifetime.
                    if(a.$type==='WebCamTexture')return S.ar.camera.web.destroy(a);
                    if(a.$type==='Sprite'&&S.spriteAssets)return S.spriteAssets.dispose(a);
                    if(a.$type==='LightProbes')return S.lightProbes.destroy(a,now);
                    if(a.$type==='Mesh'&&a.users)return S.meshes.destroy(a);
                    if(a.$type==='AudioClip'&&(a.$downloaded||a.$runtime))return S.sounds.releaseClip(a);
                    if(a.$type==='Material'||a.$type==='PhysicsMaterial2D'||a.$type==='PhysicsMaterial'){
                        a.$dead=true;return;
                    }
                    if(a.$type==='CustomRenderTexture'&&S.customTextures)return S.customTextures.destroy(a);
                    if(a.$type==='RenderTexture'&&S.targets)return S.targets.release(a,true);
                    if(a.$volume)return S.compute.images.release(a);
                    if(S.pixels?.pool[a.id]===a)return S.pixels.destroy(a);
                    return S.destroyObject(a,now);
                }
                case 'Instantiate':if(!isAlive(a))throw S.exception('Cannot clone a missing object');
                    if(a.$type==='AnimationClip'&&S.clipPlayer?.edits)return S.clipPlayer.edits.split(a,a.name+'(Clone)',null,null,false,true);
                    if(a.$type==='Sprite'&&S.spriteAssets)return S.spriteAssets.clone(a);
                    if(a.$type==='LightProbes')return S.lightProbes.duplicate(a);
                    if(a.$type==='Mesh'&&a.users)return S.meshes.clone(a);
                    if(a.$type==='Material'){
                        const m=S.visual.asset(a,true);m.name=a.name+'(Clone)';return m;
                    }
                    if(a.$type==='PhysicsMaterial2D'||a.$type==='PhysicsMaterial')return {...a,name:a.name+'(Clone)'};
                    return a.$asset?S.copyAsset(a):S.duplicate(a.$node,args.slice(1),null,a);
                default:{
                    const many=name==='FindObjectsByType'||name==='FindObjectsOfType';
                    const values=generic?args:args.slice(1),type=generic||a;
                    const byType=name==='FindObjectsByType';
                    const sorted=byType?values[values.length-1]===1:name!=='FindAnyObjectByType';
                    const include=!!(byType?values.length>1&&values[0]:values[0]);
                    const hits=[];
                    for(const node of nodes){
                        if(node.dead||node.prefab||!include&&!active(node))continue;
                        // The player filters individual results by DontSaveInEditor,
                        // even when Include is set. Tags and local queries are independent.
                        for(const c of lookup(node,type,false,false))if(!(flags(c)&4)){identity(c);hits.push(c)}
                    }
                    if(sorted)hits.sort((a,b)=>identity(a)-identity(b));
                    return many?hits:hits[0]||null;
                }
            }
        }
        if(type==='GameObject'&&!target) {
            if(name==='GetScene'||name==='InstantiateGameObjects'||name==='SetGameObjectsActive')return S.hierarchy.entities(name,args);
            if(name==='Find')return component(S.find(a),'GameObject');
            if(name==='CreatePrimitive'){
                const k=String(a),template=doc.primitiveTemplates?.[k];
                if(!doc.primitives?.[k])throw S.exception('Primitive type unavailable: '+k);
                const node=S.makeNode({...template,parts:doc.primitives[k],kind:'MeshRenderer',filter:true,filterMesh:doc.primitiveMeshes?.[k]});
                // Older documents stored only draw parts.
                if(!template)call('GameObject','AddComponent',component(node,'GameObject'),[],a===0?'SphereCollider':'BoxCollider');
                return component(node,'GameObject');
            }
            const many=name==='FindGameObjectsWithTag',fill=many&&args.length>1;
            if(fill){
                if(!b)throw S.exception('Results cannot be null','System.ArgumentNullException');
                b.length=0;
                b.$version=(b.$version||0)+1;
            }
            const tag=tagName(a),hits=fill?b:many?[]:null;
            for(const node of nodes)if(node.tag===tag&&active(node)){
                const hit=component(node,'GameObject');
                if(!many)return hit;
                hits.push(hit);
            }
            return fill?undefined:hits;
        }
        if(x?.$filter&&x.$type===type)return S.sounds.filters.call(x,name,args);
        if(S.sounds?.space&&(type==='Audio.AudioMixer'||type==='Audio.AudioMixerSnapshot'))
            return S.sounds.space.mixer(name,x,args);
        if(S.sounds&&(type==='AudioSource'||type==='AudioClip'||type==='AudioListener'||type==='AudioSettings'||
            type==='Audio.AudioMixerGroup'||type==='Audio.AudioMixer'&&name==='FindMatchingGroups'))
            return S.sounds.call(type,name,x,args);
        if(type==='Audio.AudioMixer'){
            const found=Object.prototype.hasOwnProperty.call(x.defaults,a);
            if(name==='GetFloat')S.write(b,found?x.values[a]:0);
            else if(found)x.values[a]=name==='SetFloat'?b:x.defaults[a];
            return +found;
        }
        if(type==='AudioSource') {
            const sound=n.sound;
            if(name==='Play'||name==='PlayOneShot'||name==='Stop'){
                sound.playing=name!=='Stop';
                if(S.adapter.audio)S.adapter.audio(n,name==='PlayOneShot'?a:sound.clip,sound.playing,b===undefined?1:b);
                return;
            }
            if(name==='get_isPlaying')return +sound.playing;
            if(name.startsWith('get_'))return sound[name.slice(4)];
            sound[name.slice(4)]=name==='set_spatialBlend'||name==='set_volume'?clamp(a):a;return;
        }
        if(x&&x.shape&&typeof x.shape==="object"){
            const raw=x.shape;
            if(raw.d2&&/^(?:set_(?:offset|size|radius|direction|edgeRadius|isTrigger|autoTiling|points|pathCount|compositeOperation|usedByComposite)|SetPath|SetPathList|SetPoints|SetCustomShape.*|ClearCustomShapes|GenerateGeometry)$/.test(name)){
                const actor=S.physics.owner(n,true);
                if(actor)actor.body.massDirty=true;
            }
            if(raw.d2&&S.composites&&(
                name.includes('composite')||name.endsWith('usedByComposite')||
                raw.bodyPaths&&['GenerateGeometry','GetCompositedColliders','get_generationType','set_generationType',
                    'get_geometryType','set_geometryType','get_useDelaunayMesh','set_useDelaunayMesh',
                    'get_vertexDistance','set_vertexDistance','get_offsetDistance','set_offsetDistance'].includes(name)))
                return S.composites.call(raw,name,a);
            const axis=raw.capsule===undefined?1:raw.capsule;
            const lateral=['x','y','z'][axis===0?1:0],long=['x','y','z'][axis];
            const vecOut=p=>raw.d2?v2(p.x,p.y):copy(p);
            if(!raw.d2&&/^(set_(center|size|radius|height|direction|enabled|isTrigger|sharedMesh|convex))$/.test(name)){
                const body=S.physics.owner(n,false)?.body;
                if(body)body.massDirty=true;
            }
            switch(name){
                case 'get_enabled':return +!!raw.enabled;
                case 'set_enabled':enabled(type,x,a);return;
                case 'get_autoTiling':return +!!raw.autoTiling;
                case 'set_autoTiling':
                    if(raw.autoTiling!==!!a){raw.autoTiling=!!a;S.slices.retile(n,raw)}
                    return;
                case 'get_usedByEffector':return +!!raw.effector;
                case 'set_usedByEffector':raw.effector=!!a;return;
                case 'get_isTrigger':return +!!raw.trigger;
                case 'set_isTrigger':raw.trigger=!!a;return;
                case 'get_attachedArticulationBody':return component(S.physics.attached(x),'ArticulationBody');
                case 'get_attachedRigidbody':return component(S.physics.attached(x),raw.d2?'Rigidbody2D':'Rigidbody');
                case 'get_bounds':return bounds(n,raw);
                case 'OverlapPoint':return +S.physics.overlapPoint(n,raw,a);
                case 'get_sharedMaterial':return (raw.d2?raw.material2D:raw.material3D)||null;
                case 'set_sharedMaterial':case 'set_material':
                    if(raw.d2)raw.material2D=a;
                    else{raw.material3D=a;raw.bounce=a?.bounciness||0;raw.clonedSurface=name==='set_material'}
                    return;
                case 'get_material':
                    if(!raw.clonedSurface||!raw.material3D||raw.material3D.$dead){
                        raw.material3D=S.physics.surfaceMaterial({...raw.material3D,$dead:false,name:(raw.material3D?.name||'Default')+' (Instance)'});
                        raw.clonedSurface=true;
                    }
                    return raw.material3D;
                case 'get_errorState':return raw.errorState||0;
                case 'get_contactMask':return S.physics.contactMask(x);
                case 'CanContact':return +S.physics.canContact(x,a);
                case 'get_includeLayers':return raw.include||0;
                case 'set_includeLayers':raw.include=a;if(raw.d2)S.physics.refilter();return;
                case 'get_excludeLayers':return raw.exclude||0;
                case 'set_excludeLayers':raw.exclude=a;if(raw.d2)S.physics.refilter();return;
                case 'get_layerOverridePriority':return raw.priority||0;
                case 'set_layerOverridePriority':raw.priority=a;if(raw.d2)S.physics.refilter();return;
                case 'get_contactOffset':return raw.offset3D??S.physics.spatialSettings.contactOffset;
                case 'set_contactOffset':raw.offset3D=Math.max(.000001,a);return;
                case 'get_hasModifiableContacts':return +!!raw.modify;
                case 'set_hasModifiableContacts':raw.modify=!!a;return;
                case 'get_providesContacts':return +!!raw.provides;
                case 'set_providesContacts':raw.provides=!!a;return;
                case 'get_edgeRadius':return raw.edge||0;
                case 'set_edgeRadius':raw.edge=Math.max(0,a);return;
                case 'get_forceSendLayers':return raw.send??-1;
                case 'set_forceSendLayers':raw.send=a;return;
                case 'get_forceReceiveLayers':return raw.receive??-1;
                case 'set_forceReceiveLayers':raw.receive=a;return;
                case 'get_contactCaptureLayers':return raw.capture??-1;
                case 'set_contactCaptureLayers':raw.capture=a;return;
                case 'get_callbackLayers':return raw.callbacks??-1;
                case 'set_callbackLayers':raw.callbacks=a;return;
                case 'get_friction':case 'get_bounciness':case 'get_frictionCombine':case 'get_bounceCombine':{
                    const m=S.physics.coefficients(raw,S.physics.attached(x)?.body);
                    if(m)return m[name.slice(4)];
                    if(name==='get_bounciness')return raw.bounce;
                    return raw[name.slice(4)]??(name==='get_friction'?.4:name==='get_bounceCombine'?4:1);
                }
                case 'get_density':return raw.density??1;
                case 'set_density':{
                    const actor=S.physics.owner(n,true);
                    if(!actor?.body?.autoMass)return;
                    raw.density=Math.max(0,a);
                    if(S.physics.planar)S.physics.planar.refreshMass(actor);
                    return;
                }
                case 'get_shapeCount':return !raw.enabled||raw.merged||raw.empty||!S.active(n)?0:raw.paths?S.physics.shape(n,raw).count:1;
                case 'Raycast':return writeHit(b,S.physics.castCollider(x,a,c));
                case 'get_convex':return +!!raw.convex;
                case 'get_cookingOptions':return raw.cookingOptions??30;
                case 'set_cookingOptions':
                case 'set_convex':case 'get_sharedMesh':case 'set_sharedMesh':return S.cooking.call(raw,name,a);
                case 'ClosestPointOnBounds':{
                    const box=bounds(n,raw);
                    return v(clamp(a.x,box.min.x,box.max.x),clamp(a.y,box.min.y,box.max.y),clamp(a.z,box.min.z,box.max.z));
                }
                case 'ClosestPoint':return raw.empty||!raw.enabled||!active(n)?copy(a):vecOut(S.physics.closest(S.physics.shape(n,raw),v3(a)));
                case 'get_center':case 'get_offset':return vecOut(raw.center);
                case 'set_center':case 'set_offset':raw.center=v3(a);if(raw.autoTiling)S.slices?.retile(n,raw);if(raw.merged||raw.bodyPaths)S.composites?.changed(raw);return;
                case 'get_size':return vecOut(raw.size);
                case 'set_size':raw.size=v3(a);if(raw.autoTiling)S.slices?.retile(n,raw);if(raw.merged)S.composites?.changed(raw);return;
                case 'get_radius':return x.$wheel?raw.radius:raw.size[lateral]*.5;
                case 'set_radius':
                    if(x.$wheel)return S.physics.wheels.call(x,name,a);
                    for(const k of ['x','y','z'])if(k!==long||raw.sphere)raw.size[k]=a*2;
                    if(raw.merged)S.composites?.changed(raw);
                    return;
                case 'get_height':return raw.size[long];
                case 'set_height':raw.size[long]=a;return;
                case 'get_direction':return raw.d2?1-axis:axis;
                case 'set_direction':{
                    const h=raw.size[long],d=raw.size[lateral];
                    raw.capsule=raw.d2?1-a:a;
                    if(!raw.d2){raw.size=v(d,d,d);raw.size[['x','y','z'][a]]=h}
                    else if(raw.merged)S.composites?.changed(raw);
                    return;
                }
                default:
                    if(type==='WheelCollider')return S.physics.wheels.call(x,name,a,b,c);
                    if(raw.paths&&type!=='Component'&&type!=='Object'&&type!=='Behaviour')return polyPathMember(S,raw,name,a,b,second,args);
            }
        }
        if(type==='MonoBehaviour'&&name==='print')return call('Debug','Log',null,args);
        if(!n&&type!=='Material'&&name.startsWith('get_'))return copy(x[name.slice(4)]);
        switch(name){
            case 'get_gameObject':return component(n,'GameObject');
            case 'get_transform':return component(n,'Transform');
            case 'get_tag':return n.tag;
            case 'set_tag':if(tagIds.has(a)||!doc.tags&&a)n.tag=a;return;
            case 'get_layer':return n.layer;
            case 'set_layer':n.layer=a;return;
            case 'CompareTag':return +(n.tag===(a?.$type==='TagHandle'?tagName(a):a));
            // Unity 6.7 standalone players expose neither the authored
            // StaticEditorFlags nor runtime writes to that editor property.
            case 'get_isStatic':return 0;
            case 'set_isStatic':return;
            case 'get_transformHandle':return S.hierarchy.handle(n);
            case 'GetComponentIndex':case 'GetComponentAtIndex':case 'GetComponentCount':{
                const list=S.candidates(n,'Component')||[];
                if(name==='GetComponentCount')return list.length;
                if(name==='GetComponentIndex')return list.indexOf(type==='GameObject'?a:x);
                if(a<0||a>=list.length)throw S.exception('Component index is out of range','System.ArgumentOutOfRangeException');
                const selected=list[a]||null;
                if(selected&&generic&&!S.matches(selected,generic))throw S.exception('Component type does not match','System.InvalidCastException');
                return selected;
            }
            case 'get_didAwake':return +!!x.$awake;
            case 'get_didStart':return +!!x.$started;
            case 'get_useGUILayout':return +(x.$gui??true);
            case 'set_useGUILayout':x.$gui=!!a;return;
            case 'IsDestroying':return +!!n.dying;
            case 'get_sceneCullingMask':return S.i64.make(0,0xe0000000);
            case 'get_active':return +active(n);
            case 'set_active':return S.enable(n,a);
            case 'get_activeSelf':return +n.active;
            case 'get_activeInHierarchy':return +active(n);
            case 'SetActive':return S.enable(n,a);
            case 'get_isActiveAndEnabled':return +(active(n)&&(x.$type==='Light'?n.light.enabled:x.$enabled));
            case 'get_enabled':return +(type==='Renderer'?n.visible:type==='Collider'||x.$type==='Collider2D'?n.shapes[0].enabled:x.$type==='Light'?n.light.enabled:x.$enabled);
            case 'set_enabled':return enabled(type,x,a);
            case 'get_sortingOrder':return type==='Rendering.SortingGroup'?x.order:n.order;
            case 'set_sortingOrder':
                (type==='Rendering.SortingGroup'?x:n).order=a<<16>>16;
                if(x===n.document&&x.renderer){x.order=n.order;x.panel.dirty=true}
                return;
            case 'get_sortAtRoot':return +!!x.root;
            case 'set_sortAtRoot':x.root=!!a;return;
            case 'get_spriteSortPoint':return +!!n.sortPivot;
            case 'set_spriteSortPoint':n.sortPivot=!!a;return;
            case 'get_bounds':return bounds(n);
            case 'get_isTrigger':return +n.shapes[0].trigger;
            case 'set_isTrigger':n.shapes[0].trigger=!!a;return;
            case 'get_attachedArticulationBody':return component(n,'ArticulationBody');
            case 'get_attachedRigidbody':return component(n,type==='Collider2D'?'Rigidbody2D':'Rigidbody');
            case 'GetComponent':case 'GetComponentInParent':case 'GetComponentInChildren':case 'GetComponents':case 'GetComponentsInChildren':case 'GetComponentsInParent':case 'TryGetComponent':{
                if(name==='GetComponent')return singleComponent(n,generic||a,param);
                const flag=generic?a:b;
                const hits=lookup(n,generic||a,name.endsWith('Children'),name.endsWith('Parent'),flag===1||flag===true);
                if(name==='TryGetComponent'){S.write(generic?a:b,hits[0]||null);return +(hits.length>0)}
                if(!name.startsWith('GetComponents'))return hits[0]||null;
                const list=args[args.length-1];
                if(Array.isArray(list)){
                    list.length=0;
                    for(const hit of hits)list.push(hit);
                    list.$version=(list.$version||0)+1;
                    return;
                }
                return hits;
            }
            case 'AddComponent':{
                if(doc.types?.$queries?.Component)S.indexComponents(n);
                const factory=doc.types?.$factory;
                if(!generic){
                    if(!factory||typeof a!=='string'||!Object.prototype.hasOwnProperty.call(factory,a))
                        throw S.exception('Component type was not included in this build');
                    generic=a;
                }
                if(factory?.[generic]?.kind==='script')return S.createBehaviour(n,generic);
                if(generic==='UIElements.UIDocument'||generic==='UIElements.PanelRenderer')return S.toolkit.addDocument(n,generic);
                if(S.ar&&generic.startsWith('XR.ARFoundation.'))return S.ar.add(n,generic);
                if(generic.startsWith('XR.Hands.'))return S.interaction.addHandComponent(n,generic);
                if(generic==='Grid')return S.grid.attach(n);
                if(generic==='Rendering.Universal.PixelPerfectCamera'){
                    if(!n.components.Camera)S.call('GameObject','AddComponent',n.components.GameObject,[],'Camera');
                    return S.cameras.attachGrid(n);
                }
                if(generic==='Rendering.Universal.UniversalAdditionalCameraData'){
                    if(n.universal)return null;
                    if(!n.components.Camera)S.call('GameObject','AddComponent',n.components.GameObject,[],'Camera');
                    return S.cameras.additional(n);
                }
                if(generic==='Skybox')return S.harmonics.attach(n);
                if(generic==='ReflectionProbe'){
                    const item=S.probes.attach(n);
                    S.probes.activate(n,S.active(n));return item;
                }
                if(generic==='Rendering.Volume')return S.post.attach(n);
                if(generic==='Renderer')return null;
                if(generic==='EventSystems.EventSystem')return S.ui.navigation.create(n);
                if(generic==='InputSystem.UI.InputSystemUIInputModule')return S.ui.navigation.modules.create(n);
                if(generic==='XR.Interaction.Toolkit.Interactables.XRInteractableSnapVolume')
                    return S.rig.addVolume(n,generic);
                if(generic==='XR.Interaction.Toolkit.Inputs.Haptics.HapticImpulsePlayer'){
                    const player=n.hapticPlayer=S.attach(n,generic);
                    player.amplitudeMultiplier=1;
                    return player;
                }
                if(generic==='XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster'){
                    if(!n.ui?.canvas)S.canvasUpdates.add(n,'Canvas');
                    return S.interaction.tracked(n);
                }
                if(generic==='UI.GraphicRaycaster'||generic==='EventSystems.PhysicsRaycaster'||generic==='EventSystems.Physics2DRaycaster')
                    return S.ui.raycasters.create(n,generic);
                if(generic==='UI.CanvasScaler'){
                    if(n.components[generic])return n.components[generic];
                    if(!n.components.Canvas)S.canvasUpdates.add(n,'Canvas');
                    const c=S.canvasSpace.attachScaler(n);
                    S.canvasSpace.scaleActive(n,active(n));
                    return c;
                }
                if(generic==='CanvasRenderer'||generic==='RectTransform'||generic==='Canvas'||generic==='CanvasGroup'||
                    generic==='UI.RectMask2D'||generic==='UI.Mask'||S.layout?.supports(generic)||generic==='UI.Image'||generic==='UI.RawImage'||generic==='UI.Text'||S.ui?.controlType(generic))
                    return S.canvasUpdates.add(n,generic);
                if(generic==='SpriteRenderer')return S.spriteAssets.addRenderer(n);
                if(generic==='TextMesh')return S.worldText.attach(n);
                if(generic==='MeshFilter'||generic==='MeshRenderer'||generic==='SkinnedMeshRenderer')return S.meshes.addComponent(n,generic);
                if(generic==='Video.VideoPlayer'&&S.video)return S.video.add(n);
                if(S.sounds?.filters?.supports(generic))return S.sounds.filters.attach(n,generic);
                if(generic==='AudioListener'&&S.sounds?.space)return S.sounds.space.listener(n);
                if(generic==='AudioSource'&&S.sounds){
                    const c=S.sounds.attach(n);
                    S.sounds.enable(c,S.active(n));
                    return c;
                }
                if(generic==='LODGroup')return S.levels.attach(n);
                if(generic==='Terrain')return S.terrain.attach(n,{});
                if(generic==='TerrainCollider')return S.addShape(n,{kind:generic,empty:true});
                if(generic==='MeshCollider'){
                    const c=S.addShape(n,{kind:generic,empty:true,size:[0,0,0]});
                    if(n.components.MeshFilter)S.cooking.call(c.shape,'set_sharedMesh',S.meshes.getMesh(n,false));
                    return c;
                }
                if(generic==='Camera'){
                    if(n.components.Camera)throw S.exception('A Camera is already attached');
                    S.cameras.init(n,{fov:60,size:5,ortho:false,clear:[.192,.302,.475,0],color:false});
                    return S.attach(n,'Camera');
                }
                if(generic==='LineRenderer')return S.lines.add(n);
                if(generic==='TrailRenderer')return S.trails.create(n);
                if(generic==='Light')return S.addLight(n);
                if(generic==='AI.NavMeshAgent'||generic==='AI.NavMeshObstacle')return S.nav.create(n,generic);
                if(generic==='InputSystem.PlayerInputManager'){
                    const manager=S.actions.players.manager;
                    const component=manager.attach(n);
                    manager.hydrate(n);
                    S.actions.activate(n);
                    return component;
                }
                if(generic==='InputSystem.PlayerInput')return S.actions.addPlayer(n);
                if(generic==='Animator'||generic==='Animation')return S.animation.addAnimator(n,generic==='Animation');
                if(generic==='XR.Interaction.Toolkit.Locomotion.Comfort.TunnelingVignetteController')return S.comfort.add(n);
                if(generic==='ParticleSystemForceField')return S.particles.fields.attach(n);
                if(generic==='VFX.VisualEffect')return S.graphs.add(n);
                if(generic==='ParticleSystem')return S.particleApi.addEmitter(n);
                if(generic==='ConstantForce'){
                    if(!n.body)call('GameObject','AddComponent',x,[],'Rigidbody');
                    return S.addConstant(n);
                }
                if(generic.endsWith('Effector2D')||generic==='ConstantForce2D'){
                    if(generic==='ConstantForce2D'&&!n.body)call('GameObject','AddComponent',x,[],'Rigidbody2D');
                    return S.physics.planar.fields.attach(n,{type:generic});
                }
                if(generic.endsWith('Joint')){
                    if(!n.body)call('GameObject','AddComponent',x,[],'Rigidbody');
                    return S.physics.joints3D.add(n,generic);
                }
                if(generic.endsWith('Joint2D')){
                    if(!n.body)call('GameObject','AddComponent',x,[],'Rigidbody2D');
                    return S.physics.planar.joints.add(n,generic);
                }
                const d2=generic.endsWith('2D');
                if(generic==='ArticulationBody')return S.physics.articulations.attach(n);
                if(generic==='Rigidbody'||generic==='Rigidbody2D'){
                    if(n.articulation)return null;
                    if(n.body)return component(n,generic);
                    S.physical.add(n);
                    n.body={d2,massDirty:!d2,velocity:v(),angular:v(),mass:1,drag:0,angularDrag:.05,gravity:1,constraints:0};
                    S.physics.prime([n]);
                    return S.attach(n,generic);
                }
                const capsule=generic.startsWith('Capsule')||generic==='CharacterController';
                const kind={d2,kind:generic,size:[1,capsule?2:1,1],sphere:generic==='SphereCollider'||generic==='CircleCollider2D'};
                if(d2)kind.skin2D=S.physics.simulation.defaultContactOffset;
                if(generic==='CustomCollider2D'){kind.paths=[];kind.custom=[];kind.empty=true}
                if(generic==='PolygonCollider2D'){
                    const points=[];
                    for(let i=0;i<5;i++){const angle=i*Math.PI*.4;points.push(-Math.sin(angle),Math.cos(angle))}
                    kind.paths=[points];
                }
                if(generic==='EdgeCollider2D'){kind.lines=true;kind.paths=[[-.5,0,.5,0]]}
                if(capsule)kind.capsule=1;
                if(!d2){
                    const body=S.physics.owner(n,false)?.body;
                    if(body)body.massDirty=true;
                }
                const collider=S.addShape(n,kind);
                if(kind.d2){
                    const owner=S.physics.owner(n,true);
                    if(owner)owner.body.massDirty=true;
                }
                return collider;
            }
            case 'get_text':return n.label.text;
            case 'set_text':case 'SetText':n.label.text=name==='SetText'?fmt(a,args.slice(1)):a||'';return;
            case 'get_color':case 'GetColor':return copy((n?n.label||n.light||n.parts[0]:x).color);
            case 'set_color':case 'SetColor':(n?n.label||n.light||n.parts[0]:x).color=copy(name==='SetColor'?b:a);return;
            case 'get_intensity':return n.light.intensity;
            case 'set_intensity':n.light.intensity=a;return;
            case 'get_flipX':return +!!n.flipX;
            case 'get_flipY':return +!!n.flipY;
            case 'set_flipX':n.flipX=!!a;return;
            case 'set_flipY':n.flipY=!!a;return;
            case 'StartCoroutine':case 'StartCoroutine_Auto':
                if(a==null||a==='')throw S.exception('Coroutine or method name is missing','System.NullReferenceException');
                return S.coroutine(x,a,b);
            case 'StopCoroutine':
                // null cannot select the anonymous routines, whose internal
                // name is also null. Only StopAllCoroutines targets the set.
                if(a==null)throw S.exception('Coroutine or method name is missing','System.NullReferenceException');
                return S.stopRoutines(x,a);
            case 'StopAllCoroutines':return S.stopRoutines(x);
            case 'Invoke':case 'InvokeRepeating':return S.schedule(x,a,b,c);
            case 'IsInvoking':return S.isInvoking(x,a);
            case 'CancelInvoke':return S.stopTasks(x,a);
            default:throw Error('Missing adapter '+type+'.'+name);
        }
    }
    // Numeric calls dominate transform and IK work. Handle these types
    // before optional packages, object queries and managed collections.
    // Resolve references at the call site, including mutating overloads.
    function vectors(type,name,target,args){
        const x=S.get(target),a=args[0],b=args[1],c=args[2];
        if(name==='OrthoNormalize')return S.writeAxes(a,b,c);
        if(name==='Set'){
            const value=type==='Vector2'?v2(a,b):v(a,b,c);
            if(target?.$ref)S.write(target,value);
            else Object.assign(x,value);
            return;
        }
        if(name==='get_Item'||name==='set_Item'){
            if(a<0||a>=(type==='Vector2'?2:3))throw S.exception('Vector index out of range');
            const key=M.axes[a];
            if(name==='get_Item')return x[key];
            x[key]=b;return;
        }
        const value=M.vector(type,name,x,args);
        if((name==='Normalize'||name==='Scale')&&target&&target.$ref)S.write(target,value);
        return value;
    }
    function quaternion(name,target,args){
        const x=S.get(target),a=args[0],b=args[1];
        if(name==='get_Item'||name==='set_Item'){
            if(a<0||a>=4)throw S.exception('Quaternion index out of range');
            const key=M.axes[a];
            if(name==='get_Item')return x[key];
            x[key]=b;
            if(target?.$ref)S.write(target,x);
            return;
        }
        if(name==='ToAngleAxis'||name==='ToAxisAngle'){
            const radians=name==='ToAxisAngle';
            const pair=M.toAngleAxis(x,radians);
            S.write(radians?b:a,pair.angle);
            S.write(radians?a:b,pair.axis);
            return;
        }
        const value=M.quat(name,x,args);
        if(target?.$ref&&(name==='Normalize'||name.startsWith('Set')||name==='set_eulerAngles'))S.write(target,value);
        return value;
    }
    // System.Math overloads have distinct integer widths, rounding modes,
    // decimal scale and exception contracts. Mathf retains its Unity rules.
    function systemMath(type,name,args,param,sig){
        const [a,b,c]=args,integer=param==='System.Int64'||param==='System.UInt64',decimal=param==='System.Decimal';
        const overflow=()=>{throw S.exception('Integer overflow','System.OverflowException')};
        const single=type==='System.MathF',cast=single?Math.fround:n=>n;
        if(decimal&&['Floor','Ceiling','Truncate','Round','Abs','Sign'].includes(name))
            return S.decimal.call(name,null,args,null,param,sig);
        if(name==='BigMul')return S.i64.op('mul',a,b);
        if(name==='DivRem'){
            if(integer){
                const q=S.i64.op('div',a,b);
                S.write(c,S.i64.op('sub',a,S.i64.op('mul',q,b)));return q;
            }
            if(!b)throw S.exception('Division by zero','System.DivideByZeroException');
            if(a===-2147483648&&b===-1)overflow();
            S.write(c,(a%b)|0);return Math.trunc(a/b)|0;
        }
        if(name==='Abs'){
            if(integer){
                if(S.i64.compare(a,0)>=0)return a;
                const r=S.i64.neg(a);
                if(S.i64.compare(r,0)<0)overflow();
                return r;
            }
            if(param==='System.Int32'&&a===-2147483648||param==='System.Int16'&&a===-32768||
                param==='System.SByte'&&a===-128)overflow();
            return Math.abs(a);
        }
        if(name==='Sign'){
            if(integer)return S.i64.compare(a,0);
            if(Number.isNaN(a))throw S.exception('NaN has no sign','System.ArithmeticException');
            return Math.sign(a)|0;
        }
        if(name==='Min'||name==='Max'||name==='Clamp'){
            const compare=integer?(l,r)=>S.i64.compare(l,r,param==='System.UInt64'):
                decimal?S.decimal.compare:(l,r)=>l-r;
            if(name==='Clamp'){
                if(compare(b,c)>0)throw S.exception('Minimum exceeds maximum','System.ArgumentException');
                return compare(a,b)<0?b:compare(a,c)>0?c:a;
            }
            if(Number.isNaN(a))return a;
            if(name==='Min')return compare(a,b)<0?a:b;
            return (decimal?compare(a,b)>=0:compare(a,b)>0)?a:b;
        }
        if(name==='Round'){
            const hasMode=sig?.endsWith('System.MidpointRounding');
            const mode=hasMode?args[args.length-1]:0,digits=args.length===(hasMode?2:1)?0:b;
            if(digits<0||digits>(single?6:15))throw S.exception('Invalid rounding precision','System.ArgumentOutOfRangeException');
            if(mode!==0&&mode!==1)throw S.exception('Invalid midpoint mode','System.ArgumentException');
            const v=cast(a);
            if(!(Math.abs(v)<(single?1e8:1e16)))return v;
            const f=10**digits,scaled=cast(v*f);
            return cast((mode===1?Math.sign(scaled)*Math.round(Math.abs(scaled)):M.round(scaled))/f);
        }
        if(name==='IEEERemainder'){
            const r=cast(a%b);
            if(!r||!Number.isFinite(r)||!Number.isFinite(b))return r;
            const alt=cast(r-Math.sign(a)*Math.abs(b));
            if(Math.abs(alt)===Math.abs(r)){
                const q=cast(a/b);
                return Math.abs(M.round(q))>Math.abs(q)?alt:r;
            }
            return Math.abs(alt)<Math.abs(r)?alt:r;
        }
        if(name==='Log'&&b!==undefined){
            if(b===1||a!==1&&(b===0||b===Infinity))return NaN;
            return cast(cast(Math.log(a))/cast(Math.log(b)));
        }
        return M.scalar(name,args);
    }
    function scalarMath(type,name,args){
        const a=args[0],b=args[1];
        if(name==='PerlinNoise1D'||name==='PerlinNoise')return perlin(a,b??0);
        if(name==='CorrelatedColorTemperatureToRGB'){
            return M.temperature(S.doc.colorTemperatures||S.doc.forward.temperatures,a);
        }
        // A Single call parameter is rounded before the callee sees
        // the value, including halfway results of a multiplication.
        if((name==='Round'||name==='RoundToInt')&&type!=='System.Math'&&args.length===1)
            return M.scalar(name,[Math.fround(a)]);
        return M.scalar(name,args);
    }
    // Keep frequent queries out of the full engine dispatch path.
    // The type and operation are the same ones the compiler validates.
    // Read the live receiver on every invocation, including byref values.
    // Both direct and PhysicsScene queries use the current physics
    // domain. Keep all overloads on the same hit and output-buffer path.
    function rayQuery(name,args){
        const a=args[0],b=args[1],c=args[2];
        if(name==='Linecast'){
            const out=c?.$ref?c:null,k=out?3:2,direction=sub(b,a);
            return writeHit(out,S.physics.raycast({origin:a,direction},len(direction),args[k],args[k+1]));
        }
        const ray=a.origin?a:{origin:a,direction:b};
        let k=a.origin?1:2;
        const next=args[k];
        const out=next&&(next.$ref||Array.isArray(next))?args[k++]:null;
        const hits=S.physics.cast(ray,args[k],args[k+1],args[k+2]);
        if(name==='RaycastAll')return hits;
        if(name==='RaycastNonAlloc')return writeHits(out,hits);
        return writeHit(out,hits[0]);
    }
    function dispatch(type,name,target,args,generic,param,second){
        // IL can call a value constructor on an existing managed address
        // (typically ldloca followed by call), even for a readonly struct.
        // Construct with the same overload as newobj and commit after
        // success. Base constructors on object instances keep their target.
        if(name==='.ctor'&&target?.$ref){
            const value=dispatch(type,name,null,args,generic,param,second);
            S.write(target,value);
            return value;
        }
        if(type==='Quaternion'){
            if(name!=='.ctor'&&name!=='ToString')return quaternion(name,target,args);
        }else if(type==='Vector3'||type==='Vector2'){
            if(name!=='.ctor'&&name!=='ToString'&&name!=='SmoothDamp')return vectors(type,name,target,args);
        }else if(type==='System.Math'||type==='System.MathF'){
            return systemMath(type,name,args,param,second);
        }else if(type==='Mathf'){
            if(name!=='SmoothDamp'&&name!=='SmoothDampAngle')return scalarMath(type,name,args);
        }
        if(type==='System.String'){
            if(name==='op_Equality')return +(args[0]===args[1]);
            if(name==='op_Inequality')return +(args[0]!==args[1]);
            if(name==='IsNullOrEmpty')return +!args[0];
        }
        if(type==='System.Guid')return S.guids.call(name,target,args);
        if(type==='Transform'){
            const n=S.get(target).$node;
            // Hierarchy queries do not need a pose or an interpolated
            // physics transform. Avoid building either during a UI walk.
            if(name==='get_parent')return component(map[n.parent],'Transform');
            if(name==='Find')return component(S.find(args[0],n),'Transform');
            return transform(n,name,args,second);
        }
        if(type==='Component'||type==='GameObject'){
            if(name==='get_transform')return component(S.get(target).$node,'Transform');
            if(name==='get_gameObject')return component(S.get(target).$node,'GameObject');
            if(name==='GetComponent')return singleComponent(S.get(target).$node,generic||args[0],param);
        }
        if(type==='UI.Image'&&(name==='set_sprite'||name==='get_sprite')&&S.ui?.pictures)
            return S.ui.pictures.call(S.get(target).$node,name,args);
        if(type==='UI.Text'&&(name==='get_text'||name==='set_text')&&S.typography)
            return S.typography.call(type,name,S.get(target),args[0]);
        if(S.actions&&type.startsWith('InputSystem.')&&!type.startsWith('InputSystem.UI.'))
            return S.actions.call(type,name,S.get(target),args,generic,target,param);
        if(name==='Invoke'&&type.startsWith('Events.UnityEvent')){
            const x=S.get(target);
            if(x?.signals)return S.listen(x,name,args);
        }
        if(type==='Physics'&&(name==='Raycast'||name==='RaycastAll'||name==='RaycastNonAlloc'||name==='Linecast'))
            return rayQuery(name,args);
        if(type==='RaycastHit'){
            const x=S.get(target),a=args[0];
            switch(name){
                case 'set_point':case 'set_normal':case 'set_distance':x[name.slice(4)]=copy(a);return;
                case 'set_barycentricCoordinate':{
                    // Unity accepts x and y as the two stored coordinates.
                    // The getter prepends the remaining weight, even if
                    // the caller supplied a vector whose sum is not one.
                    x.barycentricCoordinate=v(1-Math.fround(a.x+a.y),a.x,a.y);
                    if(x.uvAt){
                        x.textureCoord=x.uvAt(x.barycentricCoordinate,false);
                        x.textureCoord2=x.uvAt(x.barycentricCoordinate,true);
                    }
                    return;
                }
                case '.ctor':{const h=S.zero('RaycastHit');if(target?.$ref)S.write(target,h);return h}
                case 'get_colliderEntityId':return x.collider?S.entityId(x.collider):{$type:'EntityId',$struct:true,[S.doc.entityBits===64?'m_rawData':'m_Data']:0};
                case 'get_articulationBody':return x.collider?component(S.physics.attached(x.collider),'ArticulationBody'):null;
                case 'get_colliderInstanceID':return x.collider?identity(x.collider):0;
                case 'get_textureCoord':case 'get_textureCoord2':
                    return x.uvAt?x.uvAt(x.barycentricCoordinate,name==='get_textureCoord2'):copy(x[name.slice(4)]);
                case 'get_lightmapCoord':{
                    if(!x.collider)throw S.exception('RaycastHit has no collider','System.NullReferenceException');
                    const uv=x.uvAt?x.uvAt(x.barycentricCoordinate,true):x.textureCoord2,owner=x.transform?.$node,st=owner?.lightmapST||owner?.raw.lightmapST;
                    return st?v2(uv.x*st[0]+st[2],uv.y*st[1]+st[3]):copy(uv);
                }
            }
            return copy(x[name.slice(4)]);
        }
        if(type==='ParticleSystemForceField'||type==='ParticleSystem'||type.startsWith('ParticleSystem+')){
            const x=S.get(target);
            return S.particleApi?S.particleApi.call(type,name,target,x,args):S.particles.call(type,name,x,args);
        }
        if(S.curves&&(type==='AnimationCurve'||type==='Keyframe'||type==='Gradient'||type==='GradientColorKey'||type==='GradientAlphaKey'))
            return S.curves.call(type,name,target,args);
        if(name==='AddComponent'&&type==='GameObject'&&S.reserveIdentities){
            const node=S.get(target)?.$node;
            try{return call(type,name,target,args,generic,param,second)}
            finally{if(node&&!node.dead)S.reserveIdentities(node)}
        }
        return call(type,name,target,args,generic,param,second);
    }
    return dispatch;
}
