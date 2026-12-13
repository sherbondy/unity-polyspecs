// The scene document is data only. The method table comes from the local
// export, never from a preview socket. A tick budget catches runaway scripts.
function polyScene(doc,program,adapter={},native=null) {
    if(doc.v!==1)throw Error('PolySpecs protocol version mismatch');
    const M=polyMath();
    const {vec,ar,v,v2,q,color,add,sub,mul,div,scale,rotate,product,inv,copy,qnorm,axes,euler,angles}=M;
    const map=Object.create(null),nodes=[],hooks=doc.types||{},input={point:v2(.5,.5),held:false,down:false,up:false};
    const time={deltaTime:0,fixedDeltaTime:doc.dt||.02,unscaledDeltaTime:0,time:0,unscaledTime:0,frameCount:0,timeScale:1,realtimeSinceStartup:0,fixedTime:0};
    const S={nodes,map,world,move,turn,active,hook,component,input,time,native,doc,adapter,
        v,v2,q,color,clamp:M.clamp,
        gravity:vec(doc.gravity||[0,-9.81,0]),gravity2:vec(doc.gravity2D||[0,-9.81]),
        statics:Object.assign(Object.create(null),doc.statics),inbox:Object.create(null),
        decode,makeNode,duplicate,dispose,enable,detach,childNodes,find,delay,coroutine,stopTasks,reset,receive};
    // Keep infrequent hierarchy changes off the fixed/render update path.
    // Sets retain creation order and tolerate additions during callbacks.
    const phases={FixedUpdate:new Set(),Update:new Set(),LateUpdate:new Set()};
    const scripted=new Set(),clips=new Set(),animated=new Set(),physical=new Set();
    const visible=new Set(),hidden=new Set();
    let tree=0,removed=false,loading=true,stamp=0,reading=false;
    function rawActive(n,on){if(n.active!==!!on){n.active=!!on;tree++}}
    function indexVisibility(n,on){
        if(on){
            visible.add(n);hidden.delete(n);
        }else if(visible.delete(n)&&adapter.sync)hidden.add(n);
        if(S.ui&&n.ui)S.ui.visibility(n,on);
    }
    // A hit-test or clipping pass reads a consistent hierarchy. Never carry
    // this shortcut past callbacks that can change a transform.
    function readSpace(fn){
        if(reading)return fn();
        reading=true;stamp++;
        try{return fn()}finally{reading=false}
    }
    Object.assign(S,{rawActive,readSpace,visible,hidden,animated,physical});
    const physics=polyPhysics(M,S);
    S.physics=physics;
    S.visual=polyVisual(M,S);
    if(typeof polyLines==='function')S.lines=polyLines(M,S);
    S.primary=pointer;
    let accumulator=0,initialFixed=true,depth=0,budget=100000,serial=1,paused=false,restarting=false;
    let tasks=[],pending=[];
    function reset(){restarting=true}
    // Never swallow platform limitations or the recursion / work budgets.
    function exception(value){
        if(value instanceof Error)return value;
        const e=Error(value==null?'Null exception':String(value));e.managed=true;return e;
    }
    function catchable(e){
        return !!e&&(e.managed===true||e instanceof TypeError||
            /^(Null reference at |Array bounds |Array length out of range|Division by zero|Integer overflow|LineRenderer point outside range)/.test(e.managedMessage||e.message||''));
    }
    function step(){if(--budget<0)throw Error('C# instruction budget exceeded')}
    function run(id,args) {
        if(id==null||!program[id])throw Error('Unknown C# method '+id);
        if(depth>=96)throw Error('Recursion limit');
        depth++;
        try {return program[id](S,args)}
        catch(error) {
            if(!error.polyMethod) {
                error.polyMethod=doc.symbols&&doc.symbols[id]||String(id);
                error.managedMessage=error.message;
                error.message=error.polyMethod+': '+error.message;
            }
            throw error;
        } finally {depth--}
    }
    // Store method indices and receiver references, never source strings. Snapshot
    // each invocation list so that listeners can edit subscriptions during calls.
    function methods(fn){return fn?fn.chain||[fn]:[]}
    function same(a,b){return a.id===b.id&&a.receiver===b.receiver}
    function combine(left,right,subtract=false){
        const a=methods(left).slice(),b=methods(right);
        if(!subtract)a.push(...b);
        else if(b.length)for(let i=a.length-b.length;i>=0;i--){
            if(b.every((item,j)=>same(item,a[i+j]))){a.splice(i,b.length);break}
        }
        return a.length>1?{chain:a}:a[0]||null;
    }
    function broadcast(fn,args){
        let result;
        for(const entry of methods(fn)){
            const owner=entry.receiver;
            if(owner&&owner.$node&&owner.$node.dead)continue;
            const list=owner?[owner]:[];
            const values=entry.constant!==undefined?[entry.constant]:entry.args!==0?args:[];
            if(entry.builtin)result=S.call(entry.builtin[0],entry.builtin[1],owner,values);
            else result=run(entry.id,list.concat(values));
        }
        return result;
    }
    function signal(source,key,args=[]){
        const list=source.events&&source.events[key];
        if(list)for(const entry of list.slice())broadcast(entry,args);
    }
    function listen(event,name,args){
        const list=event.signals[event.key]||(event.signals[event.key]=[]);
        if(name==='AddListener')list.push(args[0]);
        else if(name==='Invoke')signal({events:event.signals},event.key,args);
        else for(let i=list.length-1;i>=0;i--)
            if(!list[i].persistent&&(name==='RemoveAllListeners'||same(list[i],args[0])))list.splice(i,1);
    }
    Object.assign(S,{combine,broadcast,signal,listen});
    function make(type,id,args,next) {
        const obj=Object.create(null);obj.$type=type;obj.$next=next;
        run(id,[obj].concat(args));return obj;
    }
    function zero(type) {
        if(type==='Pose')return {position:v(),rotation:q(0,0,0,0)};
        if(type==='Vector2')return v2();
        if(type==='Vector3')return v();
        if(type==='Quaternion')return q(0,0,0,0);
        if(type==='Color')return color(0,0,0,0);
        return Object.create(null);
    }
    function get(x){return x&&x.$ref?x.owner[x.key]:x}
    function set(owner,key,value){if(!owner)throw Error('Null reference at '+key);owner[key]=copy(value)}
    function ref(owner,key){return {$ref:true,owner,key}}
    function write(r,value){if(!r||!r.$ref)throw Error('Expected reference');set(r.owner,r.key,value)}
    function field(owner,key,fallback){if(!owner)throw Error('Null reference at '+key);return own(owner,key)?copy(owner[key]):fallback}
    function own(o,k){return Object.prototype.hasOwnProperty.call(o,k)}
    function truth(x){return x!==null&&x!==undefined&&x!==0&&x!==false}
    function divide(x,y,unsigned,remainder){
        x=unsigned?x>>>0:x|0;y=unsigned?y>>>0:y|0;
        if(y===0)throw Error('Division by zero');
        if(!remainder&&x===-2147483648&&y===-1)throw Error('Integer overflow');
        return remainder?(x%y)|0:unsigned?(x/y)>>>0:(x/y)|0;
    }
    function initializeArray(dst,values){
        if(!Array.isArray(values)||dst.length!==values.length)throw Error('Array initializer size');
        for(let i=0;i<values.length;i++)dst[i]=values[i];
    }
    function array(count,def){
        if(count<0||count>1000000||!Number.isInteger(count))throw Error('Array length out of range');
        return Array.from({length:count},()=>copy(def));
    }
    function at(arr,k){if(!arr||k<0||k>=arr.length)throw Error('Array bounds '+k);return copy(arr[k])}
    function put(arr,k,value){at(arr,k);arr[k]=copy(value)}
    function as(obj,type){return !obj?null:obj.$type===type||obj.shape&&(obj.shape.d2?'Collider2D':'Collider')===type||obj.$node&&component(obj.$node,type)===obj?obj:null}
    function enumName(type,value){
        const key=get(value),table=hooks.$enums?.[type];
        return table&&own(table,key)?table[key]:String(key);
    }
    Object.assign(S,{exception,catchable,enumName,step,run,make,zero,truth,divide,initializeArray,get,set,ref,write,field,array,at,put,as,val:copy,call:polyBindings(M,S)});
    if(typeof polySpatial!=='undefined'&&doc.xr)S.spatial=polySpatial(M,S);
    if(typeof polyHandShapes!=='undefined'&&S.spatial&&doc.xr.limits)S.handShapes=polyHandShapes(M,S);
    if(typeof polyXRRig!=='undefined'&&S.spatial&&doc.xr.rig)S.rig=polyXRRig(M,S);
    if(typeof polyInteraction!=='undefined'&&S.spatial)S.interaction=polyInteraction(M,S);
    if(typeof polyAnimation!=='undefined'&&doc.animation)S.animation=polyAnimation(M,S);
    if(typeof polyUI!=='undefined'&&doc.ui)S.ui=polyUI(M,S);
    if(typeof polyActions!=='undefined'&&doc.input)S.actions=polyActions(M,S);
    const records=doc.assets||[];
    const assets=records.map(a=>Object.assign(Object.create(null),{$asset:true,$type:a.type,name:a.name}));
    S.assets=assets;
    function copyAsset(original){
        if(original.$dead)throw Error('Cannot clone destroyed asset');
        const clone=Object.assign(Object.create(null),{$asset:true,$type:original.$type,name:original.name+'(Clone)',$clone:true});
        const copyValue=item=>{
            if(!item||typeof item!=='object'||item.$node||item.$asset||item.$type)return item;
            if(Array.isArray(item))return item.map(copyValue);
            const result=Object.create(null);
            for(const key of Object.keys(item))result[key]=copyValue(item[key]);
            return result;
        };
        for(const key of Object.keys(original))if(!key.startsWith('$')&&key!=='name')clone[key]=copyValue(original[key]);
        invoke(clone,'Awake');invoke(clone,'OnEnable');
        return clone;
    }
    function freeAsset(item,seconds=0){
        if(!item.$clone)throw Error('Only runtime copies of asset objects can be destroyed');
        if(item.$dead)return;
        if(seconds>0){delay(null,()=>freeAsset(item),seconds);return}
        item.$dead=true;
        invoke(item,'OnDisable');invoke(item,'OnDestroy');
    }
    Object.assign(S,{copyAsset,freeAsset});
    function listeners(list,remap){
        return list.map(e=>{
            const entry={receiver:decode(e.target,remap),id:e.method,persistent:true,args:e.args,builtin:e.builtin};
            if(own(e,'constant'))entry.constant=decode(e.constant,remap);
            return entry;
        });
    }
    S.listeners=listeners;
    function decode(value,remap) {
        if(value===null||typeof value!=='object')return value;
        if(value.$asset!==undefined)return assets[value.$asset];
        if(value.$event)return {signals:{Invoke:listeners(value.$event,remap)},key:'Invoke'};
        if(value.$action!==undefined)return S.actions.at(value.$action);
        if(value.$v)return vec(value.$v);
        if(value.$c)return color(...value.$c);
        if(value.$id!==undefined){
            const node=map[remap&&remap[value.$id]||value.$id];
            if(value.$gesture!==undefined&&node&&node.gestures)return node.gestures[value.$gesture]||null;
            if(value.$shape!==undefined&&node&&node.shapes&&node.shapes[value.$shape])return node.shapes[value.$shape].component;
            return component(node,value.kind);
        }
        if(value.$material)return S.visual.asset(value.$material);
        if(value.$sprite!==undefined)return S.visual.sprites[value.$sprite]||null;
        if(value.$texture)return S.visual.texture(value.$texture);
        if(value.$sound)return value.$sound;
        if(Array.isArray(value))return value.map(x=>decode(x,remap));
        const result=Object.create(null);
        for(const k of Object.keys(value))result[k]=decode(value[k],remap);
        return result;
    }
    function world(n,level=0) {
        if(level>128)throw Error('Scene hierarchy depth or cycle');
        if(reading&&n.stamp===stamp)return n.worldCache.value;
        // Animation tracks can write individual axes in place. Compare the
        // numbers as well as the parent snapshot so a late pose change or
        // a same-frame reparent can never reuse a stale world transform.
        const parent=map[n.parent],w=parent?world(parent,level+1):null;
        const p=n.p,q=n.q,s=n.s,c=n.worldCache;
        if(reading)n.stamp=stamp;
        if(c&&c.parent===w&&c.px===p.x&&c.py===p.y&&c.pz===p.z&&
            c.qx===q.x&&c.qy===q.y&&c.qz===q.z&&c.qw===q.w&&
            c.sx===s.x&&c.sy===s.y&&c.sz===s.z)return c.value;
        const value=w?{p:add(w.p,rotate(w.q,mul(w.s,p))),q:product(w.q,q),s:mul(w.s,s)}:
            {p:copy(p),q:copy(q),s:copy(s)};
        n.worldCache={parent:w,px:p.x,py:p.y,pz:p.z,qx:q.x,qy:q.y,qz:q.z,qw:q.w,sx:s.x,sy:s.y,sz:s.z,value};
        return value;
    }
    function move(n,p){
        if(!map[n.parent]){n.p=copy(p);return}
        const w=world(map[n.parent]);n.p=div(rotate(inv(w.q),sub(p,w.p)),w.s);
    }
    function turn(n,q){n.q=map[n.parent]?product(inv(world(map[n.parent]).q),q):copy(q)}
    function active(n){
        if(!n)return true;
        if(n.treeVersion===tree)return n.on;
        let p=n,hops=0,on=true;
        while(p){
            if(p.treeVersion===tree){on=p.on;break}
            if(!p.active||p.prefab||p.dead){on=false;break}
            p=map[p.parent];if(++hops>128)throw Error('Scene cycle');
        }
        n.treeVersion=tree;n.on=on;
        return on;
    }
    // A child can be added, reparented or destroyed inside an activation
    // callback. Iterate snapshots so that callbacks cannot skip siblings.
    const children=new Map();
    function link(n){
        if(!n.parent)return;
        let bucket=children.get(n.parent);
        if(!bucket)children.set(n.parent,bucket=new Set());
        bucket.add(n);
    }
    function unlink(n){
        const bucket=children.get(n.parent);if(!bucket)return;
        bucket.delete(n);if(!bucket.size)children.delete(n.parent);
    }
    function childNodes(n){return Array.from(children.get(n.id)||[])}
    function find(path,root=null) {
        const parts=path.split('/').filter(Boolean);
        for(const part of parts) {
            const pool=root?childNodes(root):nodes.filter(active);
            root=pool.find(n=>n.name===part);
            if(!root)return null;
        }
        return root;
    }
    function component(n,type){
        if(!n||n.dead)return null;
        if(type==='RectTransform')type='Transform';
        if(type==='Renderer'){
            if(n.kind!=='MeshRenderer'&&n.kind!=='SpriteRenderer'&&n.kind!=='SkinnedMeshRenderer'&&n.kind!=='LineRenderer')return null;
            type=n.kind;
        }
        if(type==='UI.Selectable')return n.control||null;
        if(type==='UI.Graphic'){
            if(!['UI.Image','UI.RawImage','UI.Text','TMPro.TMP_Text'].includes(n.kind))return null;
            type=n.kind;
        }
        if(type==='TMPro.TextMeshProUGUI'||type==='TMPro.TextMeshPro')type='TMPro.TMP_Text';
        if(n.shapes&&type&&type.includes('Collider')){
            const hit=n.shapes.find(c=>c.kind===type||(c.d2?'Collider2D':'Collider')===type);
            return hit?hit.component:null;
        }
        if(!type)return null;
        if(S.interaction&&S.interaction.component(n,type))return S.interaction.component(n,type);
        return n.components[type]||null;
    }
    function attach(n,type) {
        const c=Object.create(null);c.$node=n;c.$type=type;c.$enabled=true;n.components[type]=c;return c;
    }
    S.attach=attach;
    function addShape(n,raw){
        physical.add(n);
        const list=n.shapes||(n.shapes=[]);
        const value=Object.assign({enabled:true,trigger:false,bounce:0},raw,{index:list.length,
            center:vec(raw.center||[0,0,0]),size:vec(raw.size||[1,1,1])});
        value.kind=raw.kind||(raw.d2?(raw.sphere?'CircleCollider2D':raw.capsule!==undefined?'CapsuleCollider2D':'BoxCollider2D'):
            raw.sphere?'SphereCollider':raw.capsule!==undefined?'CapsuleCollider':'BoxCollider');
        const c=value.component=Object.create(null);
        c.$node=n;c.$type=value.kind;c.shape=value;c.$enabled=!!value.enabled;
        list.push(value);
        return c;
    }
    S.addShape=addShape;
    function makeNode(raw) {
        const id=raw.id!==undefined?raw.id:serial++;
        if(id===0||map[id]||nodes.length>=16384)throw Error('Invalid or duplicate object id '+id);
        serial=Math.max(serial,id+1);
        const n={id,parent:raw.parent||0,name:raw.name||'GameObject',tag:raw.tag||'Untagged',layer:raw.layer||0,
            p:vec(raw.p||[0,0,0]),q:vec(raw.q||[0,0,0,1]),s:vec(raw.s||[1,1,1]),
            active:raw.active!==false,visible:raw.visible!==false,kind:raw.kind,rect:raw.rect,order:raw.order||0,
            prefab:!!raw.prefab,components:Object.create(null),scripts:[],raw,flipX:raw.flipX,flipY:raw.flipY};
        nodes.push(n);map[id]=n;link(n);tree++;
        if(raw.clip)clips.add(n);
        if(raw.animator)animated.add(n);
        if(raw.body)physical.add(n);
        attach(n,'GameObject');attach(n,'Transform');
        if(raw.camera)attach(n,'Camera');
        if(raw.skin)n.skin=raw.skin;
        if(raw.parts)n.parts=raw.parts.map(p=>Object.assign({},p,{color:color(...p.color)}));
        S.visual.init(n,raw);
        if(raw.line)S.lines.load(n,raw.line);
        if(raw.label)n.label=Object.assign({},raw.label,{color:color(...raw.label.color)});
        if(raw.kind)attach(n,raw.kind);
        if(raw.animator&&S.animation)S.animation.attach(n,raw.animator);
        if(raw.button!==undefined){attach(n,'UI.Button');n.button=raw.button}
        if(raw.light){attach(n,'Light');n.light=Object.assign({},raw.light,{color:color(...raw.light.color)})}
        if(raw.sound){attach(n,'AudioSource');n.sound=Object.assign({playing:false},raw.sound)}
        if(raw.body){
            attach(n,raw.body.d2?'Rigidbody2D':'Rigidbody');
            n.body=Object.assign({velocity:v(),angular:v(),mass:1,drag:0,angularDrag:0,gravity:1,constraints:0},raw.body);
        }
        for(const data of raw.shapes||[])addShape(n,data);
        if(S.interaction)S.interaction.attach(n,raw);
        if(S.rig)S.rig.attach(n,raw);
        if(S.actions)S.actions.attach(n,raw);
        if(S.ui)S.ui.attach(n,raw);
        if(raw.scripts)for(const record of raw.scripts){
            const script=attach(n,record.type);script.$enabled=record.enabled;
            n.scripts.push(script);scripted.add(n);
            const table=hooks[record.type];
            if(table)for(const key of Object.keys(phases))if(table[key]!==undefined)phases[key].add(n);
        }
        if(!loading)indexVisibility(n,active(n));
        return n;
    }
    function hydrate(n,remap) {
        n.scripts.forEach((script,i)=>Object.assign(script,decode(n.raw.scripts[i].fields,remap)));
        if(n.animator)S.animation.prepare(n.animator,remap);
        if(S.interaction)S.interaction.hydrate(n,remap);
        if(S.rig)S.rig.hydrate(n,remap);
        if(S.ui)S.ui.hydrate(n,remap);
        n.click=(n.raw.click||[]).map(c=>({target:decode(c.target,remap),method:c.method}));
    }
    function duplicate(original,args) {
        if(!original||original.dead)throw Error('Instantiate requires an existing object');
        const remap=Object.create(null),created=[];
        // Only traverse the original subtree. Newly allocated ids start
        // at the watermark, including if we clone below our own child.
        const watermark=serial;
        function clone(n,parent) {
            const raw=Object.assign({},n.raw,{id:serial++,parent,prefab:false,name:n.name,active:n.active,p:ar(n.p),q:ar(n.q),s:ar(n.s)});
            if(n.parts)raw.parts=n.parts.map(({material,source,overrides,...p})=>Object.assign({},p,{color:ar(p.color)}));
            if(n.line)raw.line=S.lines.serialize(n);
            if(n.sprite!==undefined)raw.sprite=n.sprite?n.sprite.index:-1;
            if(n.shapes)raw.shapes=n.shapes.map(c=>Object.assign({},c,{center:ar(c.center),size:ar(c.size),component:null}));
            remap[n.id]=raw.id;
            const child=makeNode(raw);created.push(child);
            for(const sub of childNodes(n))if(sub.id<watermark&&!sub.dead)clone(sub,child.id);
            return child;
        }
        const parent=args.find(x=>x&&x.$type==='Transform');
        const root=clone(original,parent?parent.$node.id:0);
        root.name+='(Clone)';
        for(const n of created){
            if(n.raw.clip)n.raw.clip=Object.assign({},n.raw.clip,{tracks:n.raw.clip.tracks.map(t=>Object.assign({},t,{id:remap[t.id]||t.id}))});
            if(n.skin)n.skin={bones:n.skin.bones.map(id=>remap[id]||id),root:remap[n.skin.root]||n.skin.root};
            hydrate(n,remap);
        }
        if(args[0]&&args[0].x!==undefined){move(root,args[0]);turn(root,args[1])}
        else if(!parent||args[1]){const w=world(original);move(root,w.p);turn(root,w.q)}
        for(const n of created)activate(n);
        return root;
    }
    function detach(n,parent,keep) {
        for(let p=parent;p;p=map[p.parent])if(p===n)throw Error('Cannot parent an ancestor to a descendant');
        const w=world(n);
        const next=parent?parent.id:0;
        if(n.parent===next)return;
        const wasActive=active(n);
        unlink(n);n.parent=next;link(n);tree++;
        if(keep){move(n,w.p);turn(n,w.q);n.s=parent?div(w.s,world(parent).s):w.s}
        if(wasActive!==active(n))refreshTree(n);
    }
    function invoke(script,name,args=[]) {
        const method=own(hooks,script.$type)?hooks[script.$type][name]:undefined;
        if(method===undefined)return;
        const result=run(method,[script].concat(args));
        if(name==='Start'&&result&&result.$next>=0)coroutine(script,result);
    }
    function hook(n,name,args) {
        if(!n.scripts.length||!active(n))return;
        for(const s of n.scripts)if(s.$enabled)invoke(s,name,args);
    }
    function activate(n) {
        const on=active(n);
        indexVisibility(n,on);
        if(!on&&S.interaction)S.interaction.deactivate(n);
        if(S.actions)S.actions.activate(n);
        for(const s of n.scripts){
            if(on&&!s.$awake){s.$awake=true;invoke(s,'Awake')}
            const should=on&&s.$enabled&&active(n);
            if(should!==!!s.$running){s.$running=should;invoke(s,should?'OnEnable':'OnDisable')}
        }
    }
    function refreshTree(n){
        if(n.dead)return;
        activate(n);
        for(const child of childNodes(n))if(child.parent===n.id)refreshTree(child);
    }
    function enable(n,on){
        if(n.active===!!on)return;
        rawActive(n,on);
        refreshTree(n);
    }
    function dispose(n,seconds=0) {
        if(!n||n.dead||n.dying)return;
        if(seconds>0){delay(null,()=>dispose(n),seconds);return}
        n.dying=true;
        for(const child of childNodes(n))dispose(child);
        for(const s of n.scripts){if(s.$running)invoke(s,'OnDisable');if(s.$awake)invoke(s,'OnDestroy');stopTasks(s)}
        if(S.interaction)S.interaction.dispose(n);
        if(S.rig)S.rig.dispose(n);
        if(S.ui)S.ui.dispose(n);
        S.visual.release(n);
        n.dead=true;unlink(n);children.delete(n.id);tree++;removed=true;
        visible.delete(n);hidden.delete(n);
        physical.delete(n);clips.delete(n);animated.delete(n);scripted.delete(n);
        for(const phase of Object.values(phases))phase.delete(n);
        if(adapter.destroy)adapter.destroy(n);
        delete map[n.id];
    }
    function delay(owner,fn,seconds,label='') {
        const task={owner,fn,at:time.time+seconds,label};tasks.push(task);return task;
    }
    function stopTasks(owner,label){tasks=tasks.filter(t=>t.owner!==owner||label!==undefined&&label!==t.label)}
    function coroutine(owner,obj) {
        function advance(){
            if(run(obj.$next,[obj])){
                const current=obj['<>2__current'];
                delay(owner,advance,current&&current.seconds||0);
            }
        }
        advance();return obj;
    }
    function receive(topic,value) {
        if(typeof topic!=='string'||!topic||topic.length>64||typeof value!=='string'||value.length>4096)return false;
        if(!own(S.inbox,topic)&&Object.keys(S.inbox).length>=128)return false;
        if(pending.length>=256)return false;
        S.inbox[topic]=value;pending.push([topic,value]);return true;
    }
    function pointer(x,y,pressed,target=0){
        if(!Number.isFinite(x)||!Number.isFinite(y))return;
        input.point=v2(M.clamp(x),M.clamp(y));
        if(pressed&&!input.held){input.down=true;input.target=target}
        if(!pressed&&input.held)input.up=true;
        input.held=!!pressed;
    }
    function animate(n){
        const clip=n.raw.clip;
        if(!clip||clip.time<=0)return;
        const t=clip.loop?time.time%clip.time/clip.time:Math.min(1,time.time/clip.time);
        const rotations=Object.create(null);
        for(const track of clip.tracks){
            const node=map[track.id];if(!node)continue;
            const [prop,k]=track.key.split('.'),a=track.values;
            const at=t*(a.length-1),i=Math.floor(at),value=M.mix(a[i],a[Math.min(i+1,a.length-1)],at-i);
            if(prop==='localEulerAnglesRaw'){
                if(!rotations[node.id])rotations[node.id]=angles(node.q);
                rotations[node.id][k]=value;
            } else node[prop==='m_LocalPosition'?'p':prop==='m_LocalScale'?'s':'q'][k]=value;
        }
        for(const id in rotations)map[id].q=euler(rotations[id]);
        for(const track of clip.tracks)if(map[track.id]&&track.key.startsWith('m_LocalRotation'))map[track.id].q=qnorm(map[track.id].q);
    }
    function pause(value){
        if(paused===value)return;
        paused=value;budget=100000;
        for(const n of nodes){hook(n,'OnApplicationPause',[+value]);hook(n,'OnApplicationFocus',[+!value])}
        if(S.spatial&&paused){
            for(let slot=0;slot<3;slot++)S.spatial.update({slot,cancel:true});
            if(S.rig)S.rig.modalitiesChanged();
            S.spatial.updateHands(0);
            if(S.interaction)S.interaction.tick();
            S.spatial.finish();
        }
        if(paused&&S.ui)S.ui.reset();
        input.held=input.down=input.up=false;
    }
    function tick(dt) {
        if(paused||!Number.isFinite(dt)||dt<0)return;
        budget=100000;
        time.frameCount++;
        time.unscaledDeltaTime=Math.min(.1,dt);time.unscaledTime+=time.unscaledDeltaTime;time.realtimeSinceStartup+=dt;
        time.deltaTime=time.timeScale*time.unscaledDeltaTime;time.time+=time.deltaTime;
        if(S.rig){S.rig.modalitiesChanged();S.rig.poses()}
        for(const n of scripted)if(active(n))for(const s of n.scripts)if(s.$enabled&&!s.$started){s.$started=true;invoke(s,'Start')}
        for(const msg of pending.splice(0))for(const n of nodes)hook(n,'OnLensMessage',msg);
        if(S.spatial)S.spatial.updateHands(0);
        if(S.actions)S.actions.tick();
        if(S.ui)S.ui.tick();
        if(S.interaction)S.interaction.tick();
        if(input.down) {
            for(const n of nodes)hook(n,'OnLensTap',[input.point]);
            const hit=map[input.target];
            if(hit&&active(hit)){
                hook(hit,'OnMouseDown');
                if(hit.button)for(const action of hit.click)if(action.target)run(action.method,[action.target]);
            }
        }
        if(input.up&&map[input.target])hook(map[input.target],'OnMouseUp');
        const due=tasks.filter(t=>t.at<=time.time);tasks=tasks.filter(t=>t.at>time.time);
        for(const task of due)if(!task.owner||active(task.owner.$node))task.fn();
        accumulator=Math.min(accumulator+time.deltaTime,time.fixedDeltaTime*6);
        const frame=time.deltaTime,now=time.time,unscaled=time.unscaledDeltaTime;
        // Unity runs the first physics phase at fixed time zero. FixedUpdate
        // and contact callbacks observe the fixed clock even on catch-up ticks.
        while((initialFixed&&frame>0)||accumulator+1e-10>=time.fixedDeltaTime){
            if(initialFixed)initialFixed=false;
            else {time.fixedTime+=time.fixedDeltaTime;accumulator-=time.fixedDeltaTime}
            time.deltaTime=time.fixedDeltaTime;time.time=time.fixedTime;
            time.unscaledDeltaTime=time.fixedDeltaTime/Math.max(1e-7,time.timeScale);
            for(const n of phases.FixedUpdate)hook(n,'FixedUpdate');
            if(S.animation)S.animation.tick(true);
            physics.step(time.fixedDeltaTime);
        }
        time.deltaTime=frame;time.time=now;time.unscaledDeltaTime=unscaled;
        for(const n of phases.Update)hook(n,'Update');
        if(S.animation)S.animation.tick(false);
        for(const n of clips)if(active(n))animate(n);
        for(const n of phases.LateUpdate)hook(n,'LateUpdate');
        input.down=input.up=false;
        if(S.spatial){S.spatial.updateHands(1);S.spatial.finish()}
        if(S.rig)S.rig.draw();
        if(removed){
            for(let i=nodes.length-1;i>=0;i--)if(nodes[i].dead)nodes.splice(i,1);
            removed=false;
        }
        if(S.ui)S.ui.refresh();
        if(adapter.sync)adapter.sync(S);
        if(restarting&&adapter.restart)adapter.restart();
    }
    if(!(time.fixedDeltaTime>0&&time.fixedDeltaTime<=1))throw Error('Invalid fixed timestep');
    for(const raw of doc.nodes)makeNode(raw);
    loading=false;
    records.forEach((a,i)=>Object.assign(assets[i],decode(a.fields)));
    for(const n of nodes)hydrate(n);
    for(const type of Object.keys(doc.init||{}))run(doc.init[type],[]);
    for(const asset of assets)invoke(asset,'OnEnable');
    if(S.rig)S.rig.modalitiesChanged(true);
    for(const n of nodes)activate(n);
    if(S.ui)S.ui.refresh();
    if(adapter.sync)adapter.sync(S);
    const screen=S.spatial?(x,y,held,id)=>S.spatial.update({slot:0,x,y,held,id}):pointer;
    return Object.assign(S,{tick,pointer:screen,pause,activate});
}
