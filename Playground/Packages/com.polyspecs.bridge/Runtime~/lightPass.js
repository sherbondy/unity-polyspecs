// An offscreen light buffer per distinct illuminated sorting-layer group.
// Draw the buffers before the ortho cameras. Only sprite and tile materials
// sample them. Alpha, unlit surfaces and world-space UI remain independent.
function polyLightPass(M,root,camera,child,xyz,rot,geometry,texture,log){
    const lamps=new Map(),passes=[],fields=[],slots=new Map(),merged=new Map(),fieldLayers=new Map();
    let groupCount=0,stamp=0,warned=false;
    const MAX=12;
    const black=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
    black.control.setPixels(0,0,1,1,new Uint8Array([0,0,0,255]));
    let last=null;
    const neutral=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
    neutral.control.setPixels(0,0,1,1,new Uint8Array([128,128,255,255]));
    const scene=global.scene;
    function passAt(i,aspect,list=passes){
        let p=list[i];
        if(!p){
            const obj=child(root,(list===fields?'2D direction ':'2D illumination ')+i),c=obj.createComponent('Component.Camera');
            c.enabled=false;c.devicePropertyUsage=Camera.DeviceProperty.None;
            c.type=Camera.Type.Orthographic;
            const tex=scene.createRenderTargetTexture(),control=tex.control;
            control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
            control.clearColorOption=ClearColorOption.CustomColor;
            const mask=LayerSet.makeUnique();
            c.renderLayer=mask;c.renderTarget=tex;
            c.renderOrder=camera.renderOrder-32-i;
            list[i]=p={obj,c,tex,mask,t:obj.getTransform()};
        }
        if(p.aspect!==aspect){
            const size=list===fields?320:384;
            p.tex.control.resolution=new vec2(Math.ceil(size*Math.min(aspect,1)),Math.ceil(size*Math.min(1/aspect,1)));
            p.aspect=aspect;p.c.aspect=aspect;
        }
        return p;
    }
    function mesh(light,entry,state,shaded){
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
        if(entry.tex!==cookie?.texture||entry.sprite!==sprite||entry.shaded!==shaded){
            entry.shaded=shaded;
            const material=shaded?(sprite?script.shadedCookieColor:script.shadedLampColor):(sprite?script.decal:script.vertex);
            entry.mat=material.clone();entry.contour=null;
            entry.pass=entry.mat.mainPass;
            entry.visual.mainMaterial=entry.mat;
            entry.tex=cookie?.texture;entry.sprite=sprite;
            texture(state.doc,entry.tex,entry);
            entry.pass.depthWrite=false;entry.pass.depthTest=false;
            entry.alpha=entry.color=null;
        }
        return !!entry.builder;
    }
    function shade(state,e,item,l,p){
        if(!e.strip){
            e.strip=ProceduralTextureProvider.createWithFormat(state.shadow2D.size,1,TextureFormat.RGBA8Unorm);
        }
        if(e.lastProfile!==p||e.dirty!==p.revision){
            e.strip.control.setPixels(0,0,state.shadow2D.size,1,p.pixels);
            e.lastProfile=p;e.dirty=p.revision;
        }
        const o=item.contour;
        if(o&&o[0]===p.r&&o[1]===l.shadowIntensity&&o[2]===l.shadowSoftness&&o[3]===l.shadowSoftnessFalloffIntensity)return;
        item.pass.occlusionTex=e.strip;
        item.pass.contourInfo=new vec4(1/p.r,M.clamp(l.shadowIntensity),M.clamp(l.shadowSoftness)*.035,M.clamp(l.shadowSoftnessFalloffIntensity));
        item.contour=[p.r,l.shadowIntensity,l.shadowSoftness,l.shadowSoftnessFalloffIntensity];
    }
    function direction(state,e,mask,index,l,k,c,profile){
        let item=e.direction;
        if(!item){
            const obj=child(e.obj,'Direction');
            const visual=obj.createComponent('Component.RenderMeshVisual');
            item=e.direction={obj,visual};
        }
        if(item.builder!==e.builder){
            item.visual.mesh=e.builder.getMesh();item.builder=e.builder;
        }
        if(!item.mat||item.sprite!==e.sprite||item.shaded!==e.shaded){
            item.sprite=e.sprite;item.shaded=e.shaded;
            const material=e.shaded?(item.sprite?script.shadedCookieDirection:script.shadedLampDirection)
                :(item.sprite?script.cookieDirection:script.lampDirection);
            item.mat=material.clone();item.contour=null;
            item.visual.mainMaterial=item.mat;item.pass=item.mat.mainPass;
            item.pass.depthWrite=false;item.pass.depthTest=false;
            item.pass.blendMode=BlendMode.Add;
            item.changed=true;item.image=false;
        }
        if(!item.image||item.tex!==e.tex){
            item.tex=e.tex;item.image=true;texture(state.doc,item.tex,item);
        }
        if(profile)shade(state,e,item,l,profile);
        const brightness=(.299*c.r+.587*c.g+.114*c.b)*k;
        if(item.changed||item.energy!==brightness||item.a!==c.a||item.z!==l.normalMapDistance){
            item.energy=brightness;item.a=c.a;item.z=l.normalMapDistance;item.changed=false;
            item.pass.baseColor=new vec4(brightness,Math.max(item.z,.0001),0,item.a);
        }
        if(item.mask!==mask){item.obj.layer=mask;item.mask=mask}
        if(item.order!==index){item.order=index;item.visual.setRenderOrder(index)}
        if(!item.on){item.obj.enabled=true;item.on=true}
    }
    function lamp(state,l,index,mask,normalMask,key,casters){
        let entry=lamps.get(key);
        if(!entry){
            const obj=child(root,'2D light '+l.$node.name);
            const visual=obj.createComponent('Component.RenderMeshVisual');
            lamps.set(key,entry={obj,visual,t:obj.getTransform()});
        }
        const profile=casters?state.shadow2D.profile(l,casters,entry.lastProfile):null;
        if(!mesh(l,entry,state,!!profile))return;
        if(profile)shade(state,entry,entry,l,profile);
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
        if(normalMask)direction(state,entry,normalMask,index,l,k,c,profile);
        else if(entry.direction?.on){entry.direction.obj.enabled=false;entry.direction.on=false}
        if(!entry.visible){entry.visible=true;entry.obj.enabled=true}
    }
    function layers(mask,list=passes,cache=merged){
        if(!cache.has(mask)){
            let result=null;
            for(let i=0;i<groupCount;i++)if(mask&(1<<i))result=result?result.union(list[i].mask):list[i].mask;
            cache.set(mask,result);
        }
        return cache.get(mask);
    }
    function update(state){
        const view=state.map[state.doc.camera];
        const levels=state.doc.display&&view?.projection?.ortho&&state.light2D?.projectLevels(view);
        stamp++;groupCount=0;
        if(levels?.size){
            const plan=state.light2D.plan(levels,MAX);
            const lights=plan.lights;
            if(plan.overflow&&!warned){warned=true;log('More than twelve distinct light buffers. Additional passes omitted.')}
            groupCount=plan.groups.length;
            for(let i=0;i<fields.length;i++)if(fields[i]&&!plan.directions[i])fields[i].c.enabled=false;
            for(let index=0;index<groupCount;index++){
                const camera=plan.cameras[index],lens=camera.projection,pose=state.world(camera);
                function configure(group,illumination){
                    let r=0,g=0,b=0;
                    if(illumination)for(const l of plan.groups[index]){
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
                configure(passAt(index,lens.aspect),true);
                if(plan.directions[index])configure(passAt(index,lens.aspect,fields),false);
            }
            if(last!==plan){
                slots.clear();last=plan;
                for(const [level,indices] of plan.slots){
                    if(!indices.some(i=>i>=0))continue;
                    const maps=Object.create(null);
                    for(let i=0;i<indices.length;i++){
                        const style=plan.styles[i],slot=indices[i];
                        maps['lightBuffer'+style[0]]=slot<0?black:passes[slot].tex;
                        if(style[3])maps['direction'+style[0]]=slot>=0&&plan.directions[slot]?fields[slot].tex:black;
                    }
                    slots.set(level,{maps,masked:plan.masked,normal:state.doc.normal2D?neutral:null});
                }
            }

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
                let live=0,lastView=null,inView=false;
                for(let bits=l.$mask;bits;bits&=bits-1){
                    const bit=bits&-bits;
                    const camera=plan.cameras[31-Math.clz32(bit)];
                    if(camera!==lastView){
                        const lens=camera.projection,pose=state.world(camera);
                        const delta=M.rotate(M.inv(pose.q),M.sub(w.p,pose.p));
                        inView=Math.abs(delta.x)<=lens.aspect*lens.size+radius&&Math.abs(delta.y)<=lens.size+radius;
                        lastView=camera;
                    }
                    if(inView)live|=bit;
                }
                // Lamps that hit different sets of silhouettes need a
                // separate visual per distinct set, even with identical
                // color and intensity. The common case keeps one object.
                if(live&&l.$variants)for(const variant of l.$variants){
                    const subset=live&variant.mask;
                    if(!subset)continue;
                    const normals=subset&l.$direction;
                    lamp(state,l,i,layers(subset),normals?layers(normals,fields,fieldLayers):null,
                        variant,variant.shadow.casters);
                    live&=~subset;
                }
                const normals=live&l.$direction;
                if(live)lamp(state,l,i,layers(live),normals?layers(normals,fields,fieldLayers):null,l,null);
            }
        }
        if(!levels?.size){
            slots.clear();last=null;
            for(const field of fields)if(field)field.c.enabled=false;
        }
        for(let i=groupCount;i<passes.length;i++)passes[i].c.enabled=false;
        for(const [l,e] of lamps)if(e.stamp!==stamp){
            if(l.light?!l.light.$variants?.includes(l)||l.light.$node.dead:l.$node.dead){e.obj.destroy();lamps.delete(l)}
            else if(e.visible!==false){e.visible=false;e.obj.enabled=false}
        }
    }
    return {update,buffer:n=>(n.paint?.view||n.raw).lit2D?slots.get(n.lightingKey):null};
}
