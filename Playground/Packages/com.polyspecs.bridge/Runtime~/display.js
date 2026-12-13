// Convert a physical pointer in the stage's centimeter space into Unity's
// bottom-left viewport. The virtual camera can move independently of the panel.
function polyScreenMapping(aspect,distance=112,span=0,poke=true){
    const width=span||Math.min(60,52*aspect)*Math.min(1,distance/112),height=width/aspect;
    const pointers=[{},{},{}];
    function map(ray,extend=false){
        if(!ray||ray.length!==6||ray[5]<=1e-6)return null;
        const t=(distance-ray[2])/ray[5];
        if(t<=0)return null;
        const x=.5+(ray[0]+ray[3]*t)/width,y=.5+(ray[1]+ray[4]*t)/height;
        if(!Number.isFinite(x+y)||!extend&&(x<0||x>1||y<0||y>1))return null;
        return {x,y};
    }
    // The display is measured in stage centimetres. Its game camera may
    // use arbitrary units, so crossing is evaluated before ray remapping.
    function pointer(data,extend=false){
        const slot=data.slot||0,p=pointers[slot];
        if(!p)return null;
        if(data.cancel){pointers[slot]={};return null}
        const held=!!data.held;
        if(p.suppress){p.suppress=held;return null}
        function cancel(){
            pointers[slot]={suppress:held};return null;
        }
        const down=p.pressed;
        const j=data.joints;
        if(slot&&poke&&!p.far&&j?.length===182&&((data.mask&~data.estimated)&(1<<10))&&
            Number.isFinite(j[70]+j[71]+j[72])){
            const x=.5+j[70]/width,y=.5+j[71]/height,gap=distance-j[72];
            const inside=x>=0&&x<=1&&y>=0&&y<=1;
            if(inside&&gap>=1.25)p.armed=true;
            if(!inside)p.armed=false;
            // Losing the fingertip, going around the edge or entering
            // from the back never synthesizes a successful button release.
            if(down&&(!inside||gap< -5))return cancel();
            if(inside&&(down||gap>=-2&&gap<=3.5)){
                const pressed=down?gap<1.65:!!p.armed&&gap<=.55;
                p.pressed=pressed;
                if(pressed)p.armed=false;
                if(down&&!pressed&&held)p.suppress=true;
                return {x,y,direct:true,gap,held:pressed,strength:Math.max(0,Math.min(1,(3.5-gap)/3))};
            }
        }else p.armed=false;
        if(down)return cancel();
        const hit=map(data.ray,extend);
        if(!hit)return cancel();
        p.far=held;
        return {...hit,held,strength:data.strength};
    }
    return {width,height,distance,map,pointer};
}

// A separate capture per hand lets movement and a game pointer coexist.
// This adapter writes virtual controls only. Gameplay scripts still read
// normal action maps, keyboard composites and the legacy Input API.
function polyScreenPad(M,S){
    const cfg=S.doc.panelInput,states=[{},{},{}],keys=Object.create(null);
    const pad={axis:M.v2(),buttons:[],enabled:false,stick:null,states};
    const frame=()=>S.time.frameCount;
    const movement=new Set(['w','a','s','d','leftarrow','rightarrow','uparrow','downarrow']);
    let layout='',screen=null,owner=-1;
    function buttonAt(x,y){
        if(!screen||y>0)return null;
        const px=(x-.5)*screen.width,py=y*screen.height;
        for(const b of pad.buttons)if(Math.hypot(px-b.x,py-b.y)<=b.r+.35)return b;
        return null;
    }
    function release(slot){
        const st=states[slot];
        if(owner===slot){owner=-1;pad.stick=null;pad.axis=M.v2()}
        if(st.button)st.button.owners&=~(1<<slot);
        st.held=false;st.button=st.hover=null;st.consumed=false;
    }
    function route(slot,data){
        const st=states[slot];
        // Never convert an existing grip into a fresh gameplay click when
        // an animation or map change disables the captured control.
        if(st.suppress){st.suppress=!!data.held&&!data.cancel;return true}
        if(!pad.enabled||!S.doc.display)return false;
        if(data.cancel||!Number.isFinite(data.x+data.y)){release(slot);return false}
        const {x,y,held}=data,hit=buttonAt(x,y);
        const isLeft=slot===1&&pad.movement;
        const inside=x>=0&&x<=1&&y>=0&&y<=1;
        if(!held){
            const consumed=st.consumed||!!hit||isLeft||!inside;
            release(slot);st.hover=hit;
            return consumed;
        }
        if(!st.held){
            st.held=true;
            st.consumed=!!hit||isLeft||!inside;
            if((isLeft&&inside||hit?.stick)&&owner<0){
                owner=slot;
                pad.stick={x:(x-.5)*screen.width,y:(y-.5)*screen.height,r:Math.min(4.5,screen.width*.18)};
            }else if(hit&&!hit.stick){
                st.button=hit;hit.owners|=1<<slot;
            }
        }
        st.hover=hit;
        if(owner===slot){
            const anchor=pad.stick,dx=(x-.5)*screen.width-anchor.x,dy=(y-.5)*screen.height-anchor.y;
            const d=Math.hypot(dx,dy),amount=M.clamp((d/anchor.r-.13)/.87);
            pad.axis=d>0?M.v2(amount*dx/d,amount*dy/d):M.v2();
        }
        return st.consumed;
    }
    function absolute(key){
        if(!pad.enabled||!S.doc.display)return 0;
        const mapped=({leftshift:'shift',rightshift:'shift',leftctrl:'ctrl',rightctrl:'ctrl',
            leftalt:'alt',rightalt:'alt',escape:'esc'})[key]||key;
        const button=pad.buttons.find(b=>b.key===mapped);
        if(button?.owners)return 1;
        switch(key){
            case 'w':case 'uparrow':case 'leftstick/up':case 'dpad/up':return Math.max(0,pad.axis.y);
            case 's':case 'downarrow':case 'leftstick/down':case 'dpad/down':return Math.max(0,-pad.axis.y);
            case 'a':case 'leftarrow':case 'leftstick/left':case 'dpad/left':return Math.max(0,-pad.axis.x);
            case 'd':case 'rightarrow':case 'leftstick/right':case 'dpad/right':return Math.max(0,pad.axis.x);
        }
        return 0;
    }
    const codes={9:'tab',27:'esc',273:'uparrow',274:'downarrow',275:'rightarrow',276:'leftarrow',
        303:'shift',304:'shift',305:'ctrl',306:'ctrl',307:'alt',308:'alt'};
    for(let i=1;i<=12;i++)codes[281+i]='f'+i;
    function keyName(code){
        if(typeof code==='string')return code.toLowerCase().replace(' ','').replace('escape','esc');
        return codes[code]||(code>=48&&code<=57||code>=97&&code<=122?String.fromCharCode(code):'');
    }
    function legacy(code,method){
        const key=keys[keyName(code)];
        return +!!(key&&(method.endsWith('Down')?key.down===frame():method.endsWith('Up')?key.up===frame():key.held));
    }
    function rebuild(){
        const on=S.doc.display&&!S.doc.pointerOnly&&cfg.mode!=='PointerOnly';
        const profile=on&&S.actions?.profile();
        const stick=!!(on&&(cfg.mode==='Movement'||cfg.axes||profile?.movement));
        const extras=on?(cfg.keys?.length?cfg.keys:(profile?.keys||'')):'';
        const id=[S.doc.aspect,S.doc.camera,S.doc.screenDistance,S.doc.screenWidth,stick,extras].join('/');
        if(id===layout)return;
        layout=id;
        for(let slot=0;slot<3;slot++){
            if(states[slot].held&&states[slot].consumed)states[slot].suppress=true;
            release(slot);
        }
        pad.buttons=[];pad.movement=stick;pad.enabled=stick||!!extras;
        if(!pad.enabled)return;
        screen=polyScreenMapping(S.doc.aspect,S.doc.screenDistance,S.doc.screenWidth);
        const row=(stick?['']:[]).concat([...new Set(extras)].slice(0,6));
        const width=Math.min(56,Math.max(22,screen.width));
        const step=Math.min(7.2,width/row.length);
        for(let i=0;i<row.length;i++){
            const key=row[i];
            const x=!key?-width/2+step*.5:width/2-step*(row.length-i-.5);
            pad.buttons.push({key,x,y:-4,stick:!key,r:Math.min(2.7,step*.41),owners:0});
        }
    }
    function tick(){
        rebuild();
        for(const b of pad.buttons)if(b.key&&!keys[b.key])keys[b.key]={held:false};
        for(const name in keys){
            const k=keys[name],held=absolute(name)>=(k.held?.35:.5);
            if(k.held!==held){k.held=held;k[held?'down':'up']=frame()}
        }
    }
    for(const key of movement)keys[key]={held:false};
    return Object.assign(pad,{route,buttonAt,absolute,legacy,tick,
        steering:i=>owner===i,
        hover:b=>states.some(st=>st.hover===b),
        direction:key=>movement.has(key)||key.startsWith('leftstick/')||key.startsWith('dpad/'),
        anyDown:()=>Object.keys(keys).some(k=>keys[k].down===frame())});
}

// Conservative render culling for orthographic panels. Gameplay, animation,
// physics and input keep their full scene. A visible descendant keeps every
// transform it needs even if a parent sprite is outside the viewport.
function polyVisibility(M,S){
    const {v,vec,rotate,inv}=M;
    const bounds=new WeakMap(),needed=new Set();
    let enabled=false,pose,inverse,extentX,extentY,mask,near,far,secondary=0,revision=0;
    function requireTransform(n){
        while(n&&!needed.has(n)){
            needed.add(n);n=S.map[n.parent];
        }
    }
    function sphere(position,radius,layer){
        if(!enabled||secondary&(1<<layer))return true;
        if(!(mask&(1<<layer)))return false;
        const dx=position.x-pose.p.x,dy=position.y-pose.p.y,dz=position.z-pose.p.z;
        if(!inverse)return Math.abs(dx)<=extentX+radius&&Math.abs(dy)<=extentY+radius&&
            dz+radius>=near&&dz-radius<=far;
        const delta=rotate(inverse,v(dx,dy,dz));
        return Math.abs(delta.x)<=extentX+radius&&Math.abs(delta.y)<=extentY+radius&&
            delta.z+radius>=near&&delta.z-radius<=far;
    }
    function inside(n,data,flipX=false,flipY=false){
        if(!enabled||!data?.center||!data.size)return true;
        let cache=bounds.get(data);
        const w=S.world(n);
        if(!cache||cache.world!==w||cache.h!==flipX||cache.v!==flipY){
            const c=vec(data.center),d=data.size;
            if(flipX)c.x=-c.x;
            if(flipY)c.y=-c.y;
            const center=S.project(n,c);
            // Product of local maximum scales bounds every ancestor,
            // including rotated non-uniform and negative scales.
            let radius=.5*Math.hypot(d[0],d[1],d[2]||0);
            for(let p=n;p;p=S.map[p.parent])
                radius*=Math.max(Math.abs(p.s.x),Math.abs(p.s.y),Math.abs(p.s.z));
            bounds.set(data,cache={world:w,h:flipX,v:flipY,center,radius});
        }
        return sphere(cache.center,cache.radius,n.layer);
    }
    function prepare(){
        needed.clear();
        const camera=S.map[S.doc.camera],view=camera?.projection;
        if(!S.doc.display||!view?.ortho||!S.active(camera)||!camera.components.Camera.$enabled){
            if(enabled){
                for(const n of S.nodes)n.culled=false;
                enabled=false;revision++;
            }
            return;
        }
        const w=S.world(camera),y=view.size,x=view.size*view.aspect;
        let layers=0;
        for(const n of S.visible)if(n.projection?.target&&n.components.Camera.$enabled)layers|=n.projection.mask;
        if(!enabled||w!==pose||x!==extentX||y!==extentY||mask!==view.mask||near!==view.near||far!==view.far||layers!==secondary){
            pose=w;mask=view.mask;near=view.near;far=view.far;extentX=x;extentY=y;secondary=layers;
            inverse=w.q.x||w.q.y||w.q.z?inv(w.q):null;
            revision++;
        }
        enabled=true;
        for(const n of S.visible){
            const sprite=n.kind==='SpriteRenderer';
            n.culled=sprite&&(!n.visible||n.sprite===null||!n.skin&&!inside(n,n.bounds,n.flipX,n.flipY));
            if(n.pinned||n.light||n.sound||n.label||n.line||n.ui||n.tilemap||n.button||
                (n.fx?n.fx.items.length:!n.culled&&n.parts?.length)){
                requireTransform(n);
                if(n.skin&&n.visible){
                    requireTransform(S.map[n.skin.root]);
                    for(const id of n.skin.bones)requireTransform(S.map[id]);
                }
            }
        }
    }
    return {prepare:()=>S.readSpace(prepare),sphere,inside,required:n=>!enabled||needed.has(n),
        get enabled(){return enabled},get revision(){return revision},get count(){return enabled?needed.size:S.visible.size}};
}

// A dedicated Lens camera renders each orthographic game and secondary
// RenderTexture. The world camera only sees the physical screen and cursors.
function polyDisplay(M,stage,root,camera,child,xyz,rot,log,bindTexture,white){
    const scene=global.scene,main=camera.renderLayer,views=[],targets=Object.create(null);
    const cursors=[],images=[],cache=new Map();
    let inputScreen=null,config=null;
    let board=null,panel=null,maskVersion=0;
    let backdrop=null,requiresScene=false;
    function renderTexture(w,h){
        const tex=scene.createRenderTargetTexture(),control=tex.control;
        const factor=Math.min(1,1024/Math.max(w,h));
        control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
        control.resolution=new vec2(Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)));
        control.clearColorOption=ClearColorOption.CustomColor;
        control.clearColor=new vec4(0,0,0,0);
        return tex;
    }
    function surface(name,tex,rgba,round=false){
        const obj=child(stage,name),visual=obj.createComponent('Component.RenderMeshVisual');
        const mat=(tex?script.decal:script.flat).clone(),pass=mat.mainPass;
        const builder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}]);
        builder.topology=MeshTopology.Triangles;builder.indexType=MeshIndexType.UInt16;
        const points=[],indices=[];
        if(round){
            points.push(0,0,0,0,0,1,.5,.5);
            for(let i=0;i<24;i++){
                const angle=i*Math.PI/12,x=Math.cos(angle)*.5,y=Math.sin(angle)*.5;
                points.push(x,y,0,0,0,1,.5+x,.5+y);
                indices.push(0,i+1,(i+1)%24+1);
            }
        }else{
            for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]])points.push(x-.5,y-.5,0,0,0,1,x,y);
            indices.push(0,1,2,0,2,3);
        }
        builder.appendVerticesInterleaved(points);builder.appendIndices(indices);builder.updateMesh();
        visual.mesh=builder.getMesh();visual.mainMaterial=mat;
        if(tex)pass.baseTex=tex;
        pass.baseColor=rgba;pass.depthTest=false;pass.depthWrite=false;
        pass.blendMode=BlendMode.Normal;
        visual.setRenderOrder(round?100001:100000);
        return {obj,visual,mat,builder,t:obj.getTransform(),pass};
    }
    // The rail lives below the game viewport. It cannot obscure an authored
    // HUD or pass a stick pinch through to a button behind it.
    const badges=[];
    let pad=null,guide=null;
    function disc(name,order,color){
        const item=surface(name,null,new vec4(...color),true);
        item.visual.setRenderOrder(order);return item;
    }
    function place(item,x,y,w,depth){
        item.t.setLocalPosition(new vec3(x,y,-board.distance+depth));
        item.t.setLocalScale(new vec3(w,w,1));
    }
    function badge(){
        const rim=disc('Control outline',100003,[.33,.93,.79,1]);
        const core=disc('Control',100004,[.03,.07,.1,1]);
        const caption=child(stage,'Control key'),label=caption.createComponent('Component.Text');
        label.size=32;label.twoSided=true;label.depthTest=false;
        label.horizontalAlignment=HorizontalAlignment.Center;
        label.verticalAlignment=VerticalAlignment.Center;
        label.textFill.color=new vec4(.96,1,1,1);
        label.setRenderOrder(100005);
        return {rim,core,caption,label,amount:0};
    }
    function controls(state){
        pad=board&&state.panel?.enabled?state.panel:null;
        const count=pad?pad.buttons.length:0;
        for(let i=0;i<Math.max(count,badges.length);i++){
            const item=badges[i]||(badges[i]=badge());
            const b=pad?.buttons[i];
            if(!b){
                if(item.visible)item.rim.obj.enabled=item.core.obj.enabled=item.caption.enabled=false;
                item.visible=false;continue;
            }
            const pressed=b.stick?!!pad.stick:!!b.owners;
            const target=pressed?1:pad.hover(b)?.55:0;
            const dt=state.time.unscaledDeltaTime;
            if(item.visible&&item.data===b&&target===item.amount)continue;
            item.data=b;item.visible=true;
            item.rim.obj.enabled=item.core.obj.enabled=item.caption.enabled=true;
            item.amount+=(target-item.amount)*(1-Math.exp(-20*dt));
            if(Math.abs(target-item.amount)<.005)item.amount=target;
            const a=item.amount,w=b.r*(2+.21*a),y=b.y-board.height*.5;
            place(item.rim,b.x,y,w,.1);place(item.core,b.x,y,w-.34,.15);
            item.core.pass.baseColor=new vec4(.035+.14*a,.11+.32*a,.16+.21*a,.88+.12*a);
            item.rim.pass.baseColor=new vec4(.25+.75*a,.94-.15*a,.78-.52*a,1);
            item.label.text=b.key?b.key.toUpperCase():'MOVE';
            const t=item.caption.getTransform(),k=w*Math.min(.54,.99/(b.key.length||4));
            t.setLocalPosition(new vec3(b.x,y,-board.distance+.24));t.setLocalScale(new vec3(k,k,1));
        }
        if(!pad?.stick){
            if(guide&&guide.visible){guide.base.obj.enabled=guide.dot.obj.enabled=guide.border.obj.enabled=false;guide.visible=false}
            return;
        }
        if(!guide)guide={border:disc('Movement radius',100009,[.29,1,.83,.54]),
            base:disc('Movement pad',100010,[.02,.08,.11,.78]),dot:disc('Movement vector',100011,[1,.8,.22,1])};
        guide.visible=guide.base.obj.enabled=guide.dot.obj.enabled=guide.border.obj.enabled=true;
        const {x,y,r}=pad.stick;
        place(guide.border,x,y,r*2+.4,.36);place(guide.base,x,y,r*2,.39);
        place(guide.dot,x+pad.axis.x*r,y+pad.axis.y*r,1.85,.46);
    }
    function target(doc,id){
        if(!id||!doc.textureInfo?.[id]?.target)return null;
        const info=doc.textureInfo[id];
        return targets[id]||(targets[id]=renderTexture(info.width,info.height));
    }
    function view(index,capture){
        if(index>=(capture?9:8))throw Error('At most eight active render cameras are supported');
        if(views[index])return views[index];
        const obj=child(root,'Camera '+index);
        const c=obj.createComponent('Component.Camera');
        c.enabled=false;
        const layer=LayerSet.makeUnique();
        c.renderLayer=layer;
        c.devicePropertyUsage=Camera.DeviceProperty.None;
        return views[index]={obj,c,layer,t:obj.getTransform(),mask:0};
    }
    function update(state){
        const doc=state.doc;
        inputScreen=state.screen;config=doc;
        let next=0,dirty=false;
        const aspect=doc.display?doc.aspect||1.5:0;
        if(aspect&&(!panel||panel.aspect!==aspect||panel.distance!==doc.screenDistance||
            panel.span!==doc.screenWidth||panel.poke!==doc.screenPoke)){
            board=polyScreenMapping(aspect,doc.screenDistance,doc.screenWidth,doc.screenPoke);
            const texture=renderTexture(1024,1024/aspect);
            if(!panel)panel=surface('Game view',texture,new vec4(1,1,1,1));
            else panel.pass.baseTex=texture;
            panel.texture=texture;panel.aspect=aspect;
            panel.distance=doc.screenDistance;panel.span=doc.screenWidth;panel.poke=doc.screenPoke;
            panel.t.setLocalPosition(new vec3(0,0,-board.distance));
            panel.t.setLocalScale(new vec3(board.width,board.height,1));
            dirty=true;
        }
        if(!aspect&&board){
            board=null;dirty=true;
            for(const c of cursors)if(c)c.obj.enabled=false;
            for(const c of images)if(c)c.obj.enabled=false;
        }
        if(panel){
            panel.obj.enabled=!!aspect;
            if(aspect&&!board)board=polyScreenMapping(aspect,doc.screenDistance,doc.screenWidth,doc.screenPoke);
        }
        function drive(n,tex,order,capture=false){
            if(!n||!n.projection||!state.active(n)||!n.components.Camera.$enabled||!tex)return;
            const info=n.projection,w=state.world(n),entry=view(next++,capture),c=entry.c;
            if(entry.capture!==capture){entry.capture=capture;dirty=true}
            if(!entry.used||entry.mask!==info.mask){dirty=true;entry.used=true;entry.mask=info.mask}
            if(entry.texture!==tex){entry.texture=tex;c.renderTarget=tex}
            c.renderOrder=order;
            if((state.spriteMasks||state.ui?.masks)&&!entry.stencil&&Camera.depthStencilRenderTargetSupported()){
                const stencil=c.depthStencilRenderTarget||Camera.createDepthStencilRenderTarget();
                stencil.stencilClearOption=StencilClearOption.CustomValue;
                stencil.clearStencilValue=0;
                c.depthStencilRenderTarget=stencil;
                entry.stencil=true;
            }
            c.type=info.ortho?Camera.Type.Orthographic:Camera.Type.Perspective;
            c.aspect=info.aspect;c.near=Math.max(.001,info.near);c.far=Math.max(c.near+.01,info.far);
            if(info.ortho)c.size=info.size*2;
            else c.fov=info.fov*M.rad;
            const color=info.clear,background=info.color?new vec4(color[0],color[1],color[2],color[3]):new vec4(0,0,0,0);
            tex.control.clearColor=background;
            c.clearColor=background;
            entry.t.setLocalPosition(xyz(w.p));
            entry.t.setLocalRotation(rot(w.q));
            c.enabled=!capture||requiresScene||!!state.graphs?.needsBackdrop();
        }
        if(aspect)drive(state.map[doc.camera],panel.texture,camera.renderOrder-1);
        for(const n of state.nodes)if(n.projection?.target&&!n.dead&&!n.prefab)
            drive(n,target(doc,n.projection.target),camera.renderOrder-11+next);
        // Capture the lower sorting layers independently. Never sample the
        // render target currently being drawn. Reuse its camera and disable
        // the pass between bursts, including during the initial delay.
        if(aspect&&doc.captureLayer!=null){
            requiresScene=false;
            if(doc.panelShaders)for(const n of state.visible)if(n.visible&&!n.culled&&n.raw.readsBackdrop){requiresScene=true;break}
            if(!backdrop||backdrop.aspect!==aspect)
                backdrop={aspect,texture:renderTexture(1024,1024/aspect)};
            drive(state.map[doc.camera],backdrop.texture,camera.renderOrder-2,true);
        }
        for(let i=next;i<views.length;i++)if(views[i].used){
            views[i].c.enabled=false;views[i].used=false;dirty=true;
        }
        if(dirty){cache.clear();maskVersion++}
        controls(state);
    }
    function layer(index,behind){
        const key=index+(behind?32:0);
        if(cache.has(key))return cache.get(key);
        let set=board?null:main;
        for(const e of views)if(e.used&&(!e.capture||behind)&&(e.mask&(1<<index)))set=set?set.union(e.layer):e.layer;
        if(!set)set=main.except(main);
        cache.set(key,set);return set;
    }
    function assign(n,e){
        const behind=!!(board&&config.captureLayer!=null&&!n.ui&&!n.fx?.clip?.flow&&!n.raw.readsBackdrop&&
            (n.lightLayer??n.sortLayer??0)<=config.captureLayer);
        if(e.maskVersion===maskVersion&&e.layer===n.layer&&e.behind===behind)return;
        e.maskVersion=maskVersion;e.layer=n.layer;e.behind=behind;
        const set=layer(n.layer,behind);
        e.obj.layer=set;
        // Submeshes, text and tile batches live on renderer-only children.
        for(const item of e.visuals)item.visual.getSceneObject().layer=set;
        if(e.text)e.text.getSceneObject().layer=set;
        if(e.batches)for(const item of e.batches.values())item.visual.getSceneObject().layer=set;
    }
    function pointer(data){
        const slot=data.slot||0;
        let hit=board.pointer(data,!!pad);
        const button=hit&&pad?.buttonAt(hit.x,hit.y);
        if(hit&&!button&&!pad?.steering(slot)&&(hit.x<0||hit.x>1||hit.y<0||hit.y>1))hit=null;
        if(images[slot])images[slot].obj.enabled=false;
        if(cursors[slot])cursors[slot].obj.enabled=false;
        if(!hit){
            return {slot,cancel:true,x:.5,y:.5,held:false,id:0};
        }
        const result={slot,mode:data.mode||0,x:hit.x,y:hit.y,held:hit.held,strength:hit.strength,id:0,screenDirect:!!hit.direct};
        const steering=pad?.movement&&slot===1;
        if(pad?.steering(slot)||inputScreen?.visible===false&&!button&&!steering)return result;
        const asset=!steering&&!button&&inputScreen?.cursor;
        if(asset&&bindTexture){
            let icon=images[slot];
            if(!icon)icon=images[slot]=surface('Cursor',white,new vec4(1,1,1,1));
            if(icon.tex!==asset.id){
                icon.tex=asset.id;bindTexture(config,icon.tex,icon);
                icon.visual.setRenderOrder(100002);
            }
            icon.obj.enabled=true;
            const px=board.width/inputScreen.width,w=asset.sourceWidth||asset.width,h=asset.sourceHeight||asset.height;
            const hot=inputScreen.hotspot;
            icon.t.setLocalPosition(new vec3((hit.x-.5)*board.width+(w*.5-hot.x)*px,
                (hit.y-.5)*board.height+(hot.y-h*.5)*px,-board.distance+.3));
            icon.t.setLocalScale(new vec3(w*px,h*px,1));
            icon.pass.baseColor=hit.held?new vec4(1,.72,.29,1):new vec4(1,1,1,1);
            return result;
        }
        let cursor=cursors[slot];
        if(!cursor)cursor=cursors[slot]=surface('Pointer',null,new vec4(.4,1,.8,1),true);
        cursor.obj.enabled=true;
        cursor.visual.setRenderOrder(100012);
        const size=hit.direct?(hit.held?.78:1.06+hit.strength*.5):(hit.held?1.05:1.5)*Math.min(1,board.distance/112);
        cursor.pass.baseColor=hit.held?new vec4(1,.65,.12,1):hit.direct?new vec4(.96,1,.26,1):steering?new vec4(.42,.82,1,1):new vec4(.3,1,.8,1);
        cursor.t.setLocalPosition(new vec3((hit.x-.5)*board.width,(hit.y-.5)*board.height,-board.distance+.3));
        cursor.t.setLocalScale(new vec3(size,size,1));
        return result;
    }
    return {update,assign,pointer,target,map:ray=>board?.map(ray),output:()=>board?panel.texture:null,active:()=>!!board,backdrop:()=>board&&backdrop?.texture};
}
