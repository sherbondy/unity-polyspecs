// An offscreen light buffer per distinct illuminated sorting-layer group.
// Draw the buffers before the ortho cameras. Only sprite and tile materials
// sample them. Alpha, unlit surfaces and world-space UI remain independent.
function polyLightPass(M,root,camera,child,xyz,rot,geometry,texture,log){
    const lamps=new Map(),passes=[],slots=new Map(),merged=new Map();
    let groupCount=0,stamp=0,warned=false;
    const MAX=12;
    const black=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
    black.control.setPixels(0,0,1,1,new Uint8Array([0,0,0,255]));
    let last=null;
    const scene=global.scene;
    function passAt(i,aspect){
        let p=passes[i];
        if(!p){
            const obj=child(root,'2D illumination '+i),c=obj.createComponent('Component.Camera');
            c.enabled=false;c.devicePropertyUsage=Camera.DeviceProperty.None;
            c.type=Camera.Type.Orthographic;
            const tex=scene.createRenderTargetTexture(),control=tex.control;
            control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
            control.clearColorOption=ClearColorOption.CustomColor;
            const mask=LayerSet.makeUnique();
            c.renderLayer=mask;c.renderTarget=tex;
            c.renderOrder=camera.renderOrder-32-i;
            passes[i]=p={obj,c,tex,mask,t:obj.getTransform()};
        }
        if(p.aspect!==aspect){
            const size=384;
            p.tex.control.resolution=new vec2(Math.ceil(size*Math.min(aspect,1)),Math.ceil(size*Math.min(1/aspect,1)));
            p.aspect=aspect;p.c.aspect=aspect;
        }
        return p;
    }
    function mesh(light,entry,state){
        const sprite=light.lightType===2,cookie=light.lightCookieSprite;
        if(sprite&&!cookie)return false;
        const name=sprite?cookie.mesh:[light.lightType,light.pointLightOuterRadius,light.pointLightInnerRadius,
            light.pointLightOuterAngle,light.pointLightInnerAngle,light.shapeLightFalloffSize,light.falloffIntensity].join('/');
        if(entry.key!==name||entry.path!==light.shapePath){
            entry.key=name;entry.path=light.shapePath;
            if(sprite){
                entry.builder=geometry(state.doc,cookie.mesh,null,false,true);
            }else{
                const data=state.light2D.geometry(light);
                if(!data.indices.length){entry.builder=null;return false}
                const b=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},
                    {name:'texture0',components:2},{name:'color',components:4}]);
                b.topology=MeshTopology.Triangles;b.indexType=MeshIndexType.UInt16;
                b.appendVerticesInterleaved(data.vertices);b.appendIndices(data.indices);
                if(!b.isValid())throw Error('Invalid 2D light volume '+light.$node.name);
                b.updateMesh();entry.builder=b;
            }
            entry.visual.mesh=entry.builder.getMesh();
        }
        if(entry.tex!==cookie?.texture||entry.sprite!==sprite){
            entry.mat=(sprite?script.decal:script.vertex).clone();
            entry.pass=entry.mat.mainPass;
            entry.visual.mainMaterial=entry.mat;
            entry.tex=cookie?.texture;entry.sprite=sprite;
            texture(state.doc,entry.tex,entry);
            entry.pass.depthWrite=false;entry.pass.depthTest=false;
            entry.alpha=entry.color=null;
        }
        return !!entry.builder;
    }
    function lamp(state,l,index,mask){
        let entry=lamps.get(l);
        if(!entry){
            const obj=child(root,'2D light '+l.$node.name);
            const visual=obj.createComponent('Component.RenderMeshVisual');
            lamps.set(l,entry={obj,visual,t:obj.getTransform()});
        }
        if(!mesh(l,entry,state))return;
        entry.stamp=stamp;
        if(entry.mask!==mask){entry.mask=mask;entry.obj.layer=mask}
        const w=state.world(l.$node);
        if(entry.world!==w){
            entry.t.setLocalPosition(xyz(w.p));entry.t.setLocalRotation(rot(w.q));
            const s=w.s;
            entry.t.setLocalScale(l.lightType===3?new vec3(1,1,1):new vec3(s.x,s.y,1));
            entry.world=w;
        }
        if(entry.order!==index){entry.order=index;entry.visual.setRenderOrder(index)}
        if(entry.alpha!==l.alpha){
            entry.alpha=l.alpha;
            entry.pass.blendMode=l.alpha?BlendMode.Normal:BlendMode.Add;
        }
        const c=l.color,k=l.intensity*.25,last=entry.color;
        if(!last||last[0]!==c.r||last[1]!==c.g||last[2]!==c.b||last[3]!==c.a||last[4]!==k){
            entry.pass.baseColor=new vec4(c.r*k,c.g*k,c.b*k,c.a);
            entry.color=[c.r,c.g,c.b,c.a,k];
        }
        if(!entry.visible){entry.visible=true;entry.obj.enabled=true}
    }
    function layers(mask){
        if(!merged.has(mask)){
            let result=null;
            for(let i=0;i<groupCount;i++)if(mask&(1<<i))result=result?result.union(passes[i].mask):passes[i].mask;
            merged.set(mask,result);
        }
        return merged.get(mask);
    }
    function update(state){
        const view=state.map[state.doc.camera],lens=view?.projection;
        const levels=new Set();
        stamp++;groupCount=0;
        if(state.doc.display&&lens?.ortho&&state.light2D)
            for(const n of state.visible)if(n.raw.lit2D)levels.add(n.lightLayer??n.sortLayer);
        if(levels.size){
            const pose=state.world(view);
            const plan=state.light2D.plan(levels,MAX);
            const lights=plan.lights;
            if(plan.overflow&&!warned){warned=true;log('More than twelve distinct light buffers. Additional passes omitted.')}
            groupCount=plan.groups.length;
            for(let index=0;index<groupCount;index++){
                const group=passAt(index,lens.aspect);
                let r=0,g=0,b=0;
                for(const l of plan.groups[index]){
                    r+=l.intensity*l.color.r;g+=l.intensity*l.color.g;b+=l.intensity*l.color.b;
                }
                const cam=group.c;
                cam.enabled=true;
                if(group.pose!==pose){
                    group.pose=pose;
                    group.t.setLocalPosition(xyz(pose.p));group.t.setLocalRotation(rot(pose.q));
                }
                if(group.size!==lens.size){group.size=lens.size;cam.size=lens.size*2}
                if(group.near!==lens.near||group.far!==lens.far){
                    group.near=lens.near;group.far=lens.far;
                    cam.near=Math.max(.001,lens.near);cam.far=lens.far;
                }
                if(group.r!==r||group.g!==g||group.b!==b){
                    group.r=r;group.g=g;group.b=b;
                    const clear=new vec4(r*.25,g*.25,b*.25,1);
                    cam.clearColor=clear;group.tex.control.clearColor=clear;
                }
            }
            if(last!==plan){
                slots.clear();last=plan;
                for(const [level,indices] of plan.slots){
                    if(!indices.some(i=>i>=0))continue;
                    const maps=Object.create(null);
                    for(let i=0;i<indices.length;i++)
                        maps['lightBuffer'+plan.styles[i][0]]=indices[i]<0?black:passes[indices[i]].tex;
                    slots.set(level,{maps,masked:plan.masked});
                }
            }
            const halfX=lens.aspect*lens.size,halfY=lens.size;
            for(let i=0;i<lights.length;i++){
                const l=lights[i];
                if(!l.$mask||l.intensity<=0||l.color.a<=0)continue;
                const w=state.world(l.$node);
                let radius=Infinity;
                if(l.lightType===3)radius=l.pointLightOuterRadius;
                else if(l.lightType===2&&l.lightCookieSprite){
                    const a=l.lightCookieSprite;
                    radius=Math.hypot((Math.abs(a.center[0])+a.size[0]*.5)*w.s.x,(Math.abs(a.center[1])+a.size[1]*.5)*w.s.y);
                }
                const delta=M.rotate(M.inv(pose.q),M.sub(w.p,pose.p));
                if(Math.abs(delta.x)>halfX+radius||Math.abs(delta.y)>halfY+radius)continue;
                lamp(state,l,i,layers(l.$mask));
            }
        }
        if(!levels.size){slots.clear();last=null}
        for(let i=groupCount;i<passes.length;i++)passes[i].c.enabled=false;
        for(const [l,e] of lamps)if(e.stamp!==stamp){
            if(l.$node.dead){e.obj.destroy();lamps.delete(l)}
            else if(e.visible!==false){e.visible=false;e.obj.enabled=false}
        }
    }
    return {update,buffer:n=>n.raw.lit2D?slots.get(n.lightLayer??n.sortLayer):null};
}
