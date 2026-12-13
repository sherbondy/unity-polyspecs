// Real Lens Studio backend. Geometry stays in Unity units under a centimeter-scaled stage.
function polyHost(config,library,tracks,extension,handAssets) {
    const M=polyMath(),camera=script.getSceneObject().getComponent('Component.Camera');
    const {v,q,vec,ar,add,sub,scale,inv,rotate,unit}=M;
    const xyz=p=>new vec3(p.x,p.y,-p.z);
    const un=p=>v(p.x,p.y,-p.z);
    const rgba=c=>new vec4(c.r,c.g,c.b,c.a);
    const rot=r=>new quat(r.w,-r.x,-r.y,r.z);
    const scene=global.scene;
    const white=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
    white.control.setPixels(0,0,1,1,new Uint8Array([255,255,255,255]));
    let stage,root,entries,meshes,textures,world,bridge,native=null,disposed=false,reset=false,failed=false,lastPoint={x:.5,y:.5};
    const log=value=>print('[PolySpecs] '+value);
    function child(parent,name){
        const obj=scene.createSceneObject(name);
        if(parent)obj.setParent(parent);
        return obj;
    }
    function vertices(doc,id,uv){
        const unpacked=polyDecode(doc.meshes[id],s=>Base64.decode(s),native);
        if(uv)for(let p=6;p<unpacked.vertices.length;p+=8){
            unpacked.vertices[p]=unpacked.vertices[p]*uv[0]+uv[2];
            unpacked.vertices[p+1]=unpacked.vertices[p+1]*uv[1]+uv[3];
        }
        return unpacked;
    }
    function matrix(values){
        const m=new mat4();
        m.column0=new vec4(values[0],values[1],values[2],values[3]);
        m.column1=new vec4(values[4],values[5],values[6],values[7]);
        m.column2=new vec4(values[8],values[9],values[10],values[11]);
        m.column3=new vec4(values[12],values[13],values[14],values[15]);
        return m;
    }
    function skinVertices(unpacked){
        if(!unpacked.skin)return unpacked.vertices;
        const {bones,weights}=unpacked.skin;
        const output=[];
        for(let i=0;i<unpacked.vertices.length;i+=8){
            for(let j=i;j<i+8;j++)output.push(unpacked.vertices[j]);
            // Lens encodes the joint index and weight in one float. Leave
            // enough headroom that a unit weight never rounds to the next joint.
            for(let j=i/2;j<i/2+4;j++)output.push(bones[j]+Math.min(.99998,weights[j]));
        }
        return output;
    }
    function geometry(doc,id,uv,dynamic=false) {
        const key=uv?id+'@'+uv.join(','):id;
        if(!dynamic&&meshes[key])return meshes[key];
        const unpacked=vertices(doc,id,uv);
        const layout=[{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}];
        if(unpacked.skin)layout.push({name:'boneData',components:4});
        const builder=new MeshBuilder(layout);
        builder.topology=MeshTopology.Triangles;
        builder.indexType=MeshIndexType.UInt16;
        builder.appendVerticesInterleaved(skinVertices(unpacked));
        builder.appendIndices(unpacked.indices);
        if(unpacked.skin){
            const inverse=unpacked.skin.inverse;
            builder.setBones(inverse.map((_,i)=>'Joint'+i),inverse.map(matrix));
        }
        if(!builder.isValid())throw Error('MeshBuilder rejected '+id);
        builder.updateMesh();if(!dynamic)meshes[key]=builder;
        return builder;
    }
    function texture(doc,id,item){
        const pass=item.pass||(item.pass=item.mat.mainPass);
        pass.baseTex=white;
        if(!id)return;
        const info=doc.textureInfo&&doc.textureInfo[id];
        if(info&&pass.samplers&&pass.samplers.baseTex){
            const sampler=pass.samplers.baseTex;
            sampler.wrap=info.wrap===0?WrapMode.Repeat:info.wrap===2?WrapMode.MirroredRepeat:WrapMode.ClampToEdge;
            sampler.filtering=info.filter===0?FilteringMode.Nearest:FilteringMode.Bilinear;
        }
        if(!textures[id]){
            const pending=textures[id]={waiting:new Set()};
            Base64.decodeTextureAsync(doc.textures[id],asset=>{
                if(disposed||textures[id]!==pending)return;
                pending.asset=asset;
                // Ignore stale asynchronous completions after an atlas switch.
                for(const entry of pending.waiting)
                    if(entry.tex===id&&!isNull(entry.visual)&&!isNull(entry.mat))entry.mat.mainPass.baseTex=asset;
                pending.waiting.clear();
            },()=>log('Texture decode failed '+id));
        }
        const t=textures[id];
        if(t.asset)pass.baseTex=t.asset;
        else t.waiting.add(item);
    }
    function applySurface(doc,item,part,line=false){
        const variant=line?'decal':part.lit&&!part.transparent?'surface':part.texture||part.transparent?'decal':'flat';
        const swap=variant!==item.variant;
        if(swap){
            item.variant=variant;
            if(!item.materials[variant])item.materials[variant]=script[variant].clone();
            item.mat=item.materials[variant];item.pass=null;
            item.visual.mainMaterial=item.mat;
            item.last[0]=undefined;
        }
        const pass=item.pass||(item.pass=item.mat.mainPass);
        if(swap||item.tex!==part.texture){
            item.tex=part.texture;
            if(variant!=='flat')texture(doc,part.texture,item);
        }
        if(swap||item.alpha!==!!part.transparent||item.overlay!==!!part.overlay){
            item.alpha=!!part.transparent;item.overlay=!!part.overlay;
            // Opaque URP materials can store zero alpha. The decal shader
            // also serves textured opaque draws. Blending those at alpha
            // zero writes invisible depth and cuts holes in later skins.
            if(variant==='decal'&&!line)pass.blendMode=item.alpha||item.overlay?BlendMode.Normal:BlendMode.Disabled;
            pass.depthWrite=!item.alpha&&!item.overlay;
            pass.depthTest=!item.overlay;
        }
        if(variant==='surface'){
            if(swap||item.metallic!==part.metallic)pass.metallic=item.metallic=part.metallic;
            if(swap||item.roughness!==part.roughness)pass.roughness=item.roughness=part.roughness;
        }
        if(line)return;
        const uv=part.uv;
        if(item.mesh!==part.mesh){
            item.mesh=part.mesh;item.uv=uv;item.dynamic=null;
            item.visual.mesh=geometry(doc,part.mesh,uv).getMesh();
        }else if(item.uv!==uv){
            // A scrolling texture changes UVs continuously. Do not put each
            // distinct offset in the shared immutable mesh cache.
            item.uv=uv;
            if(!item.dynamic){
                item.dynamic=geometry(doc,part.mesh,uv,true);
                item.visual.mesh=item.dynamic.getMesh();
            }else{
                const builder=item.dynamic;
                const unpacked=vertices(doc,part.mesh,uv);
                if(unpacked.skin){
                    const buffer=skinVertices(unpacked);
                    for(let i=0;i<buffer.length;i+=12)builder.setVertexInterleaved(i/12,buffer.slice(i,i+12));
                }else{
                    builder.eraseVertices(0,builder.getVerticesCount());
                    builder.appendVerticesInterleaved(unpacked.vertices);
                }
                builder.updateMesh();
            }
        }
    }
    // Share a builder between frames of one line. A zero-length segment
    // hides its renderer without replacing or leaking a mesh.
    function lineSurface(state,item,n,part,eye){
        const data=state.lines.geometry(n,eye);
        if(!data)return false;
        const b=item.ribbon||(item.ribbon=new MeshBuilder([
            {name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}]));
        const topology=b.getIndicesCount()!==data.indices.length;
        if(topology){
            b.topology=MeshTopology.Triangles;b.indexType=MeshIndexType.UInt16;
            if(b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
        }
        if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
        b.appendVerticesInterleaved(data.vertices);
        if(topology)b.appendIndices(data.indices);
        if(topology&&!b.isValid())throw Error('Invalid line geometry');
        b.updateMesh();
        if(topology)item.visual.mesh=b.getMesh();
        const l=n.line,tint=part.color;
        if(!part.texture&&!l.tile){
            if(item.gradientLine!==l||item.grad!==l.revision||!item.gradient){
                item.gradientLine=l;item.grad=l.revision;
                const ink=item.gradient||(item.gradient=ProceduralTextureProvider.createWithFormat(32,1,TextureFormat.RGBA8Unorm));
                const pixels=new Uint8Array(128);
                for(let i=0;i<32;i++){
                    const c=ar(state.lines.tint(l,i/31));
                    for(let j=0;j<4;j++)pixels[4*i+j]=Math.round(255*M.clamp(c[j]));
                }
                ink.control.setPixels(0,0,32,1,pixels);
                item.mat.mainPass.baseTex=ink;
                const sampler=item.mat.mainPass.samplers?.baseTex;
                if(sampler)sampler.wrap=WrapMode.ClampToEdge;
            }
            item.mat.mainPass.baseColor=rgba(tint);
        }else{
            if(!part.texture)item.mat.mainPass.baseTex=white;
            const c=state.lines.tint(l,.5);
            item.mat.mainPass.baseColor=new vec4(tint.r*c.r,tint.g*c.g,tint.b*c.b,tint.a*c.a);
            item.grad=-1;
        }
        return true;
    }
    function clipGraphic(doc,item,part,planes){
        if(!planes){
            if(item.clip){
                item.visual.mesh=(item.dynamic||geometry(doc,part.mesh,part.uv)).getMesh();
                item.clip=null;
            }
            return true;
        }
        const old=item.clip;
        const changed=!old||old.mesh!==part.mesh||old.uv!==part.uv;
        if(!changed&&old.planes.length===planes.length&&old.planes.every((x,i)=>Math.abs(x-planes[i])<1e-6))
            return old.visible;
        const source=changed?vertices(doc,part.mesh,part.uv):old.source;
        const clipped=polyClipMesh(source,planes);
        const info=item.clip={source,planes,mesh:part.mesh,uv:part.uv,builder:old?.builder,visible:!!clipped};
        if(!clipped)return false;
        const b=info.builder||(info.builder=new MeshBuilder([
            {name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}]));
        b.topology=MeshTopology.Triangles;b.indexType=MeshIndexType.UInt16;
        if(b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
        if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
        b.appendVerticesInterleaved(clipped.vertices);b.appendIndices(clipped.indices);
        if(!b.isValid()){info.visible=false;return false}
        b.updateMesh();item.visual.mesh=b.getMesh();
        return true;
    }
    function create(n,doc){
        const obj=child(root,n.name),e={obj,t:obj.getTransform(),visuals:[],parent:null,last:[]};
        entries[n.id]=e;
        if(n.parts)for(let i=0;i<n.parts.length;i++){
            const part=n.parts[i],surface=n.raw.ui?child(obj,'Graphic'):i?child(obj,'Submesh '+i):obj;
            const visual=surface.createComponent('Component.RenderMeshVisual');
            e.visuals.push({materials:Object.create(null),visual,last:[],t:n.raw.ui?surface.getTransform():null});
        }
        if(n.label){
            const label=child(obj,'Label');
            e.text=label.createComponent('Component.Text');
            const alignment=n.raw.ui&&n.raw.ui.alignment!==undefined?n.raw.ui.alignment:4;
            const col=alignment%3,row=Math.floor(alignment/3);
            e.text.horizontalAlignment=[HorizontalAlignment.Left,HorizontalAlignment.Center,HorizontalAlignment.Right][col];
            e.text.verticalAlignment=[VerticalAlignment.Top,VerticalAlignment.Center,VerticalAlignment.Bottom][row];
            if(n.order)e.text.setRenderOrder(n.order+1);
            e.text.size=32;
            e.text.twoSided=true;
            e.text.depthTest=true;
            e.text.enableRichText=!n.ui?.plain;
            const k=Math.max(1e-6,n.label.size*43.886/32);
            if(n.raw.ui&&n.rect){
                const r=n.rect;
                e.text.horizontalOverflow=HorizontalOverflow.Overflow;
                e.text.verticalOverflow=VerticalOverflow.Overflow;
                e.text.layoutRect=Rect.create(r[0]/k,(r[0]+r[2])/k,r[1]/k,(r[1]+r[3])/k);
                e.factor=k;
            }
            label.getTransform().setLocalScale(new vec3(k,k,k));
        }
        if(n.light){
            e.light=obj.createComponent('Component.LightSource');
            e.light.lightType=LightType[n.light.type]===undefined?LightType.Point:LightType[n.light.type];
            e.light.falloffRange=n.light.range*doc.scale;
        }
        if(n.sound){
            e.audio=obj.createComponent('Component.AudioComponent');
            if(n.sound.auto&&n.sound.clip)audio(n,n.sound.clip,true,1);
        }
        return e;
    }
    function audio(n,id,playing,gain){
        const e=entries[n.id];
        if(!e||!e.audio)return;
        if(!playing){e.audio.stop(false);return}
        if(!tracks[id])return;
        e.audio.audioTrack=tracks[id];e.audio.volume=Math.max(0,Math.min(1,n.sound.volume*gain));
        e.audio.play(n.sound.loop?-1:1);
        n.sound.playing=true;
    }
    function changed(values,k,value) {
        if(values[k]===value)return false;
        values[k]=value;return true;
    }
    function colorChanged(last,c){
        if(last[0]===c.r&&last[1]===c.g&&last[2]===c.b&&last[3]===c.a)return false;
        last[0]=c.r;last[1]=c.g;last[2]=c.b;last[3]=c.a;return true;
    }
    function update(e,n,enabled,doc,state,eye){
        if(e.parent!==n.parent){
            e.obj.setParent(entries[n.parent]?entries[n.parent].obj:root);
            e.parent=n.parent;e.last=[];
        }
        const l=e.last,t=e.t,p=n.p,r=n.q,s=n.s;
        if(changed(l,0,enabled))e.obj.enabled=enabled;
        if(!enabled)return;
        if(l[1]!==p.x||l[2]!==p.y||l[3]!==p.z){t.setLocalPosition(xyz(p));l[1]=p.x;l[2]=p.y;l[3]=p.z}
        if(l[4]!==r.x||l[5]!==r.y||l[6]!==r.z||l[7]!==r.w){t.setLocalRotation(rot(r));l[4]=r.x;l[5]=r.y;l[6]=r.z;l[7]=r.w}
        const sx=n.flipX?-s.x:s.x,sy=n.flipY?-s.y:s.y;
        if(l[8]!==sx||l[9]!==sy||l[10]!==s.z){t.setLocalScale(new vec3(sx,sy,s.z));l[8]=sx;l[9]=sy;l[10]=s.z}
        const visible=n.visible&&n.sprite!==null;
        const vis=changed(l,11,visible);
        const order=changed(l,18,n.order);
        if(n.skin&&!e.skin){
            e.skin=e.obj.createComponent('Component.Skin');
            for(let i=0;i<n.skin.bones.length;i++){
                const bone=ensure(state,state.map[n.skin.bones[i]]);
                if(!bone)throw Error('Missing bone '+i+' in '+n.name);
                e.skin.setSkinBone('Joint'+i,bone.obj);
            }
        }
        if(n.line&&!e.visuals.length)e.visuals.push({materials:Object.create(null),
            visual:e.obj.createComponent('Component.RenderMeshVisual'),last:[]});
        for(let i=0;i<e.visuals.length;i++){
            const item=e.visuals[i],part=n.parts[i];
            applySurface(doc,item,part,!!n.line);
            if(n.line){
                if(order)item.visual.setRenderOrder(n.order);
                item.visual.enabled=visible&&lineSurface(state,item,n,part,eye);
                continue;
            }
            if(e.skin&&item.skin!==e.skin){item.visual.setSkin(e.skin);item.skin=e.skin}
            if(order)item.visual.setRenderOrder(n.order);
            if(item.t&&n.ui&&n.ui.draw){
                const d=n.ui.draw;
                if(item.last[4]!==d[0]||item.last[5]!==d[1]){
                    item.t.setLocalScale(new vec3(d[0],d[1],1));
                    item.last[4]=d[0];item.last[5]=d[1];
                }
                if(item.last[6]!==d[2]||item.last[7]!==d[3]){
                    item.t.setLocalPosition(new vec3(d[2],d[3],0));
                    item.last[6]=d[2];item.last[7]=d[3];
                }
                const enabled=n.visible&&d[4]>0&&Math.abs(d[0]*d[1])>1e-8&&
                    (!n.ui.planes&&!item.clip||clipGraphic(doc,item,part,n.ui.planes));
                if(changed(item.last,8,enabled))item.visual.enabled=enabled;
            }else if(vis)item.visual.enabled=visible;
            const tint=part.displayColor||part.color;
            if(colorChanged(item.last,tint))item.pass.baseColor=item.alpha||item.overlay?rgba(tint):new vec4(tint.r,tint.g,tint.b,1);
        }
        if(e.text){
            const ink=n.label.displayColor||n.label.color;
            if(changed(l,15,n.visible&&ink.a>0))e.text.enabled=n.visible&&ink.a>0;
            if(e.factor&&n.ui){
                const r=n.rect,k=e.factor;
                if(l[16]!==r[2]||l[17]!==r[3]){
                    e.text.layoutRect=Rect.create(r[0]/k,(r[0]+r[2])/k,r[1]/k,(r[1]+r[3])/k);
                    l[16]=r[2];l[17]=r[3];
                }
            }
            if(changed(l,12,n.label.text))e.text.text=n.label.text;
            if(colorChanged(e.color||(e.color=[]),ink))e.text.textFill.color=rgba(ink);
        }
        if(e.light) {
            const c=n.light.color;
            if(changed(l,13,n.light.enabled))e.light.enabled=n.light.enabled;
            if(changed(l,14,n.light.intensity))e.light.intensity=n.light.intensity;
            if(colorChanged(e.color||(e.color=[]),c))e.light.color=new vec3(c.r,c.g,c.b);
        }
        if(e.audio)n.sound.playing=e.audio.isPlaying();
    }
    // Dormant sample menus can contain thousands of graphics. Delay native
    // allocation until first use. Keep parents and non-visible skin bones
    // addressable even when they precede their renderer in a different tree.
    function ensure(state,n){
        if(!n||n.dead||n.prefab)return null;
        if(entries[n.id])return entries[n.id];
        const e=create(n,state.doc);
        const parent=ensure(state,state.map[n.parent]);
        if(parent)e.obj.setParent(parent.obj);
        e.parent=n.parent;
        if(!state.active(n)){e.obj.enabled=false;e.last[0]=false}
        return e;
    }
    function object(id){
        if(!world||!entries)return null;
        const entry=ensure(world,world.map[id]);
        return entry?entry.obj:null;
    }
    function sync(state){
        if(state.doc.followCamera&&state.map[state.doc.camera]){
            const frame=state.world(state.map[state.doc.camera]),view=inv(frame.q);
            root.getTransform().setLocalPosition(xyz(add(scale(rotate(view,frame.p),-state.doc.scale),scale(vec(state.doc.offset),100))));
            root.getTransform().setLocalRotation(rot(view));
        }
        for(const n of state.hidden)if(entries[n.id])update(entries[n.id],n,false,state.doc,state,null);
        state.hidden.clear();
        let eye=null;
        for(const n of state.visible){
            const e=ensure(state,n);
            if(n.parent!==e.parent)ensure(state,state.map[n.parent]);
            if(n.visible&&n.line&&!eye)eye=un(root.getTransform().getInvertedWorldTransform().multiplyPoint(camera.getTransform().getWorldPosition()));
            update(e,n,true,state.doc,state,eye);
        }
    }
    function destroy(n){
        if(entries[n.id]){if(!isNull(entries[n.id].obj))entries[n.id].obj.destroy();delete entries[n.id]}
    }
    function receive(topic,payload){
        if(bridge)bridge.message(topic,String(payload));
        else if(world)world.receive(topic,String(payload));
    }
    function send(topic,payload){
        if(topic==='polyspecs.recenter'){placementFrames=1;return}
        if(extension)extension(topic,payload,receive,entries);
    }
    function mount(doc,program) {
        // A new snapshot replaces objects without recentering an anchored board.
        const preserve=stage&&!isNull(stage)&&world&&world.doc.name===doc.name;
        const previous=preserve&&stage.getTransform();
        const oldPosition=previous&&previous.getWorldPosition(),oldRotation=previous&&previous.getWorldRotation();
        if(world&&world.ui)world.ui.close();
        if(stage&&!isNull(stage))stage.destroy();
        entries=Object.create(null);meshes=Object.create(null);textures=Object.create(null);
        stage=child(null,'PolySpecs • '+doc.name);
        root=child(stage,'Unity world');
        if(preserve){
            stage.getTransform().setWorldPosition(oldPosition);
            stage.getTransform().setWorldRotation(oldRotation);
        }else placementFrames=4;
        const view=inv(vec(doc.rotation)),position=add(scale(rotate(view,vec(doc.origin)),-doc.scale),scale(vec(doc.offset),100));
        const t=root.getTransform();
        t.setLocalPosition(xyz(position));t.setLocalRotation(rot(view));t.setLocalScale(new vec3(doc.scale,doc.scale,doc.scale));
        const fill=child(stage,'Studio fill').createComponent('Component.LightSource');
        fill.lightType=LightType.Ambient;fill.intensity=.56;fill.color=new vec3(.96,.98,1);
        world=polyScene(doc,program,{log,sync,destroy,audio,send,keyboard:typeof polyKeyboard==='function'?polyKeyboard:null,store:global.persistentStorageSystem.store,restart:()=>{reset=true}},native);
        log(doc.name+' ready | '+world.nodes.length+' objects | '+Object.keys(meshes).length+' meshes | '+program.length+' methods | '+(native?'NDK':'portable'));
        failed=false;return world;
    }
    function submit(data){
        if(!world)return;
        if(!data.cancel&&data.ray&&!data.point){
            const r=data.ray,origin=v(r[0],r[1],r[2]),direction=v(r[3],r[4],r[5]);
            const closest=world.physics.raycast({origin,direction});
            data.point=ar(closest?closest.point:add(origin,scale(direction,2)));
            if(closest&&!data.id)data.id=closest.transform.$node.id;
        }
        if(bridge)bridge.spatial(data);
        else if(world.spatial)world.spatial.update(data);
        else world.pointer(data.x,data.y,data.held,data.id);
    }
    function surface(hit){
        if(bridge)bridge.surface(hit);
        else if(world&&world.spatial)world.spatial.surface(hit);
    }
    const tracking=handAssets?polyTracking(M,handAssets,scene,camera,()=>root&&root.getTransform(),submit,surface,log):null;
    function point(pos,pressed){
        lastPoint=pos;
        const x=pos.x,y=1-pos.y;
        let id=0,ray=null;
        if(world) {
            const screen=new vec2(pos.x,pos.y);
            const matrix=root.getTransform().getInvertedWorldTransform();
            const origin=un(matrix.multiplyPoint(camera.getTransform().getWorldPosition()));
            const end=un(matrix.multiplyPoint(camera.screenSpaceToWorldSpace(screen,100)));
            const direction=unit(sub(end,origin));
            ray=ar(origin).concat(ar(direction));
            if(world.ui)world.ui.ray({origin,direction});
            const hit=world.physics.raycast({origin,direction});
            if(hit)id=hit.transform.$node.id;
            for(const n of world.nodes)if(n.button&&n.rect&&entries[n.id]&&world.active(n)){
                const inv=entries[n.id].t.getInvertedWorldTransform();
                const a=inv.multiplyPoint(camera.getTransform().getWorldPosition()),b=inv.multiplyPoint(camera.screenSpaceToWorldSpace(screen,100));
                const d=-a.z/(b.z-a.z),px=a.x+d*(b.x-a.x),py=a.y+d*(b.y-a.y);
                if(d>0&&px>=n.rect[0]&&px<=n.rect[0]+n.rect[2]&&py>=n.rect[1]&&py<=n.rect[1]+n.rect[3])id=n.id;
            }
        }
        if(world&&world.spatial&&ray){
            submit({slot:0,x,y,held:pressed,id,mode:0,strength:+pressed,ray,rotation:ar(M.look(v(ray[3],ray[4],ray[5])))});
        }else if(bridge)bridge.pointer(x,y,pressed,id);
        else if(world)world.pointer(x,y,pressed,id);
    }
    function event(name,handle){script.createEvent(name).bind(handle)}
    event('TouchStartEvent',e=>point(e.getTouchPosition(),true));
    event('TouchMoveEvent',e=>point(e.getTouchPosition(),true));
    event('TouchEndEvent',e=>point(e.getTouchPosition(),false));
    try {
        const gesture=require('LensStudio:GestureModule');
        for(const hand of [GestureModule.HandType.Left,GestureModule.HandType.Right]){
            const side=hand===GestureModule.HandType.Left?1:2;
            const detailed=()=>tracking&&world&&world.spatial;
            let targeting=null,pinched=false;
            if(tracking)gesture.getPinchStrengthEvent(hand).add(a=>tracking.strength(side,a.strength));
            gesture.getTargetingDataEvent(hand).add(args=>{
                if(detailed()){tracking.aim(side,args);return}
                if(!args.isValid)return;
                targeting=camera.worldSpaceToScreenSpace(args.rayOriginInWorld.add(args.rayDirectionInWorld.uniformScale(180)));
                if(pinched||args.handIntendsToTarget)point(targeting,pinched);
            });
            gesture.getPinchDownEvent(hand).add(()=>{pinched=true;if(detailed())tracking.pinch(side,true);else point(targeting||lastPoint,true)});
            gesture.getPinchUpEvent(hand).add(()=>{pinched=false;if(detailed())tracking.pinch(side,false);else point(targeting||lastPoint,false)});
        }
    }catch(error){log('Pinch provider unavailable. Touch enabled. '+error)}
    event('OnPauseEvent',()=>{if(tracking)tracking.pause();if(world)world.pause(true)});
    event('OnResumeEvent',()=>{if(world)world.pause(false)});
    event('OnDestroyEvent',()=>{
        disposed=true;if(tracking)tracking.close();if(bridge)bridge.close();
        if(world&&world.ui)world.ui.close();
        if(stage&&!isNull(stage))stage.destroy();
    });
    let frames=0,placementFrames=0;
    event('UpdateEvent',()=>{
        if(disposed||failed)return;
        try{
            if(stage&&(placementFrames>0||world&&world.doc.followViewer)){
                const viewer=camera.getTransform();
                stage.getTransform().setWorldPosition(viewer.getWorldPosition());
                stage.getTransform().setWorldRotation(viewer.getWorldRotation());
                if(placementFrames>0)placementFrames--;
            }
            if(world&&!bridge&&world.doc.xr&&world.doc.xr.trackedCamera!==undefined&&!world.doc.followCamera){
                const view=world.map[world.doc.camera];
                if(view&&world.active(view)){
                    const t=root.getTransform(),viewer=camera.getTransform(),mode=world.doc.xr.trackedCamera;
                    if(mode!==1)world.move(view,un(t.getInvertedWorldTransform().multiplyPoint(viewer.getWorldPosition())));
                    if(mode!==2){
                        const r=t.getWorldRotation().invert().multiply(viewer.getWorldRotation());
                        world.turn(view,q(-r.x,-r.y,r.z,r.w));
                    }
                }
            }
            if(tracking&&world)tracking.tick(getDeltaTime(),world.doc.xr);
            if(bridge)bridge.tick(getDeltaTime());
            else if(world){
                world.tick(getDeltaTime());
                if(reset){reset=false;mount(config.data,config.program)}
                if(++frames===60)log('60 frames | '+world.nodes.length+' objects');
            }
        }catch(error){failed=true;log('FAULT '+error+' '+error.stack);throw error}
    });
    function start(){
        if(disposed)return;
        try{startScene()}
        catch(error){failed=true;log('FAULT mounting '+error+' '+error.stack);throw error}
    }
    function startScene(){
        if(config.live)bridge=polyLive(config,mount,log,send);
        else mount(config.data,config.program);
        global.PolySpecs={receive,submit,surface,recenter:()=>{placementFrames=1},object};
    }
    if(library)library.load().then(module=>{
        if(module.version===1)native=module;
        start();
    },err=>{log('NDK unavailable, using JS. '+err);start()});
    else start();
}
