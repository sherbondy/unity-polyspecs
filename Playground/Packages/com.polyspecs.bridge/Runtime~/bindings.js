function polyBindings(M,S) {
    const {v,v2,v3,q,vec,ar,color,copy,mul,scale,add,sub,div,rotate,inv,product,euler,angles,unit,deg,rad,clamp}=M;
    const {input,time,map,nodes,doc,component,world,active}=S;
    const width=1280,height=width/(doc.aspect||1.5);
    let seed=0x554e4954;
    function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
    function sample(two){
        for(let j=0;j<50;j++){
            const p=v(random()*2-1,random()*2-1,two?0:random()*2-1);
            if(M.dot(p,p)<=1)return two?v2(p.x,p.y):p;
        }
        return two?v2():v();
    }
    function format(x,f) {
        if(x===null||x===undefined)return '';
        if(typeof x==='number'&&typeof f==='string'&&f){
            if(/^0+$/.test(f)||/^D\d+$/i.test(f))return String(x).padStart(f[0]==='0'?f.length:Number(f.slice(1)),'0');
            if(/^F\d*$/i.test(f))return x.toFixed(f.length>1?Number(f.slice(1)):2);
            if(/^0\.0+$/.test(f))return x.toFixed(f.length-2);
        }
        if(x.$node)return x.$node.name;
        return String(x);
    }
    function fmt(template,args){
        if(args.length===1&&Array.isArray(args[0]))args=args[0];
        return template.replace(/{(\d+)(?::([^}]*))?}/g,(_,i,f)=>format(args[+i],f));
    }
    function isAlive(obj){return obj===null||obj===undefined||obj.$dead||obj.$node&&obj.$node.dead?null:obj}
    function lookup(n,type,under,above) {
        const result=[];
        function visit(node){
            if(!node)return;
            if(node.shapes&&typeof type==='string'&&type.includes('Collider')){
                for(const s of node.shapes)if(type===s.kind||type===(s.d2?'Collider2D':'Collider'))result.push(s.component);
            }else{
                const c=component(node,type);
                if(c)result.push(c);
            }
            if(under)for(const child of S.childNodes(node))if(active(child))visit(child);
            if(above)visit(map[node.parent]);
        }
        visit(n);return result;
    }
    function transform(n,name,args,second) {
        const [a,b,c,d]=args;
        const w=world(n);
        switch(name){
            case 'get_position':return copy(w.p);
            case 'set_position':return S.move(n,a);
            case 'get_rotation':return copy(w.q);
            case 'set_rotation':return S.turn(n,a);
            case 'get_localPosition':return copy(n.p);
            case 'set_localPosition':n.p=copy(a);return;
            case 'get_localRotation':return copy(n.q);
            case 'set_localRotation':n.q=copy(a);return;
            case 'get_localScale':return copy(n.s);
            case 'set_localScale':n.s=copy(a);return;
            case 'get_lossyScale':return copy(w.s);
            case 'get_eulerAngles':return angles(w.q);
            case 'set_eulerAngles':return S.turn(n,euler(a));
            case 'get_localEulerAngles':return angles(n.q);
            case 'set_localEulerAngles':n.q=euler(a);return;
            case 'set_forward':return S.turn(n,M.look(a));
            case 'set_right':return S.turn(n,M.fromTo(v(1),a));
            case 'set_up':return S.turn(n,M.fromTo(v(0,1),a));
            case 'get_forward':return rotate(w.q,v(0,0,1));
            case 'get_right':return rotate(w.q,v(1));
            case 'get_up':return rotate(w.q,v(0,1));
            case 'get_parent':return component(map[n.parent],'Transform');
            case 'set_parent':case 'SetParent':return S.detach(n,a?a.$node:null,b===undefined||!!b);
            case 'get_root':while(map[n.parent])n=map[n.parent];return component(n,'Transform');
            case 'get_childCount':return S.childNodes(n).length;
            case 'GetChild':return component(S.childNodes(n)[a],'Transform');
            case 'Find':return component(S.find(a,n),'Transform');
            case 'SetPositionAndRotation':S.move(n,a);S.turn(n,b);return;
            case 'SetLocalPositionAndRotation':n.p=copy(a);n.q=copy(b);return;
            case 'Translate':{
                const xyz=typeof a==='number'?v(a,b,c):a,space=typeof a==='number'?d:b;
                return S.move(n,add(w.p,space===0?xyz:rotate(space&&space.$node?world(space.$node).q:w.q,xyz)));
            }
            case 'Rotate':{
                const axis=typeof a==='object'&&args.length>1&&second!=='Space';
                const r=typeof a==='number'?euler(a,b,c):axis||args.length===3?M.axisAngle(b,a):euler(a);
                const space=typeof a==='number'?d:axis||args.length===3?c:b;
                return S.turn(n,space===0?product(r,w.q):product(w.q,r));
            }
            case 'RotateAround':{
                const rot=M.axisAngle(c,b);
                S.move(n,add(a,rotate(rot,sub(w.p,a))));S.turn(n,product(rot,w.q));return;
            }
            case 'LookAt':return S.turn(n,M.look(sub(a.$node?world(a.$node).p:a,w.p),b));
            case 'TransformVector':return rotate(w.q,mul(w.s,typeof a==='number'?v(a,b,c):a));
            case 'InverseTransformVector':return div(rotate(inv(w.q),typeof a==='number'?v(a,b,c):a),w.s);
            case 'TransformPoint':return add(w.p,rotate(w.q,mul(w.s,typeof a==='number'?v(a,b,c):a)));
            case 'InverseTransformPoint':return div(rotate(inv(w.q),sub(typeof a==='number'?v(a,b,c):a,w.p)),w.s);
            case 'TransformDirection':return rotate(w.q,typeof a==='number'?v(a,b,c):a);
            case 'InverseTransformDirection':return rotate(inv(w.q),typeof a==='number'?v(a,b,c):a);
            default:throw Error('Transform.'+name);
        }
    }
    function projection(n,name,a){
        if(name==='get_main')return component(map[doc.camera],'Camera');
        if(name==='get_orthographicSize')return doc.ortho;
        if(name==='get_aspect')return doc.aspect;
        const w=world(n),t=Math.tan(doc.fov*rad/2);
        const screen=name.includes('Screen');
        if(name.startsWith('WorldTo')){
            const p=rotate(inv(w.q),sub(a,w.p)),k=2*(doc.ortho||t*p.z);
            return v((.5+p.x/(doc.aspect*k))*(screen?width:1),(.5+p.y/k)*(screen?height:1),p.z);
        }
        const xy=v((a.x/(screen?width:1)-.5)*2*doc.aspect,(a.y/(screen?height:1)-.5)*2,0);
        if(name.endsWith('Ray'))return {origin:add(w.p,rotate(w.q,scale(xy,doc.ortho||0))),direction:rotate(w.q,unit(add(scale(xy,doc.ortho?0:t),v(0,0,1))))};
        return add(w.p,rotate(w.q,add(scale(xy,doc.ortho||t*a.z),v(0,0,a.z))));
    }
    function body(n,name,args) {
        const b=n.body,[a,mode]=args;
        function planar(x){return b.d2?v2(x.x,x.y):copy(x)}
        switch(name){
            case 'get_position':return planar(world(n).p);
            case 'MovePosition':case 'set_position':return S.move(n,b.d2?v(a.x,a.y,world(n).p.z):a);
            case 'get_rotation':return b.d2?angles(world(n).q).z:copy(world(n).q);
            case 'MoveRotation':case 'set_rotation':return S.turn(n,b.d2?euler(0,0,a):a);
            case 'get_linearVelocityX':return b.velocity.x;
            case 'get_linearVelocityY':return b.velocity.y;
            case 'set_linearVelocityX':b.velocity.x=a;return;
            case 'set_linearVelocityY':b.velocity.y=a;return;
            case 'get_maxAngularVelocity':return b.maxAngularVelocity===undefined?7:b.maxAngularVelocity;
            case 'set_maxAngularVelocity':b.maxAngularVelocity=Math.max(0,a);return;
            case 'AddForceX':case 'AddForceY':case 'AddRelativeForceX':case 'AddRelativeForceY':
                return body(n,name.slice(0,-1),[name.endsWith('X')?v(a):v(0,a),mode]);
            case 'get_linearVelocity':case 'get_velocity':return planar(b.velocity);
            case 'set_linearVelocity':case 'set_velocity':b.velocity=v3(a);return;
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
                const m=xyz?args[3]:mode;
                const factor=(m===1||m===2?1:time.fixedDeltaTime)/(m===2||m===5?1:b.mass);
                const k=name==='AddTorque'?'angular':'velocity';
                b[k]=add(b[k],scale(name==='AddRelativeForce'?rotate(world(n).q,force):force,factor));return;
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
    function bounds(n,shape) {
        const c=shape||(n.bounds?{center:vec(n.bounds.center),size:vec(n.bounds.size)}:
            n.shapes&&n.shapes[0]||{center:v(),size:v(1,1,1)});
        const b=S.physics.shape(n,c);
        return {center:b.center,size:scale(b.h,2),extents:b.h,min:b.min,max:b.max};
    }
    // Common IL dispatch paths are shared by the fast and generic calls.
    // Keep behaviour lifecycle callbacks here so inlining a setter never
    // bypasses modality, selection or activation changes.
    function enabled(type,x,a){
        const n=x.$node;
        if(type==='Renderer')n.visible=!!a;
        else if(type==='Collider'||x.$type==='Collider2D')n.shapes[0].enabled=!!a;
        else if(x.$type==='Light')n.light.enabled=!!a;
        else if(x.$type==='UI.Image'||x.$type==='UI.RawImage'||x.$type==='UI.Text'||x.$type==='TMPro.TMP_Text'){x.$enabled=!!a;n.visible=!!a}
        else if(x.$enabled!==!!a){
            x.$enabled=!!a;
            if(!a&&S.interaction)S.interaction.deactivate(n,x);
            if(x===n.player&&S.actions)S.actions.activate(n);
            S.activate(n);
        }
    }
    function nextItem(x){
        if((x.values.$version||0)!==x.version)throw Error('Collection was modified during enumeration');
        return +(++x.index<x.values.length);
    }
    function currentItem(x){return S.at(x.values,x.index)}
    function graphicColor(x,value){
        const n=x.$node;
        (n.label||n.light||n.parts[0]).color=copy(value);
    }
    Object.assign(S,{enabled,nextItem,currentItem,graphicColor});
    function call(type,name,target,args,generic,param,second) {
        const x=S.get(target),n=x&&x.$node,[a,b,c]=args;
        if(type==='System.Exception'){
            if(name==='.ctor')return S.exception(a??"Exception of type 'System.Exception' was thrown.");
            if(name==='get_Message')return x.managedMessage??x.message;
        }
        if(type==='System.Object'&&name==='GetType'){
            if(x==null)throw TypeError('Null reference at GetType');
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
        if(type==='SubsystemsImplementation.SubsystemWithProvider'&&name==='get_running')return +!!(x&&x.running);
        if(S.animation&&(type==='Animator'||type==='Animation'||type==='AnimatorStateInfo'||type==='AnimationClip'||type==='Motion'||type==='RuntimeAnimatorController'))
            return S.animation.call(type,name,x,args);
        if(type==='LineRenderer')return S.lines.call(n,name,args);
        if(type==='SkinnedMeshRenderer'){
            if(name==='get_bones')return n.skin?n.skin.bones.map(id=>component(map[id],'Transform')):[];
            if(name==='get_rootBone')return n.skin?component(map[n.skin.root],'Transform'):null;
        }
        if(type==='Renderer'&&name==='get_localBounds'){
            const center=n.bounds?vec(n.bounds.center):v(),size=n.bounds?vec(n.bounds.size):v(1,1,1),extents=scale(size,.5);
            return {center,size,extents,min:sub(center,extents),max:add(center,extents)};
        }
        if(type==='Shader'||type==='Material'||type==='MaterialPropertyBlock'||type==='Rect'||type==='Texture'||type==='Sprite'||
            type==='SpriteRenderer'&&name.endsWith('_sprite')||
            type==='Renderer'&&(name.includes('aterial')||name.includes('PropertyBlock')))
            return S.visual.call(type,name,x,args);
        if(type==='EventSystems.EventSystem'||type==='UI.Navigation'||type==='EventSystems.BaseEventData'&&name!=='.ctor'||
            type==='UI.Selectable'&&!['get_interactable','set_interactable','IsInteractable','Select'].includes(name)){
            if(!S.ui?.navigation){
                if(name==='get_current')return null;
                if(name==='get_allSelectablesArray')return [];
                if(name==='get_defaultNavigation')return {$type:'UI.Navigation',mode:3};
                return 0;
            }
            return S.ui.navigation.call(type,name,x,args);
        }
        if(type.startsWith('EventSystems.')){
            if(name==='.ctor')return {$type:type,moveVector:v2(),moveDir:4,used:0};
            if(name==='Reset'){x.used=0;return}
            if(name==='Use'){x.used=1;return}
            if(name==='IsPointerMoving')return +(x.delta.x!==0||x.delta.y!==0);
            if(name==='IsScrolling')return +(x.scrollDelta.x!==0||x.scrollDelta.y!==0);
            if(name==='get_isValid')return +!!x.gameObject;
            const key=name.slice(4);
            if(name.startsWith('set_')){x[key]=a;return}
            return copy(x[key]);
        }
        if(S.ui&&(type==='UI.ScrollRect'||type==='UI.RectMask2D'||type==='UI.Mask'||type==='CanvasGroup'||type==='RectTransform'||
            type==='UI.Button'||type==='UI.Selectable'||type==='UI.Toggle'||type==='UI.Slider'||type==='UI.Scrollbar'||
            type==='UI.InputField'||type==='TMPro.TMP_InputField'||type==='UI.Dropdown'||type==='TMPro.TMP_Dropdown'||type==='UI.Image'&&name.includes('fillAmount')||name==='get_rectTransform'))
            return S.ui.call(type,name,x,args);
        if(S.actions&&(type.startsWith('InputSystem.')||type==='XR.Hands.XRHandDevice'))
            return S.actions.call(type,name,x,args,generic);
        if(S.spatial&&(type==='SubsystemManager'||type.startsWith('XR.Hands.')||type==='PolySpecs.SpatialInput'||type==='PolySpecs.SpatialPointer'||type==='PolySpecs.SpecsSurface'||type==='PolySpecs.SpecsHands'))
            return S.spatial.call(type,name,x,args);
        if(S.interaction&&(type.startsWith('XR.Interaction.Toolkit.')||type.startsWith('PolySpecs.XR.')))
            return S.interaction.call(type,name,x,args);
        if(type==='System.Delegate')return S.combine(a,b,name==='Remove');
        if(type.startsWith('System.Action')||type.startsWith('Events.UnityAction')){
            if(name==='.ctor')return {id:b,receiver:a,args:type.includes('`')?+type.split('`')[1]:0};
            return S.broadcast(x,args);
        }
        if(type.startsWith('Events.UnityEvent')){
            if(name==='.ctor')return {signals:Object.create(null),key:'Invoke'};
            if(!x||!x.signals)throw Error('UnityEvent requires a bound event source');
            return S.listen(x,name,args);
        }
        if(name==='.ctor'){
            let value;
            switch(type){
                case 'Vector2':value=v2(a,b);break;
                case 'Vector3':value=v(a,b,c);break;
                case 'Color32':case 'Color':value=color(...args);break;
                case 'Quaternion':value=q(...args);break;
                case 'Pose':value={position:copy(a),rotation:copy(b)};break;
                case 'Ray':value={origin:a,direction:unit(b)};break;
                case 'GameObject':return component(S.makeNode({name:a}),'GameObject');
                case 'System.Collections.Generic.List`1':return Array.isArray(a)?a.slice():[];
                case 'System.Collections.Generic.Dictionary`2':return new Map();
                case 'WaitForSeconds':return {seconds:a};
                case 'System.Object':return;
                default:throw Error('Unknown constructor '+type);
            }
            if(target&&target.$ref)S.write(target,value);
            return value;
        }
        if(type==='Pose'){
            if(name==='get_identity')return {position:v(),rotation:q()};
            if(name==='GetTransformedBy'){
                const parent=a.$node?world(a.$node):{p:a.position,q:a.rotation,s:v(1,1,1)};
                return {position:add(parent.p,rotate(parent.q,mul(parent.s,x.position))),rotation:product(parent.q,x.rotation)};
            }
            return rotate(x.rotation,name==='get_forward'?v(0,0,1):name==='get_up'?v(0,1):v(1));
        }
        if(type==='Vector3'||type==='Vector2'){
            const value=M.vector(type,name,x,args);
            if((name==='Normalize'||name==='Scale')&&target&&target.$ref)S.write(target,value);
            return value;
        }
        if(type==='Quaternion'){
            const value=M.quat(name,x,args);
            if(name==='Normalize'&&target&&target.$ref)S.write(target,value);
            return value;
        }
        if(type==='Color32'){
            if(name==='op_Implicit')return color(...ar(a).map(z=>param==='Color'?M.scalar('Round',[255*clamp(z)]):z/255));
            const t=name==='Lerp'?clamp(c):c,to=ar(b);
            return color(...ar(a).map((z,i)=>Math.trunc(M.mix(z,to[i],t))&255));
        }
        if(type==='Color')return M.tint(name,args);
        if(type==='Mathf'||type==='System.Math'||type==='System.MathF'){
            if(name==='Sign'&&type!=='Mathf')return Math.sign(a);
            return M.scalar(name,args);
        }
        if(type==='Time'){
            if(name==='get_timeSinceLevelLoad')return time.time;
            if(name==='set_timeScale'){time.timeScale=clamp(a,0,100);return}
            return time[name.slice(4)];
        }
        if(type==='Screen')return name==='get_width'?width:height;
        if(type==='Random'){
            if(name==='InitState'){seed=a>>>0;return}
            if(name==='Range'){const k=a+random()*(b-a);return param==='System.Int32'?Math.floor(k):k}
            if(name==='get_value')return random();
            if(name==='get_onUnitSphere')return unit(sample(false));
            return sample(name==='get_insideUnitCircle');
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
        if(type==='Input'){
            if(name==='get_mousePosition')return v(input.point.x*width,input.point.y*height);
            if(name==='GetAxis'||name==='GetAxisRaw')return a==='Horizontal'?input.point.x*2-1:a==='Vertical'?input.point.y*2-1:0;
            if(name.includes('Mouse')&&a!==0||name.startsWith('GetKey')&&a!==32&&a!==13)return 0;
            return +(name.endsWith('Down')?input.down:name.endsWith('Up')?input.up:input.held);
        }
        if(type==='PlayerPrefs'){
            const storage=S.adapter.store;
            if(!storage)return b===undefined?0:b;
            if(name==='Save')return;
            if(name==='DeleteKey'){storage.remove(a);return}
            if(name==='HasKey')return +storage.has(a);
            if(name.startsWith('Set')){storage.putString(a,String(b));return}
            if(!storage.has(a))return b===undefined?(name==='GetString'?'':0):b;
            const value=storage.getString(a);
            return name==='GetString'?value:Number(value);
        }
        if(type==='Debug'){if(S.adapter.log)S.adapter.log(format(a));return}
        if(type==='SceneManagement.SceneManager'){
            if(name==='GetActiveScene')return {name:doc.name,buildIndex:0};
            if(a!==0&&a!==doc.name)throw Error('Only current scene reload supported');
            return S.reset();
        }
        if(type==='System.Collections.Generic.List`1+Enumerator'){
            if(name==='MoveNext')return nextItem(x);
            if(name==='get_Current')return currentItem(x);
            return;
        }
        if(type==='System.Collections.Generic.List`1'||type==='System.Collections.Generic.Dictionary`2'){
            const dict=x instanceof Map;
            if(name==='GetEnumerator')return {values:x,index:-1,version:x.$version||0};
            if(!dict&&['Add','AddRange','set_Item','RemoveAt','Clear'].includes(name))x.$version=(x.$version||0)+1;
            switch(name){
                case 'get_Count':return dict?x.size:x.length;
                case 'Add':if(dict){if(x.has(a))throw Error('Duplicate key');x.set(a,b)}else x.push(copy(a));return;
                case 'AddRange':for(const item of a)x.push(copy(item));return;
                case 'Contains':return +x.includes(a);
                case 'ContainsKey':return +x.has(a);
                case 'TryGetValue':S.write(b,x.has(a)?x.get(a):null);return +x.has(a);
                case 'ToArray':return x.slice();
                case 'get_Item':return dict?copy(x.get(a)):S.at(x,a);
                case 'set_Item':if(dict)x.set(a,copy(b));else S.put(x,a,b);return;
                case 'IndexOf':return x.indexOf(a);
                case 'RemoveAt':S.at(x,a);x.splice(a,1);return;
                case 'Remove':{if(dict)return +x.delete(a);const i=x.indexOf(a);if(i!==-1){x.$version=(x.$version||0)+1;x.splice(i,1)}return +(i!==-1)}
                case 'Clear':if(dict)x.clear();else x.length=0;return;
            }
        }
        if(type==='System.Array'){
            if(name==='IndexOf')return a.indexOf(b);
            const from=args.length===3?0:b,to=args.length===3?0:args[3],dest=args.length===3?b:c;
            const values=a.slice(from,from+args[args.length-1]);values.forEach((value,i)=>S.put(dest,to+i,value));return;
        }
        if(type==='System.Type')return a;
        if(type==='System.String'){
            switch(name){
                case 'Concat':return (Array.isArray(a)?a:args).map(k=>format(k)).join('');
                case 'Format':return fmt(a,args.slice(1));
                case 'op_Equality':return +(a===b);
                case 'op_Inequality':return +(a!==b);
                case 'IsNullOrEmpty':return +!a;
                case 'get_Length':return x.length;
                case 'Contains':return +x.includes(a);
                case 'StartsWith':return +x.startsWith(a);
                case 'EndsWith':return +x.endsWith(a);
                case 'ToUpper':return x.toUpperCase();
                case 'ToLower':return x.toLowerCase();
                case 'Substring':return x.slice(a,b===undefined?undefined:a+b);
            }
        }
        if(name==='ToString')return type==='System.Boolean'?(x?'True':'False'):format(x,a);
        if(name==='Equals'||name==='ReferenceEquals')return +(target===null?a===b:x===a);
        if(name==='CompareTo')return Math.sign(x-a);
        if(type==='Camera')return projection(n,name,a);
        if(type==='Transform')return transform(n,name,args,second);
        if(type==='Rigidbody'||type==='Rigidbody2D')return body(n,name,args);
        if(type==='LayerMask'){
            const index=value=>Object.prototype.hasOwnProperty.call(doc.layers||{},value)?doc.layers[value]:-1;
            switch(name){
                case 'get_value':return x;
                case 'set_value':return S.write(target,a);
                case 'op_Implicit':return a;
                case 'LayerToName':return Object.keys(doc.layers||{}).find(k=>doc.layers[k]===a)||'';
                case 'NameToLayer':return index(a);
                case 'GetMask':return a.reduce((mask,key)=>mask|(index(key)<0?0:1<<index(key)),0);
            }
        }
        if(type==='Physics'||type==='Physics2D'){
            const two=type==='Physics2D';
            if(name==='get_gravity')return copy(two?S.gravity2:S.gravity);
            if(name==='set_gravity'){if(two)S.gravity2=copy(a);else S.gravity=copy(a);return}
            if(name.startsWith('Check')||name.startsWith('Overlap')){
                const check=name.startsWith('Check'),box=name.includes('Box'),point=name.includes('Point');
                const offset=point?1:box?3:2;
                const mask=args.length>offset?args[offset]:two||check?-5:-1;
                const orientation=box?(two?euler(0,0,c):c||q()):q();
                const radius=point?0:two&&box?scale(b,.5):b;
                const hits=S.physics.overlap(a,radius,mask,two?0:args[offset+1],two,args[offset+1],args[offset+2],orientation);
                return check?+(hits.length>0):two&&!name.endsWith('All')?hits[0]||null:hits;
            }
            if(two){
                const line=name.startsWith('Line');
                const direction=line?sub(b,a):b;
                const offset=line?2:3;
                const hits=S.physics.cast({origin:a,direction},line?len(direction):c,args[offset],0,true,args[offset+1],args[offset+2]);
                return name.endsWith('All')?hits:hits[0]||{collider:null,transform:null,rigidbody:null,point:v2(),normal:v2(),centroid:v2(),distance:0,fraction:0};
            }
            const ray=a.origin?a:{origin:a,direction:b},rest=args.slice(a.origin?1:2);
            const out=rest[0]&&(rest[0].$ref||Array.isArray(rest[0]))?rest.shift():null;
            const hits=S.physics.cast(ray,rest[0],rest[1],rest[2]);
            if(name==='RaycastAll')return hits;
            if(name==='RaycastNonAlloc'){
                if(!out)return 0;
                const n=Math.min(hits.length,out.length);
                for(let i=0;i<n;i++)out[i]=hits[i];
                return n;
            }
            if(out)S.write(out,hits[0]||{collider:null,transform:null,rigidbody:null,point:v(),normal:v(),distance:0});
            return +(hits.length>0);
        }
        if(type==='RaycastHit2D'&&name==='op_Implicit')return +!!(a&&a.collider);
        if(type==='Ray'&&name==='GetPoint')return add(x.origin,scale(x.direction,a));
        if(type==='Bounds'&&name==='Contains')return +['x','y','z'].every(k=>a[k]>=x.min[k]&&a[k]<=x.max[k]);
        if(name==='GetContact')return x;
        if(type==='Object') {
            switch(name){
                case 'op_Implicit':return +!!isAlive(a);
                case 'op_Equality':return +(isAlive(a)===isAlive(b));
                case 'op_Inequality':return +(isAlive(a)!==isAlive(b));
                case 'get_name':return (n||x).name;
                case 'set_name':(n||x).name=a;return;
                case 'Destroy':if(a&&a.$asset)S.freeAsset(a,b);else if(a)S.dispose(a.$node,b);return;
                case 'Instantiate':return a.$asset?S.copyAsset(a):component(S.duplicate(a.$node,args.slice(1)),a.$type);
                default:return nodes.filter(active).map(node=>component(node,generic||a)).find(Boolean)||null;
            }
        }
        if(type==='GameObject'&&!target) {
            if(name==='Find')return component(S.find(a),'GameObject');
            if(name==='CreatePrimitive'){
                const node=S.makeNode({parts:doc.primitives[String(a)],kind:'MeshRenderer'});
                call('GameObject','AddComponent',component(node,'GameObject'),[],a===0?'SphereCollider':'BoxCollider');
                return component(node,'GameObject');
            }
            const hits=nodes.filter(o=>active(o)&&o.tag===a).map(o=>component(o,'GameObject'));
            return name==='FindGameObjectsWithTag'?hits:hits[0]||null;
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
            sound[name.slice(4)]=a;return;
        }
        if(x&&x.shape){
            const raw=x.shape;
            const axis=raw.capsule===undefined?1:raw.capsule;
            const lateral=['x','y','z'][axis===0?1:0],long=['x','y','z'][axis];
            const vecOut=p=>raw.d2?v2(p.x,p.y):copy(p);
            switch(name){
                case 'get_enabled':return +!!raw.enabled;
                case 'set_enabled':raw.enabled=x.$enabled=!!a;return;
                case 'get_isTrigger':return +!!raw.trigger;
                case 'set_isTrigger':raw.trigger=!!a;return;
                case 'get_attachedRigidbody':return component(S.physics.attached(x),raw.d2?'Rigidbody2D':'Rigidbody');
                case 'get_bounds':return bounds(n,raw);
                case 'ClosestPoint':return vecOut(S.physics.closest(S.physics.shape(n,raw),v3(a)));
                case 'get_center':case 'get_offset':return vecOut(raw.center);
                case 'set_center':case 'set_offset':raw.center=v3(a);return;
                case 'get_size':return vecOut(raw.size);
                case 'set_size':raw.size=v3(a);return;
                case 'get_radius':return raw.size[lateral]*.5;
                case 'set_radius':
                    for(const k of ['x','y','z'])if(k!==long||raw.sphere)raw.size[k]=a*2;
                    return;
                case 'get_height':return raw.size[long];
                case 'set_height':raw.size[long]=a;return;
                case 'get_direction':return raw.d2?1-axis:axis;
                case 'set_direction':{
                    const h=raw.size[long],d=raw.size[lateral];
                    raw.capsule=raw.d2?1-a:a;
                    if(!raw.d2){raw.size=v(d,d,d);raw.size[['x','y','z'][a]]=h}
                    return;
                }
            }
        }
        if(!n&&type!=='Material'&&name.startsWith('get_'))return copy(x[name.slice(4)]);
        switch(name){
            case 'get_gameObject':return component(n,'GameObject');
            case 'get_transform':return component(n,'Transform');
            case 'get_tag':return n.tag;
            case 'set_tag':n.tag=a;return;
            case 'get_layer':return n.layer;
            case 'set_layer':n.layer=a;return;
            case 'CompareTag':return +(n.tag===a);
            case 'get_activeSelf':return +n.active;
            case 'get_activeInHierarchy':return +active(n);
            case 'SetActive':return S.enable(n,a);
            case 'get_isActiveAndEnabled':return +(active(n)&&x.$enabled);
            case 'get_enabled':return +(type==='Renderer'?n.visible:type==='Collider'||x.$type==='Collider2D'?n.shapes[0].enabled:x.$type==='Light'?n.light.enabled:x.$enabled);
            case 'set_enabled':return enabled(type,x,a);
            case 'get_sortingOrder':return n.order;
            case 'set_sortingOrder':n.order=a<<16>>16;return;
            case 'get_bounds':return bounds(n);
            case 'get_isTrigger':return +n.shapes[0].trigger;
            case 'set_isTrigger':n.shapes[0].trigger=!!a;return;
            case 'get_attachedRigidbody':return component(n,type==='Collider2D'?'Rigidbody2D':'Rigidbody');
            case 'GetComponent':case 'GetComponentInParent':case 'GetComponentInChildren':case 'GetComponents':case 'GetComponentsInChildren':case 'TryGetComponent':{
                const hits=lookup(n,generic||a,name.endsWith('Children'),name.endsWith('Parent'));
                if(name==='TryGetComponent'){S.write(generic?a:b,hits[0]||null);return +(hits.length>0)}
                return name.startsWith('GetComponents')?hits:hits[0]||null;
            }
            case 'AddComponent':{
                if(generic.startsWith('XR.Hands.'))return S.interaction.addHandComponent(n,generic);
                if(generic==='LineRenderer')return S.lines.add(n);
                const d2=generic.endsWith('2D');
                if(generic==='Rigidbody'||generic==='Rigidbody2D'){
                    S.physical.add(n);
                    n.body={d2,velocity:v(),angular:v(),mass:1,drag:0,angularDrag:0,gravity:1,constraints:0};
                    return S.attach(n,generic);
                }
                const capsule=generic.startsWith('Capsule');
                const kind={d2,kind:generic,size:[1,capsule?2:1,1],sphere:generic==='SphereCollider'||generic==='CircleCollider2D'};
                if(capsule)kind.capsule=1;
                return S.addShape(n,kind);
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
            case 'StartCoroutine':return S.coroutine(x,a);
            case 'StopAllCoroutines':return S.stopTasks(x);
            case 'Invoke':return S.delay(x,()=>S.hook(n,a),b,a);
            case 'CancelInvoke':return S.stopTasks(x,a);
            default:throw Error('Missing adapter '+type+'.'+name);
        }
    }
    return call;
}
