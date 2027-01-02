function polySyncLight(e,l,selected,scale,soft=true){
    const light=e.light;
    if(e.lightLayers&&e.boundLayers!==e.lightLayers){
        light.renderLayer=e.boundLayers=e.lightLayers;
    }
    const changed=e.lightKind!==l.type;
    if(changed){
        e.lightKind=l.type;
        light.lightType=LightType[l.type]??LightType.Point;
    }
    if(l.type==='Spot'){
        if(changed||e.outer!==l.angle)light.outerConeAngleDegrees=(e.outer=l.angle)/2;
        if(changed||e.inner!==l.inner)light.innerConeAngleDegrees=(e.inner=l.inner)/2;
    }
    if(typeof ShadowType!=='undefined'){
        const mode=selected?(soft?l.shadows:Math.min(1,l.shadows)):0;
        if(changed||e.shadow!==mode){
            e.shadow=mode;
            light.shadowType=mode?ShadowType.ShadowMap:ShadowType.None;
            if(mode){
                // Keep the cone and the origin of a spot light authored.
                // A directional light has no finite location in Unity.
                light.autoLightSourcePosition=l.type==='Directional';
                light.autoShadowFrustumSize=l.type==='Directional';
                light.shadowBlurRadius=mode===2?1.5:0;
            }
        }
        if(mode&&(changed||e.strength!==l.shadowStrength))
            light.shadowDensity=e.strength=l.shadowStrength;
        if(mode&&(changed||e.near!==l.shadowNearPlane*scale))
            light.shadowFrustumNearClipPlane=e.near=l.shadowNearPlane*scale;
    }
    if(changed||e.lightRange!==l.range*scale)light.falloffRange=e.lightRange=l.range*scale;
}

// IDs supplied by Lens can be sparse and can be reused immediately after up.
// Only the first contact owns compatibility mouse and pointer callbacks.
// A remaining finger must never take over the previous finger's drag.
function polyTouchRouter(dispatch){
    const active=new Map();
    function routeTouch(e,phase){
        const id=typeof e.getTouchId==='function'?e.getTouchId():0;
        if(!Number.isFinite(id))return;
        let slot=active.get(id);
        const pos=e.getTouchPosition();
        if(phase===1){
            if(slot!==undefined||active.size>=10||!pos||!Number.isFinite(pos.x+pos.y))return;
            slot=0;
            if(active.size){
                const used=new Set(active.values());
                slot=3;
                while(used.has(slot))slot++;
            }
            active.set(id,slot);
        }else if(slot===undefined)return;
        const invalid=!pos||!Number.isFinite(pos.x+pos.y);
        const canceled=invalid||phase===3&&typeof e.isCancelled==='function'&&e.isCancelled();
        if(canceled||phase===3)active.delete(id);
        dispatch(invalid?{x:0,y:0}:pos,phase!==3&&!canceled,slot,canceled);
    }
    function reset(){
        for(const slot of active.values())dispatch({x:0,y:0},false,slot,true);
        active.clear();
    }
    return {receive:routeTouch,reset};
}

// Renderer lists change order as the camera moves. Lens visuals retain
// their Skin and MeshBuilder bindings even when hidden. Pool compatible
// layouts separately while keeping command order and public IDs intact.
function polyDrawPool(){
    const pools=Array.from({length:8},()=>({items:[],end:0,next:0}));
    let previous=0;
    return function(draws,entries,create,doc,show,read){
        for(const pool of pools)pool.next=0;
        let combined=0,submissions=0;
        for(let at=0;at<draws.length;){
            const next=draws[at];
            const batch=read&&next.spriteRun&&polySpriteRun(draws,at,doc,read);
            const n=batch||next;
            const type=batch?7:n.line?5:n.kind==='SpriteRenderer'?6:n.drawMesh?1:n.cloth?2:n.skin?3:n.morph?4:0;
            const pool=pools[type],i=pool.next++;
            const item=pool.items[i]||(pool.items[i]=create(n,doc));
            const end=at+(batch?.spriteCount||1);
            if(batch){combined+=end-at;submissions++}
            for(;at<end;at++)entries[draws[at].id]=item;
            show(item,n);
        }
        // Retire only the tail of each layout. A shorter list can still
        // leave a formerly used slot visible inside the new ID range.
        for(const pool of pools){
            for(let i=pool.next;i<pool.end;i++){
                const item=pool.items[i];
                item.obj.enabled=false;item.last[0]=false;
            }
            pool.end=pool.next;
        }
        for(let i=draws.length;i<previous;i++)delete entries[-1000000-i];
        previous=draws.length;
        return {combined,submissions};
    };
}

// RenderMeshVisual has no clearSkin. A persistent renderer can drop its
// rig (sprite swap, cloth activation) without changing its transform.
// Replace each bound component on its actual owner. Never carry over a
// cached builder, material pass, stencil or shadow flag to a new visual.
function polyUnbindRig(e){
    e.rig=null;e.reflect=false;
    for(let i=0;i<e.visuals.length;i++){
        const item=e.visuals[i];
        if(!item.skin)continue;
        const surface=item.visual.getSceneObject();
        item.visual.destroy();
        e.visuals[i]={materials:Object.create(null),t:item.t,last:[],
            visual:surface.createComponent('Component.RenderMeshVisual')};
    }
}

// Real Lens Studio backend. Geometry stays in Unity units under a centimeter-scaled stage.
function polyHost(config,library,tracks,extension,handAssets,navigation,fontLibrary,computeLibrary,pluginLibrary,archiveLibrary,clothLibrary,planarLibrary,imageLibrary) {
    let openCore2D=null,openPlanar=null,openCloth=null,bakeNavigation=null,openFace=null,compute=null,archive=null,images=null;
    const M=polyMath(),camera=script.getSceneObject().getComponent('Component.Camera');
    const {v,q,vec,ar,add,sub,scale,inv,rotate,unit}=M;
    const xyz=p=>new vec3(p.x,p.y,-p.z);
    const un=p=>v(p.x,p.y,-p.z);
    const rgba=c=>new vec4(c.r,c.g,c.b,c.a);
    const rot=r=>new quat(r.w,-r.x,-r.y,r.z);
    const scene=global.scene;
    const white=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
    white.control.setPixels(0,0,1,1,new Uint8Array([255,255,255,255]));
    let display=null,lightPass=null,forward=null,comfort=null,panelShader=null,canvasStencil=null;
    let stage,root,entries,meshes,textures,world,bridge,native=null,disposed=false,reset=false,failed=false,lastPoint={x:.5,y:.5};
    let layoutOnly=false,openPlugins=null;
    const log=value=>print('[PolySpecs] '+value);
    const pad=typeof polyBluetooth==='function'?polyBluetooth(log):null;
    function haptic(side,amplitude,duration,frequency){
        if(extension?.haptic)return extension.haptic(side,amplitude,duration,frequency)===true;
        // A dual-motor gamepad cannot target a hand or set a precise Hz value.
        if(!pad)return false;
        const mix=frequency?Math.min(1,frequency/250):.5;
        return pad.rumble(amplitude*(1-mix),amplitude*mix,duration);
    }
    function child(parent,name){
        const obj=scene.createSceneObject(name);
        if(parent){obj.setParent(parent);if(display)obj.layer=parent.layer}
        return obj;
    }
    function vertices(doc,id,uv,plain=false,derive=false,compact=false){
        const mesh=doc.meshes[id];
        const src=mesh.runtime;
        const unpacked=src?{vertices:src.vertices.slice(),indices:src.indices.slice(),mode:src.mode,
            uv1:src.uv1,color32:src.color32,tangent:src.tangent,skin:plain?null:src.skin}:
            polyDecode(plain?{v:mesh.v,i:mesh.i,mode:mesh.mode,uv1:mesh.uv1}:mesh,decodeBytes,native,compact);
        if(src&&unpacked.skin?.collapsed)for(const i of unpacked.skin.collapsed)
            unpacked.vertices[i*8]=unpacked.vertices[i*8+1]=unpacked.vertices[i*8+2]=0;
        if(derive&&!unpacked.tangent)unpacked.tangent=polyTangents(unpacked.vertices,unpacked.mode?[]:unpacked.indices);
        if(uv)for(let p=6;p<unpacked.vertices.length;p+=8){
            unpacked.vertices[p]=unpacked.vertices[p]*uv[0]+uv[2];
            unpacked.vertices[p+1]=unpacked.vertices[p+1]*uv[1]+uv[3];
        }
        return unpacked;
    }
    // Downloaded mesh buffers are already unpacked from the transport.
    // Base64 remains the storage format for inline fields.
    function decodeBytes(source){
        return source instanceof Uint8Array?source:Base64.decode(source);
    }
    function matrix(values){
        const m=new mat4();
        m.column0=new vec4(values[0],values[1],values[2],values[3]);
        m.column1=new vec4(values[4],values[5],values[6],values[7]);
        m.column2=new vec4(values[8],values[9],values[10],values[11]);
        m.column3=new vec4(values[12],values[13],values[14],values[15]);
        return m;
    }
    function skinVertices(unpacked,positions=unpacked.vertices,from=0,to=positions.length){
        const {tangent,skin,color32,uv1}=unpacked;
        if(!skin&&!tangent&&!color32&&!uv1){
            if(!from&&to===positions.length&&Array.isArray(positions))return positions;
            return Array.prototype.slice.call(positions,from,to);
        }
        const output=[];
        for(let i=from;i<to;i+=8){
            for(let j=i;j<i+8;j++)output.push(positions[j]);
            if(uv1)output.push(uv1[i/4],uv1[i/4+1]);
            if(tangent)for(let j=i/2;j<i/2+4;j++)output.push(tangent[j]);
            if(color32)for(let j=i/2;j<i/2+4;j++)output.push(color32[j]/255);
            // Lens encodes the joint index and weight in one float. Leave
            // enough headroom that a unit weight never rounds to the next joint.
            if(skin)for(let j=i/2;j<i/2+4;j++)output.push(skin.bones[j]+Math.min(.99998,skin.weights[j]));
        }
        return output;
    }
    // MeshBuilder accepts JavaScript number arrays. Bound both temporary
    // arrays, preserve absolute indices and split only at full vertices or
    // triangles. All batches must precede the skin palette conversion.
    function appendGeometry(builder,source,positions=source.vertices,topology=true){
        const limit=1024*8;
        for(let i=0;i<positions.length;i+=limit)
            builder.appendVerticesInterleaved(skinVertices(source,positions,i,Math.min(i+limit,positions.length)));
        if(!topology)return;
        const indices=source.indices,step=4096*3;
        for(let i=0;i<indices.length;i+=step)
            builder.appendIndices(Array.prototype.slice.call(indices,i,i+step));
    }
    function sameUV(a,b){
        // A translated Shader Graph owns its UV transform and leaves null
        // here. Optional snapshots of that same missing transform are
        // undefined. Neither changes the vertex stream or the skin palette.
        return a===b||a==null&&b==null||!!(a&&b&&a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2]&&a[3]===b[3]);
    }
    const generated=new WeakMap();
    function geometry(doc,id,uv,dynamic=false,plain=false,derive=false) {
        const key=(derive?'tangent:':'')+(plain?'static:':'')+(uv?id+'@'+uv.join(','):id);
        let pool=meshes;
        if(!dynamic&&doc.meshes[id]?.runtime){
            const asset=doc.meshes[id];
            pool=generated.get(asset);
            if(!pool){pool=Object.create(null);generated.set(asset,pool)}
        }
        if(!dynamic&&pool[key])return pool[key];
        const builder=meshBuilder(id,vertices(doc,id,uv,plain,derive,true));
        if(!dynamic)pool[key]=builder;
        return builder;
    }
    // setBones can split the index buffer and map global joints to
    // draw-local palettes. Never write the original influence numbers
    // into that converted buffer. Supply complete source data first.
    function primitiveTopology(mode){
        switch(mode){
        case 3:return MeshTopology.Lines;
        case 4:return MeshTopology.LineStrip;
        case 5:return MeshTopology.Points;
        default:return MeshTopology.Triangles;
        }
    }
    function meshBuilder(id,unpacked,positions=unpacked.vertices){
        const layout=[{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}];
        if(unpacked.uv1)layout.push({name:'texture1',components:2});
        if(unpacked.tangent)layout.push({name:'tangent',components:4});
        if(unpacked.color32)layout.push({name:'color',components:4});
        if(unpacked.skin)layout.push({name:'boneData',components:4});
        const builder=new MeshBuilder(layout);
        builder.topology=primitiveTopology(unpacked.mode);
        builder.indexType=MeshIndexType.UInt16;
        appendGeometry(builder,unpacked,positions);
        if(unpacked.skin){
            const inverse=unpacked.skin.inverse;
            builder.setBones(inverse.map((_,i)=>'Joint'+i),inverse.map(matrix));
        }
        if(!builder.isValid())throw Error('MeshBuilder rejected '+id);
        builder.updateMesh();
        return builder;
    }
    function editableSurface(state,item,draw){
        const {mesh,part,data,skin}=draw,graph=state.doc.panelShaders?.[part.meshShader];
        const colors=!!mesh.colors.length||!!graph?.colors;
        const tangent=item.variant==='mappedNormal'||!!graph?.tangent,secondary=item.variant!=='distanceField'&&!!mesh.uv2?.length,
            extended=secondary||item.variant==='distanceField';
        if(item.stream===mesh&&item.revision===mesh.revision&&item.batch===data&&item.uv===part.uv&&
            item.tangent===tangent&&item.extended===extended&&item.secondary===secondary&&item.palette===skin)return;
        let builder=item.editable;
        // Skin conversion rewrites the index buffer and assigns local
        // joint palettes. Build from the original draw after a mesh swap,
        // morph or quality change. Static poses reuse the same GPU mesh.
        if(!builder||skin||item.palette||item.mode!==data.mode||item.colors!==colors||item.tangent!==tangent||item.extended!==extended){
            const layout=[{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}];
            if(colors)layout.push({name:'color',components:4});
            if(extended)layout.push({name:'texture1',components:2});
            if(tangent)layout.push({name:'tangent',components:4});
            if(skin)layout.push({name:'boneData',components:4});
            builder=item.editable=new MeshBuilder(layout);
            item.mode=data.mode;
            builder.topology=primitiveTopology(item.mode);builder.indexType=MeshIndexType.UInt16;
            item.colors=colors;item.tangent=tangent;item.extended=extended;item.secondary=secondary;item.batch=null;
        }
        const topology=item.batch!==data;
        if(topology&&builder.getIndicesCount())builder.eraseIndices(0,builder.getIndicesCount());
        if(builder.getVerticesCount())builder.eraseVertices(0,builder.getVerticesCount());
        builder.appendVerticesInterleaved(state.meshes.interleaved(draw,tangent,extended,!!graph?.colors,secondary));
        if(topology){
            builder.appendIndices(data.indices);
            if(skin){
                builder.setBones(skin.inverse.map((_,i)=>'Joint'+i),skin.inverse.map(matrix));
                item.skinMesh=null;
            }
            if(!builder.isValid())throw Error('Invalid procedural mesh '+mesh.name);
        }
        builder.updateMesh();
        if(topology)item.visual.mesh=builder.getMesh();
        item.palette=skin;
        item.stream=mesh;item.revision=mesh.revision;item.batch=data;item.uv=part.uv;
    }
    function sliceSurface(state,item,slice,uv){
        if(item.slice===slice&&item.uv===uv)return;
        item.slice=slice;item.uv=uv;item.mesh=null;
        const data=state.slices.geometry(slice,uv);
        let b=item.tileBuilder;
        if(!b){
            b=item.tileBuilder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}]);
            b.topology=MeshTopology.Triangles;b.indexType=MeshIndexType.UInt16;
        }
        if(b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
        if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
        if(!data.indices.length){
            // A zero-area sprite has no triangles. Preserve the renderer
            // and its state for a subsequent nonzero size assignment.
            item.visual.mesh=null;return;
        }
        b.appendVerticesInterleaved(data.vertices);b.appendIndices(data.indices);
        if(!b.isValid())throw Error('Invalid nine-slice sprite');
        b.updateMesh();item.visual.mesh=b.getMesh();
    }
    function morphSurface(state,n,item,part){
        const doc=state.doc,def=n.morph?.spriteFrames||doc.meshes[part.mesh]?.morph;
        if(!def)return;
        let m=item.morph;
        if(!m||m.id!==part.mesh||m.def!==def||!sameUV(m.uv,part.uv)){
            const base=vertices(doc,part.mesh,part.uv,false,item.derive,true);
            m=item.morph={builder:null,base,id:part.mesh,uv:part.uv?.slice(),version:0,output:base.vertices.slice(),
                basis:n.morph.spriteFrames&&base.tangent?base.tangent.slice():null,
                def,sets:n.morph.spriteFrames||state.morphs.prepare(def,base.vertices.length/8,s=>Base64.decode(s))};
        }
        if(m.source===n.morph&&m.version===n.morph.version)return;
        m.source=n.morph;
        const data=state.morphs.deform(m.output,m.base.vertices,m.sets,n.morph.weights,
            m.basis?m.base.tangent:null,m.basis);
        if(!m.builder||m.base.skin){
            m.builder=meshBuilder(m.id,m.base,data);
            item.visual.mesh=m.builder.getMesh();
            item.skinMesh=null;
        }else{
            const builder=m.builder;
            builder.eraseVertices(0,builder.getVerticesCount());
            appendGeometry(builder,m.base,data,false);
            builder.updateMesh();
        }
        m.version=n.morph.version;
    }
    function clothSurface(state,n,item,part,index){
        const t=n.cloth.$fabric;
        let current=item.fabric;
        if(!current||current.id!==part.mesh||current.uv!==part.uv||current.derive!==item.derive){
            const builder=geometry(state.doc,part.mesh,part.uv,true,false,item.derive);
            const base=vertices(state.doc,part.mesh,part.uv,false,item.derive,true);
            current=item.fabric={id:part.mesh,uv:part.uv,derive:item.derive,builder,base,version:0};
            item.visual.mesh=builder.getMesh();
        }
        if(current.source===t&&current.part===index&&current.version===t.version)return;
        current.source=t;current.part=index;
        const {base,builder}=current;
        const data=state.fabric.deform(t,index,base.vertices);
        if(base.tangent)base.tangent=polyTangents(data,base.indices);
        builder.eraseVertices(0,builder.getVerticesCount());
        appendGeometry(builder,base,data,false);
        builder.updateMesh();
        current.version=t.version;
    }
    function upload(t,bytes){
        if(!bytes){delete textures[t.id];return}
        const prior=textures[t.id];
        let asset=prior?.procedural&&prior.asset;
        const {width,height}=t.uploadLevels?.[t.$displayMip]||t.levels?.[t.$displayMip]||t;
        if(!asset||asset.getWidth()!==width||asset.getHeight()!==height)
            asset=ProceduralTextureProvider.createWithFormat(width,height,TextureFormat.RGBA8Unorm);
        asset.control.setPixels(0,0,width,height,bytes);
        if(prior?.asset&&prior.asset!==asset)rebind(t.id,asset);
        // Supersede an asynchronous atlas decode. Its callback still owns a
        // warm-up slot but must never overwrite an Apply or Reinitialize.
        const entry=textures[t.id]={asset,procedural:true,waiting:prior?.waiting||new Set()};
        for(const item of entry.waiting)
            assignTexture(item,t.id,asset);
        entry.waiting.clear();
    }
    const reflectionImages=new WeakMap(),coverageImages=new WeakMap();
    function reflectionImage(state,t,coverage=false){
        const {edge,mips,gpu}=state.cubes.layout(t);
        if(gpu)return display?.cube(state,t,edge);
        const cache=coverage?coverageImages:reflectionImages;
        let view=cache.get(t);
        if(!view||view.rev!==t.revision||view.source!==t.uploaded){
            const data=state.cubes.atlas(t,coverage);
            const asset=view?.edge===edge?view.asset:ProceduralTextureProvider.createWithFormat(4*edge,2*edge,TextureFormat.RGBA8Unorm);
            asset.control.setPixels(0,0,4*edge,2*edge,data);
            cache.set(t,view={source:t.uploaded,asset,edge,rev:t.revision,mips});
        }
        return view;
    }
    function releaseCube(t){
        reflectionImages.delete(t);coverageImages.delete(t);
        display?.releaseCube(t);
    }
    function sceneReflection(atlas){
        let view=reflectionImages.get(atlas);
        if(view)return view;
        const {edge,mips,pixels}=atlas;
        const data=decodeBytes(pixels);
        if(!(edge>=1&&edge<=64&&Number.isInteger(edge)&&!(edge&(edge-1)))||
           !Number.isInteger(mips)||mips<1||mips>1+Math.log2(edge)||data.length!==32*edge*edge)
            throw Error('Invalid environment atlas');
        const asset=ProceduralTextureProvider.createWithFormat(4*edge,2*edge,TextureFormat.RGBA8Unorm);
        asset.control.setPixels(0,0,4*edge,2*edge,data);
        reflectionImages.set(atlas,view={asset,edge,mips});
        return view;
    }
    function bindReflections(state,item,pass,n,swap){
        const probes=state.probes;
        let residual=1;
        const cache=item.reflections||(item.reflections=[]);
        const vec=(p,w)=>p?new vec4(p.x,p.y,p.z,w):new vec4(0,0,0,w);
        let usedSky=false;
        for(let i=0;i<2;i++){
            let pick=probes?.binding(n,i);
            const h=pick?.subject.reflection;
            let t=h&&probes.current(h),weight=pick?.weight||0,intensity=h?.intensity??0;
            if(h&&state.doc.forward.fixedExposure)intensity*=Math.pow(2,Math.max(-126,Math.min(126,h.exposureValue??0)));
            let view;
            if(!t&&i===0&&probes?.binding(n,1)){
                // Keep slot one for the second probe.
                weight=0;
            }else if(!t&&!usedSky&&residual>0){
                t=probes?.sky();
                const atlas=state.doc.forward?.reflectionAtlas;
                if(!t&&atlas)view=sceneReflection(atlas);
                if(t||view){
                    pick=null;
                    usedSky=true;
                    weight=residual;
                    intensity=state.harmonics?.setting('get_reflectionIntensity')??state.doc.forward?.sky?.[6]?.[3]??1;
                }
            }
            if(t)view=reflectionImage(state,t);
            if(!view)weight=0;
            residual=Math.max(0,residual-weight);
            const prior=cache[i];
            if(!swap&&prior&&prior.pick===pick&&prior.view===view&&prior.intensity===intensity&&prior.weight===weight)continue;
            cache[i]={pick,view,intensity,weight};
            pass['probeMap'+i]=view?.asset||white;
            pass['probeData'+i]=new vec4(weight,intensity,(view?.gpu?-.5:.5)/(view?.edge||1),(view?.mips||1)-1);
            pass['probeOrigin'+i]=vec(pick?.position,pick?.box?1:0);
            pass['probeMin'+i]=vec(pick?.lo,0);
            pass['probeMax'+i]=vec(pick?.hi,0);
            const sampler=pass.samplers?.['probeMap'+i];
            if(sampler){sampler.wrap=WrapMode.ClampToEdge;sampler.filtering=FilteringMode.Bilinear}
        }
    }
    function releaseTarget(id){
        delete textures[id];display?.release(id);
    }
    function readGameView(width,height){
        const asset=display?.output();
        if(!asset||width*height>4194304||asset.getWidth()!==width||asset.getHeight()!==height)return null;
        const frozen=ProceduralTextureProvider.createFromTexture(asset);
        if(frozen.getWidth()!==width||frozen.getHeight()!==height)return null;
        const rgba=new Uint8Array(width*height*4);
        frozen.control.getPixels(0,0,width,height,rgba);
        return rgba;
    }
    function drawReady(source){
        if(source.gameFrame){
            const asset=display?.output();
            return !!asset&&asset.getWidth()===source.width&&asset.getHeight()===source.height&&
                (!asset.control?.getLoadStatus||asset.control.getLoadStatus()===LoadStatus.Loaded);
        }
        if(!display||source.$dead||!source.created)return true;
        const asset=display.target(world.doc,source.id);
        return !asset?.control?.getLoadStatus||asset.control.getLoadStatus()===LoadStatus.Loaded;
    }
    function readTexture(source){
        const id=source?.id;
        if(!id||source.$dead)return null;
        let asset;
        if(source.target){
            if(!display||!source.created||!world?.doc.textureInfo?.[id]?.target)return null;
            asset=textures[id]?.asset||display.target(world.doc,id);
        }else{
            asset=textures[id]?.asset;
            if(!asset&&!world?.doc.textures?.[world.doc.textureInfo?.[id]?.image||id])return null;
            if(!asset&&!textures[id])decodeAtlas(world.doc,id);
        }
        const {width,height}=world?.targets?.extent(source)||source;
        if(!asset||width*height>1048576)return null;
        if(asset.control?.getLoadStatus&&asset.control.getLoadStatus()!==LoadStatus.Loaded)return null;
        const frozen=ProceduralTextureProvider.createFromTexture(asset);
        if(frozen.getWidth()!==width||frozen.getHeight()!==height)return null;
        const rgba=new Uint8Array(width*height*4);
        frozen.control.getPixels(0,0,width,height,rgba);
        return rgba;
    }
    function assignTexture(item,id,asset){
        if(isNull(item.visual)||isNull(item.mat))return;
        if(item.tex===id)item.mat.mainPass.baseTex=asset;
        if(item.buffer&&item.mask===id)item.mat.mainPass.spriteMask=asset;
        if(item.field===id)item.mat.mainPass.fieldTex=asset;
        if(item.buffer&&item.normalMap===id)item.mat.mainPass.normalTex=asset;
        if(item.detailMaps)for(const key in item.detailMaps)
            if(item.detailMaps[key]===id)item.mat.mainPass[key]=asset;
        if(item.shaderMaps)for(const key in item.shaderMaps)
            if(item.shaderMaps[key]===id)item.mat.mainPass[key]=asset;
    }
    // A sampler can appear in more than one surface, including a sprite
    // normal or an auxiliary shader map. Rebind the live slots only on
    // resource replacement. Never hold a second list of dead renderers.
    function rebind(id,asset){
        for(const key in entries){
            const entry=entries[key];
            if(entry?.visuals)for(const item of entry.visuals)if(item?.mat)assignTexture(item,id,asset);
        }
    }
    function mipChanges(group,only){
        if(!world?.host)return;
        for(const id in textures){
            const view=textures[id];
            if(!view?.asset||view.procedural||view.loading||only&&only.id!==id||
                !(world.doc.textureInfo?.[id]?.mipmapCount>1))continue;
            const t=only||world.visual.texture(id);
            if(!t||t.$dead||group!==undefined&&t.mipmapLimitGroup!==group)continue;
            if((view.mip||0)!==world.host.mipLimit(t))decodeAtlas(world.doc,id,null,view);
        }
    }
    let gammaTable;
    function sampledImage(image,t,mip){
        if(!mip)return image;
        const w=image.getWidth(),h=image.getHeight();
        const width=Math.max(1,Math.min(w,(t.sourceWidth||w)>>mip));
        const height=Math.max(1,Math.min(h,(t.sourceHeight||h)>>mip));
        if(w===width&&h===height)return image;
        if(!w||!h||w*h>4194304)throw Error('Image exceeds the 16 MiB mip conversion limit');
        // Filter the in-budget Lens image on a transition, never on a draw.
        // Authored CPU levels and GPU copies are stored separately. Keep no
        // full-res asset around to restore a more detailed quality setting.
        const source=ProceduralTextureProvider.createFromTexture(image);
        if(source.getWidth()!==w||source.getHeight()!==h)throw Error('Texture extent changed on read');
        const bytes=new Uint8Array(w*h*4);
        source.control.getPixels(0,0,w,h,bytes);
        const gamma=t.sRGB!==false;
        if(gamma&&!gammaTable){
            gammaTable=new Float32Array(256);
            for(let i=0;i<256;i++){
                const v=i/255;
                gammaTable[i]=v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
            }
        }
        const encode=x=>Math.round(gamma?255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055):x);
        let dst=0;
        for(let y=0;y<height;y++){
            const start=Math.floor(y*h/height),end=Math.floor((y+1)*h/height);
            for(let x=0;x<width;x++){
                const left=Math.floor(x*w/width),right=Math.floor((x+1)*w/width);
                let r=0,g=0,b=0,a=0;
                for(let j=start;j<end;j++){
                    for(let i=(j*w+left)*4,n=(j*w+right)*4;i<n;i+=4){
                        if(gamma){r+=gammaTable[bytes[i]];g+=gammaTable[bytes[i+1]];b+=gammaTable[bytes[i+2]]}
                        else{r+=bytes[i];g+=bytes[i+1];b+=bytes[i+2]}
                        a+=bytes[i+3];
                    }
                }
                const count=(right-left)*(end-start);
                bytes[dst++]=encode(r/count);bytes[dst++]=encode(g/count);
                bytes[dst++]=encode(b/count);bytes[dst++]=Math.round(a/count);
            }
        }
        const asset=ProceduralTextureProvider.createWithFormat(width,height,TextureFormat.RGBA8Unorm);
        asset.control.setPixels(0,0,width,height,bytes.subarray(0,dst));
        return asset;
    }
    function decodeAtlas(doc,id,done,prior){
        const pending=textures[id]={waiting:new Set(),loading:true,asset:prior?.asset};
        let completed=false;
        const finish=asset=>{
            if(completed)return;
            completed=true;
            if(disposed||textures[id]!==pending){
                pending.waiting.clear();
                if(done)done();
                return;
            }
            pending.loading=false;
            if(asset&&doc.textureInfo?.[id]?.mipmapCount>1&&world?.host){
                const t=world.visual.texture(id);
                pending.mip=world.host.mipLimit(t);
                try{asset=sampledImage(asset,t,pending.mip)}
                catch(err){log('Cannot resize '+id+' to mip '+pending.mip+': '+err.message);pending.mip=0}
                if(prior){
                    t.revision=(t.revision||0)+1;
                    rebind(id,asset);
                }
            }
            pending.asset=asset||prior?.asset;
            // Check what each material still needs. It may have changed
            // texture or variant while this asset was being decoded.
            if(asset){
                for(const entry of pending.waiting)assignTexture(entry,id,asset);
            }else{
                log('Texture decode failed '+id);
                // Allow a speculative failure to be retried if the effect
                // is actually drawn. Avoid an unbounded retry loop.
                if(done&&!pending.waiting.size)delete textures[id];
            }
            pending.waiting.clear();
            if(done)done();
        };
        try{Base64.decodeTextureAsync(doc.textures[doc.textureInfo?.[id]?.image||id],finish,()=>finish(null))}
        catch(err){finish(null)}
        return pending;
    }
    function openMovie(key,id,bytes,ready,failed){
        let cancelled=false,provider=null;
        const clean=()=>{
            cancelled=true;
            if(tracks[id]?.control===provider)delete tracks[id];
            if(provider)provider.unload();
            provider=null;
        };
        try{
            const data=bytes||Base64.decode(JSON.parse(tracks[key].encoded.getString()).video);
            const resource=DynamicResource.createWithBuffer(data);
            const remote=require('LensStudio:RemoteMediaModule');
            remote.loadResourceAsVideoTexture(resource,asset=>{
                if(cancelled){asset?.control?.unload();return}
                if(!asset?.control)return failed();
                tracks[id]=asset;
                provider=asset.control;
                ready(provider);
            },()=>{if(!cancelled)failed()});
        }catch{failed()}
        return clean;
    }
    function texture(doc,id,item,key='baseTex'){
        const pass=item.pass||(item.pass=item.mat.mainPass);
        world?.ar?.camera?.forget(pass,key);
        pass[key]=white;
        const sprite=key==='baseTex'&&(item.variant==='spriteColor'||item.variant==='graphic');
        if(sprite)pass.texelInfo=new vec4(1,1,1,+!!item.vertexTint);
        if(!id)return;
        if(id.startsWith('movie')){if(tracks[id]?.control)pass[key]=tracks[id];return}
        if(id.startsWith(':camera:')){world?.ar?.camera?.bind(id,pass,key,white);return}
        const dynamic=id.startsWith(':pixels:')||!!world?.pixels?.pool[id],meta=doc.textureInfo?.[id];
        const info=dynamic?world?.pixels?.pool[id]:world?.visual?.texture(id)||meta;
        if(info&&pass.samplers&&pass.samplers[key]){
            const sampler=pass.samplers[key];
            const wrap=q=>q===0?WrapMode.Repeat:q===2?WrapMode.MirroredRepeat:WrapMode.ClampToEdge;
            sampler.wrapU=wrap(info.wrapU??info.wrap);
            sampler.wrapV=wrap(info.wrapV??info.wrap);
            if(sprite&&!info.target){
                // Imported color atlases are encoded by AssetCompiler. Uploads
                // carry the Texture2D's actual format, also after Reinitialize.
                const srgb=!doc.gammaSprites&&(!dynamic||info.sRGB!==false);
                const mode=srgb?(info.filter===0?1:2):0;
                const size=world?.targets?.extent(info)||info;
                pass.texelInfo=new vec4(size.width,size.height,mode,+!!item.vertexTint);
            }
            sampler.filtering=info.filter===0||sprite&&!doc.gammaSprites&&!info.target&&(!dynamic||info.sRGB!==false)?FilteringMode.Nearest:FilteringMode.Bilinear;
        }
        if(display&&info?.target){
            if(!info.$dead)pass[key]=textures[id]?.asset||display.target(doc,id)||white;
            return;
        }
        if(id.startsWith(':rt:'))return;
        const t=textures[id]||(dynamic?(textures[id]={waiting:new Set()}):decodeAtlas(doc,id));
        if(t.asset)pass[key]=t.asset;
        else t.waiting.add(item);
    }
    function illumination(doc,item,buffer,mask,swap,normal){
        if(!buffer){item.buffer=null;return}
        if(swap||item.buffer!==buffer){
            item.buffer=buffer;
            const pass=item.pass||(item.pass=item.mat.mainPass);
            for(const name in buffer.maps)pass[name]=buffer.maps[name];
        }
        if(buffer.normal&&(swap||item.normalMap!==normal||!item.hasNormal)){
            item.normalMap=normal;item.hasNormal=true;
            if(normal)texture(doc,normal,item,'normalTex');
            else item.pass.normalTex=buffer.normal;
        }
        if(buffer.masked&&(swap||item.mask!==mask||!item.hasMask)){
            item.mask=mask;item.hasMask=true;
            texture(doc,mask,item,'spriteMask');
        }
    }
    const digitKeys=['@_ThumbColor','@_FingerColor_1','@_FingerColor_2','@_FingerColor_3','@_FingerColor_4'];
    function highlights(item,part,pass,swap){
        const hand=part.highlight===2;
        const props=part.liveHighlight||part.overrides,base=part.material?.values||part.values;
        const colorKey=hand?'@_EdgeColor':'@_RimColor',powerKey=hand?'@_EdgeHighlightPower':'@_RimPower';
        const power=props?.[powerKey]??base?.[powerKey]??3;
        if(swap||item.power!==power||item.hand!==hand||item.hdr!==part.hdr||item.linear!==part.linear){
            item.power=power;item.hand=hand;item.linear=part.linear;item.hdr=part.hdr;
            pass.edgeOptions=new vec4(power,hand?1:0,part.linear?1:0,part.hdr?1:0);
        }
        if(part.falloff){
            const bound=k=>props?.[k]??base?.[k];
            const center=bound('@_FadeCenter'),size=bound('@_FadeScale');
            const reach=bound('@_FadeStart'),width=bound('@_FadeSize');
            if(swap||item.center!==center||item.reach!==reach){
                item.center=center;item.reach=reach;
                const p=Array.isArray(center)?center:ar(center);
                pass.fadeOrigin=new vec4(p[0],p[1],p[2],reach);
            }
            if(swap||item.axisSize!==size||item.fadeWidth!==width){
                item.axisSize=size;item.fadeWidth=width;
                const p=Array.isArray(size)?size:ar(size);
                pass.fadeAxis=new vec4(p[0],p[1],p[2],width);
            }
            const frequency=bound('@_NoiseScale')??0,grain=bound('@_NoiseStrength')??0;
            if(swap||item.frequency!==frequency||item.grain!==grain){
                item.frequency=frequency;item.grain=grain;
                pass.grain=new vec4(frequency,grain,0,0);
            }
        }
        const cache=item.inks||(item.inks=[]);
        for(let i=0;i<(hand?6:1);i++){
            const prop=i?digitKeys[i-1]:colorKey;
            const ink=props?.[prop]??base?.[prop];
            if(!swap&&cache[i]===ink)continue;
            cache[i]=ink;
            pass[i?'digit'+(i-1):'edgeInk']=!ink?new vec4(0,0,0,0):
                Array.isArray(ink)?new vec4(ink[0],ink[1],ink[2],ink[3]):rgba(ink);
        }
    }
    // Each command slot owns its cloned material. Restore the original
    // pass before reusing a slot, even when the next draw has no overrides.
    function restoreListState(item){
        const prior=item.listBase;
        if(!prior)return;
        const pass=item.pass;
        for(const k in prior)pass[k]=prior[k];
        item.listBase=null;
    }
    // Mesh upload reflects Z and retains triangle indices. Unity front
    // faces consequently face the other way in both material and list draws.
    function lensCull(semantic){return semantic===1?CullMode.Back:CullMode.Front}
    function biasOffset(item,bias){
        const pass=item.pass;
        const base=item.listBase||(item.listBase={});
        if(!('polygonOffset' in base))base.polygonOffset=pass.polygonOffset;
        const offset=pass.polygonOffset;
        pass.polygonOffset=new vec2((offset?.x||0)+bias.slope,(offset?.y||0)+bias.units);
    }
    function applyListState(item,state){
        const pass=item.pass,mask=state.mask,base=item.listBase={};
        const save=key=>{base[key]=pass[key]};
        if(mask&1){
            const blend=state.blendState,b=blend.blendState0,w=b.writeMask;
            save('colorMask');save('blendMode');
            pass.colorMask=new vec4b(!!(w&8),!!(w&4),!!(w&2),!!(w&1));
            if(blend.alphaToMask)pass.blendMode=BlendMode.AlphaToCoverage;
            else if(b.colorBlendOperation===3)pass.blendMode=BlendMode.Min;
            else if(b.colorBlendOperation===4)pass.blendMode=BlendMode.Max;
            else if(!b.colorBlendOperation){
                const a=b.sourceColorBlendMode,d=b.destinationColorBlendMode;
                if(a===1&&d===0)pass.blendMode=BlendMode.Disabled;
                else if(a===5&&d===10)pass.blendMode=BlendMode.Normal;
                else if(a===1&&d===10)pass.blendMode=BlendMode.PremultipliedAlphaHardware;
                else if(a===1&&d===1)pass.blendMode=BlendMode.Add;
                else if(a===2&&d===0||a===0&&d===3)pass.blendMode=BlendMode.Multiply;
                else throw Error('PS449 Unsupported renderer-list blend factors');
            }else throw Error('PS449 Unsupported renderer-list blend equation');
        }
        if(mask&2){
            const r=state.rasterState;
            save('twoSided');save('cullMode');save('polygonOffset');
            pass.twoSided=r.cullingMode===0;
            if(r.cullingMode)pass.cullMode=lensCull(r.cullingMode);
            pass.polygonOffset=new vec2(r.offsetFactor,r.offsetUnits);
        }
        if(mask&4){
            const depth=state.depthState,fn=depth.compareFunction;
            save('depthTest');save('depthWrite');
            pass.depthWrite=!!depth.writeEnabled;
            pass.depthTest=fn!==0&&fn!==8;
            if(fn===1)item.visual.enabled=false;
            else if(!Number.isInteger(fn)||fn<0||fn>8)throw Error('PS449 Invalid renderer-list depth function');
        }
        if(mask&8){
            const s=state.stencilState,settings=pass.stencilState;
            if(s.enabled&&!Camera.depthStencilRenderTargetSupported())throw Error('PS449 Stencil attachment unavailable');
            // Only transient renderer-list commands own this stencil state.
            settings.enabled=!!s.enabled;
            if(s.enabled){
                const fn=StencilFunction,op=StencilOperation;
                const compares=[fn.Always,fn.Never,fn.Less,fn.Equal,fn.LessEqual,fn.Greater,fn.NotEqual,fn.GreaterEqual,fn.Always];
                const ops=[op.Keep,op.Zero,op.Replace,op.IncrementClamp,op.DecrementClamp,op.Invert,op.IncrementWrap,op.DecrementWrap];
                const cull=mask&2?state.rasterState.cullingMode:pass.twoSided?0:pass.cullMode===CullMode.Back?1:2;
                if(!cull&&['compareFunction','passOperation','failOperation','zFailOperation'].some(k=>s[k+'Front']!==s[k+'Back']))
                    throw Error('PS449 Use one stencil rule for both faces or enable face culling');
                const side=cull===1?'Back':'Front';
                settings.face=StencilFace.FrontAndBack;
                settings.referenceValue=state.stencilReference&255;
                settings.readMask=s.readMask;settings.writeMask=s.writeMask;
                settings.stencilCompareFunction=compares[s['compareFunction'+side]];
                settings.stencilFailureOperation=ops[s['failOperation'+side]];
                settings.depthFailureOperation=ops[s['zFailOperation'+side]];
                settings.depthStencilPassOperation=ops[s['passOperation'+side]];
            }
            pass.stencilState=settings;
            item.listStencil=true;
        }
    }
    function reverseFaces(item){
        const pass=item.pass;
        if(pass.twoSided)return;
        const base=item.listBase||(item.listBase={});
        if(!('cullMode' in base))base.cullMode=pass.cullMode;
        pass.cullMode=pass.cullMode===CullMode.Front?CullMode.Back:CullMode.Front;
    }
    function stencil(item,n){
        const mode=n.stencil?3:n.maskInteraction||0;
        const bits=n.stencilWrite||n.stencilRead||0;
        if(!mode&&!item.tested)return;
        if(item.tested===item.pass&&mode===item.mode&&bits===item.bits)return;
        const pass=item.pass,writes=mode===3,settings=pass.stencilState;
        settings.enabled=!!mode;
        settings.readMask=bits;
        settings.writeMask=writes?bits:0;
        settings.referenceValue=writes?bits:0;
        settings.stencilCompareFunction=writes?StencilFunction.Always:mode===1?StencilFunction.NotEqual:StencilFunction.Equal;
        settings.depthStencilPassOperation=writes?StencilOperation.Replace:StencilOperation.Keep;
        pass.stencilState=settings;
        if(writes){
            pass.colorMask=new vec4b(false,false,false,false);
            pass.depthWrite=false;pass.depthTest=false;
        }
        item.tested=pass;item.mode=mode;item.bits=bits;
    }
    let normalDefault;
    function maps(doc,item,part,pass,swap,spatial=false,video=null,node=null){
        if(spatial){
            pass.glow=new vec4(0,0,0,+doc.forward.linear);
            pass.response=new vec4(1,-1,+!part.noHighlights,+!part.noEnvironment);
            pass.blendInfo=new vec4(+!!part.transparent,+(part.blend===1||!!part.preserve),+(part.blend===2),+(part.blend===3));
            return;
        }
        const base=part.material?.values||part.values,props=part.overrides;
        const value=key=>part.liveValues?.[key]??(props&&props[key]!==undefined?props[key]:base?.[key]);
        const map=key=>video?video.resolve(node,value(key),key.slice(1)):value(key);
        const normal=item.variant==='mappedNormal';
        const mask=part.channels;
        const id=mask===undefined||mask&4?map('@_MetallicGlossMap'):null;
        const strength=normal?value('@_BumpScale')??1:0;
        const emission=mask===undefined||mask&2?value('@_EmissionColor'):null;
        const opacity=(mask===undefined?value('@_AlphaClip'):mask&16)?(value('@_Cutoff')??.5):-1;
        const fromBase=(mask===undefined?value('@_SmoothnessTextureChannel'):mask&32)?1:0;
        const bindings=item.detailMaps||(item.detailMaps=Object.create(null));
        function bind(name,source){
            if(!swap&&bindings[name]===source)return;
            bindings[name]=source;
            texture(doc,source,item,name);
            // A white placeholder is appropriate for base, gloss and AO,
            // but on a normal map it would tilt the surface while decoding.
            if(name==='normalTex'&&(!source||!(textures[source]?.asset||tracks[source]?.control))){
                if(!normalDefault){
                    normalDefault=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
                    normalDefault.control.setPixels(0,0,1,1,new Uint8Array([128,128,255,255]));
                }
                pass.normalTex=normalDefault;
            }
        }
        if(normal)bind('normalTex',map('@_BumpMap'));
        if(item.variant!=='painted'){
            bind('materialParamsTex',id);
            bind('occlusionTex',mask===undefined||mask&8?map('@_OcclusionMap'):null);
            bind('emissiveTex',emission?map('@_EmissionMap'):null);
        }
        const e=emission?(Array.isArray(emission)?emission:ar(emission)):[0,0,0];
        // MaterialPropertyBlock.SetColor supplies gamma-space color,
        // while the HDR emission uniform on a Lit material is already linear.
        const gamma=doc.forward.linear&&!part.liveValues&&props?.['@_EmissionColor']?.r!==undefined;
        const component=x=>gamma?(x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)):x;
        pass.glow=new vec4(component(e[0]),component(e[1]),component(e[2]),+doc.forward.linear);
        pass.finish=new vec4(id?1:(part.metallic??0),part.roughness??.7,value('@_OcclusionStrength')??1,fromBase);
        pass.response=new vec4(strength,opacity,value('@_SpecularHighlights')??(part.noHighlights?0:1),
            value('@_EnvironmentReflections')??(part.noEnvironment?0:1));
        pass.blendInfo=new vec4(+(!!part.transparent),+(part.blend===1),+(part.blend===2),+(part.blend===3));
        item.cutout=opacity>=0;
    }
    function fieldUniforms(state,item,part,pass,swap){
        const m=part.material,values=m?.values||part.values||{};
        const read=(key,d=0)=>part.overrides?.['@'+key]??values['@'+key]??d;
        const texture=state.visual.texture(part.texture);
        const w=read('_TextureWidth')||texture?.sourceWidth||texture?.width||1;
        const h=read('_TextureHeight')||texture?.sourceHeight||texture?.height||1;
        const gradient=read('_GradientScale',1),ratio=read('_ScaleRatioA',1),shade=read('_ScaleRatioC',1);
        const bias=read('_FaceDilate')*.5*ratio;
        const cache=item.fieldValues||(item.fieldValues=Object.create(null));
        function uniform(name,x,y,z,w){
            const old=cache[name];
            if(!swap&&old&&old[0]===x&&old[1]===y&&old[2]===z&&old[3]===w)return;
            cache[name]=[x,y,z,w];pass[name]=new vec4(x,y,z,w);
        }
        function color(name,key,show=true){
            const a=read(key);
            if(!show||!a)uniform(name,1,1,1,show?1:0);
            else if(Array.isArray(a))uniform(name,a[0],a[1],a[2],a[3]);
            else uniform(name,a.r??a.x,a.g??a.y,a.b??a.z,a.a??a.w);
        }
        uniform('fieldInfo',w,h,gradient,read('_Sharpness'));
        uniform('fieldStyle',bias+read('_WeightNormal')*.125*ratio,bias+read('_WeightBold')*.125*ratio,
            read('_OutlineWidth')*.5*ratio,read('_OutlineSoftness')*.5*ratio);
        color('fieldFace','_FaceColor');
        color('fieldOutline','_OutlineColor');
        color('fieldShade','_UnderlayColor',!!m?.keywords?.has('UNDERLAY_ON'));
        uniform('fieldOffset',-read('_UnderlayOffsetX')*gradient*shade/w,-read('_UnderlayOffsetY')*gradient*shade/h,
            read('_UnderlayDilate')*.5*shade,read('_UnderlaySoftness')*.5*shade);
    }
    function applySurface(state,item,part,line=false,plain=false,buffer=null,mask=null,writer=false,n=null){
        const doc=state.doc;
        const tex=state.video?state.video.resolve(n,part.texture):part.texture;
        const movie=tex!==part.texture;
        const spatial=!writer&&!line&&!buffer&&part.meshShader&&doc.panelShaders?.[part.meshShader];
        const ribbonPaint=n?.line&&part.view?.shader?part:null;
        const custom=spatial?part.meshShader:(ribbonPaint?.view||n?.paint?.view||n?.raw)?.shader;
        const litRibbon=!!(n?.line?.lighting&&part.lit&&!custom&&!buffer);
        const detailed=forward&&part.lit&&!part.highlight&&(!line||litRibbon)&&!buffer&&(!custom||spatial?.forward)&&!writer;
        const mapped=detailed&&part.pbr;
        const normal=mapped&&(part.channels===undefined||part.channels&1)&&(part.overrides?.['@_BumpMap']!==undefined?part.overrides['@_BumpMap']:
            (part.material?.values||part.values)?.['@_BumpMap']);
        const pbr=detailed?(mapped?(normal&&script.mappedNormal?'mappedNormal':'mapped'):'painted'):'surface';
        const ribbon=line&&part.legacyLine&&script.ribbon?'ribbon':'vertex';
        const ink=!custom&&!buffer&&n?.ui?.toolkit&&script.toolkitInk;
        const glyph=ink&&part.picture?.glyphField&&script.toolkitGlyph;
        const graphic=!line&&!custom&&script.graphicLayer&&(n?.kind==='UI.Image'||n?.kind==='UI.RawImage');
        const distance=part.distanceField&&script.distanceField;
        const sprite=n?.kind==='SpriteRenderer'&&(script.spriteColor||script.graphicLayer)&&part.texture&&!movie;
        const variant=writer?'stencil':distance?'distanceField':glyph?'toolkitGlyph':graphic?'graphic':ink?'toolkitInk':custom||(buffer?'litSprite':line&&!litRibbon?ribbon:part.falloff?'fingers':part.highlight?'highlight':part.lit?pbr:sprite?(script.graphicLayer?'graphic':'spriteColor'):tex||part.transparent?'decal':'flat');
        let layer=!!(script.sceneColor&&(variant==='graphic'||variant==='fingers'||detailed&&!spatial&&part.transparent&&script.paintedLayer));
        if(variant==='ribbon'&&script.ribbonLayer){
            // The standard XR Hands scene repeatedly draws fifty opaque
            // bone links. Those need no previous-layer dependency.
            const l=n.line;
            layer=!!(part.texture||l&&(l.ramp?l.ramp.alphaKeys.some(key=>key.alpha<1):l.colors.some(c=>c.a<1)));
        }
        // A command slot may change depth comparison without changing
        // materials. Keep its original shader name for property binding.
        const compare=n?.stateBlock?.mask&4?n.stateBlock.depthState.compareFunction:4;
        const depth=compare===2||compare===3||compare>=5&&compare<8?compare:0;
        const swap=variant!==item.variant||layer!==item.layer||depth!==(item.depthVariant||0);
        if(swap){
            item.variant=variant;item.layer=layer;
            item.detailMaps=null;item.shaderMaps=null;item.cutout=false;
            item.depthVariant=depth;
            const base=layer&&variant!=='fingers'?variant+'Layer':variant;
            const key=depth?base+'Depth'+depth:base;
            if(!item.materials[key]){
                if(!script[key])throw Error('Missing Lens material '+key+' on '+(n?.name||'renderer'));
                item.materials[key]=script[key].clone();
            }
            item.mat=item.materials[key];item.pass=null;
            item.visual.mainMaterial=item.mat;
            item.last[0]=undefined;
        }
        const pass=item.pass||(item.pass=item.mat.mainPass);
        if(custom&&!writer)panelShader(state,item,n,n?.sprite,buffer?.maps,display?.backdrop(),swap,spatial?part:null,display?.opaque?.(n),ribbonPaint);
        else illumination(doc,item,buffer,mask,swap,n?.sprite?.normal);
        const revision=part.texture?(state.pixels?.pool[part.texture]?.revision||
            (doc.textureInfo?.[part.texture]?state.visual.texture(part.texture)?.revision||0:0)):0;
        if(variant==='toolkitInk'&&(swap||item.inkVertex!==line)){
            item.inkVertex=line;
            pass.useVertex=new vec4(+line,0,0,0);
        }
        const source=doc.spriteColors&&n?.sprite&&!part.slice&&doc.meshes[part.mesh];
        const vertexTint=!!(source&&(source.color32||source.runtime?.color32));
        const tintChanged=!!item.vertexTint!==vertexTint;
        item.vertexTint=vertexTint;
        if(variant==='litSprite'&&doc.spriteColors&&(tintChanged||swap))
            pass.spriteVertex=new vec4(+vertexTint,0,0,0);
        if(swap||tintChanged||item.tex!==tex||revision!==(item.textureRevision||0)){
            item.tex=tex;item.textureRevision=revision;
            if(variant!=='flat'&&!spatial)texture(doc,tex,item);
        }
        if(variant==='distanceField')fieldUniforms(state,item,part,pass,swap);
        if(variant==='highlight'||variant==='fingers')highlights(item,part,pass,swap);
        if(detailed&&(swap||item.detailPart!==part||item.detailVersion!==part.mapVersion||
            state.video&&item.movieMaps!==state.video.revision)){
            maps(doc,item,part,pass,swap,!!spatial,state.video,n);
            if(state.video)item.movieMaps=state.video.revision;
            item.detailPart=part;item.detailVersion=part.mapVersion;
        }
        if(forward&&(spatial?.indirect||detailed&&doc.forward.baked))
            forward.baked(state,item,pass,n,swap,texture,part);
        if(detailed){
            forward.apply(state,item,pass,n,swap,texture,reflectionImage,part);
            if(state.probes||doc.forward.reflectionAtlas)bindReflections(state,item,pass,n,swap);
        }
        const depthChange=item.depthOnly!==!!part.depthOnly;
        if(swap||depthChange||item.alpha!==!!part.transparent||item.overlay!==!!part.overlay||item.blend!==part.blend||spatial&&item.raster!==part.material){
            item.blend=part.blend;
            item.last[0]=undefined;
            // Every variant owns its own cached pass. Reset the mask when
            // returning to a material that previously drew depth only.
            if(part.depthOnly||item.masked){
                const draw=!part.depthOnly;
                pass.colorMask=new vec4b(draw,draw,draw,draw);
                item.masked=true;
            }
            item.depthOnly=!!part.depthOnly;
            item.alpha=!!part.transparent;item.overlay=!!part.overlay;
            // Opaque URP materials can store zero alpha. The decal shader
            // also serves textured opaque draws. Blending those at alpha
            // zero writes invisible depth and cuts holes in later skins.
            if(variant==='ribbon')pass.baseColor=new vec4(+!!doc.linearLines,0,0,1);
            if(layer){
                pass.blendMode=BlendMode.Disabled;
                pass.layerTex=script.sceneColor;
            }
            else if(variant==='fingers'||variant==='ribbon'||variant==='toolkitInk'||variant==='toolkitGlyph')pass.blendMode=BlendMode.PremultipliedAlphaHardware;
            else if(detailed&&item.alpha)pass.blendMode=part.blend===3?BlendMode.Multiply:BlendMode.PremultipliedAlphaHardware;
            else if(spatial)pass.blendMode=!item.alpha?BlendMode.Disabled:part.blend===2?BlendMode.Add:part.blend===3?BlendMode.Multiply:part.blend===1?BlendMode.PremultipliedAlphaHardware:BlendMode.Normal;
            else if(custom&&doc.panelShaders?.[custom]?.toolkit)pass.blendMode=BlendMode.PremultipliedAlphaHardware;
            else if(custom||line&&!litRibbon)pass.blendMode=BlendMode.Normal;
            else if((variant==='decal'||variant==='spriteColor'||variant==='highlight'||part.lit)&&(!line||litRibbon))pass.blendMode=item.alpha||item.overlay?BlendMode.Normal:BlendMode.Disabled;
            pass.depthWrite=!!part.depthOnly||(!item.alpha&&!item.overlay);
            pass.depthTest=!item.overlay;
            if(spatial){
                const raster=item.raster=part.material||part;
                pass.twoSided=raster.cull===0;
                if(!pass.twoSided)pass.cullMode=lensCull(raster.cull);
                if(raster.zwrite)pass.depthWrite=raster.zwrite===1;
                if(raster.ztest===8)pass.depthTest=false;
            }
        }
        if(variant==='surface'){
            if(swap||item.metallic!==part.metallic)pass.metallic=item.metallic=part.metallic;
            if(swap||item.roughness!==part.roughness)pass.roughness=item.roughness=part.roughness;
        }
        if(line||n?.drawMesh||part.picture)return;
        const uv=part.uv;
        if(part.slice)return sliceSurface(state,item,part.slice,uv);
        item.slice=null;
        const derive=(variant==='mappedNormal'||!!doc.panelShaders?.[variant]?.tangent)&&!doc.meshes[part.mesh]?.tangent;
        const morph=n?.morph&&state.morphs&&(n.morph.spriteFrames||doc.meshes[part.mesh]?.morph);
        if(item.mesh!==part.mesh||item.plain!==plain||item.derive!==derive||(item.morph&&!morph)){
            item.mesh=part.mesh;item.uv=uv?.slice();item.dynamic=null;item.plain=plain;
            item.derive=derive;item.morph=null;item.fabric=null;item.skinMesh=null;
            item.visual.mesh=geometry(doc,part.mesh,uv,false,plain,derive).getMesh();
        }else if(!morph&&!sameUV(item.uv,uv)){
            // Draw lists can provide fresh arrays with identical values.
            // Keep a single uncached dynamic builder for actual UV changes.
            item.uv=uv?.slice();
            const unpacked=vertices(doc,part.mesh,uv,plain,derive,true);
            if(!item.dynamic||unpacked.skin){
                item.dynamic=meshBuilder(part.mesh,unpacked);
                item.visual.mesh=item.dynamic.getMesh();
                item.skinMesh=null;
            }else{
                const builder=item.dynamic;
                builder.eraseVertices(0,builder.getVerticesCount());
                appendGeometry(builder,unpacked,unpacked.vertices,false);
                builder.updateMesh();
            }
        }
    }
    // Strip indices can change on a turn even when their count is
    // unchanged. Upload only when the triangle order actually changed.
    function lineSurface(state,item,n,part,back){
        const l=n.line,pose=state.world(n);
        const fixed=l.localZ,view=item.ribbonView;
        if((part.view||n.paint?.view||n.raw).shader)item.pass.baseColor=new vec4(1,1,1,1);
        else if(item.variant!=='ribbon'&&colorChanged(item.last,part.color)){
            const c=part.color;
            item.pass.baseColor=l.lighting&&part.lit&&!item.alpha&&!item.overlay&&!item.cutout?new vec4(c.r,c.g,c.b,1):rgba(c);
        }
        const tangent=item.variant==='mappedNormal';
        if(item.line===l&&item.lineRevision===l.revision&&item.lineUV===part.uv&&item.lineTangent===tangent&&
            (fixed&&!l.world||pose===item.linePose)&&
            (fixed||view&&view.x===back.x&&view.y===back.y&&view.z===back.z))return item.lineDraws;
        item.line=l;item.lineRevision=l.revision;item.linePose=pose;
        item.lineUV=part.uv;item.ribbonView=back;item.lineTangent=tangent;
        const data=state.lines.geometry(n,back,part.uv,pose);
        item.lineDraws=!!data;
        if(!data)return false;
        if(!item.ribbon||item.ribbonTangent!==tangent){
            const layout=[{name:'position',components:3},{name:'normal',components:3},
                {name:'texture0',components:2},{name:'color',components:4}];
            if(tangent)layout.push({name:'tangent',components:4});
            item.ribbon=new MeshBuilder(layout);
            item.ribbon.topology=MeshTopology.Triangles;item.ribbon.indexType=MeshIndexType.UInt16;
            item.ribbonIndices=null;item.ribbonTangent=tangent;
        }
        const b=item.ribbon,ix=item.ribbonIndices;
        const topology=!ix||ix.length!==data.indices.length||ix.some((k,i)=>k!==data.indices[i]);
        if(topology&&b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
        if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
        // Derive the frame from the actual strip, including cap, join and
        // mirrored UV vertices. The common unlit ray keeps its compact stride.
        let output=data.vertices;
        if(tangent){
            const axes=polyTangents(output,data.indices,12),rows=[];
            for(let i=0,j=0;i<output.length;i+=12,j+=4){
                for(let k=i;k<i+12;k++)rows.push(output[k]);
                rows.push(axes[j],axes[j+1],axes[j+2],axes[j+3]);
            }
            output=rows;
        }
        b.appendVerticesInterleaved(output);
        if(topology){
            b.appendIndices(data.indices);item.ribbonIndices=data.indices;
            if(!b.isValid())throw Error('Invalid line geometry');
        }
        b.updateMesh();
        if(topology)item.visual.mesh=b.getMesh();
        return true;
    }
    const noPlanes=[];
    function clipGraphic(doc,item,part,planes,volume=false){
        if(!planes&&!part.picture){
            if(item.clip){
                item.visual.mesh=(item.dynamic||geometry(doc,part.mesh,part.uv)).getMesh();
                item.clip=null;
            }
            return true;
        }
        planes=planes||noPlanes;
        const old=item.clip;
        const mask=!volume&&part.picture?doc.panelShaders?.[item.variant]?.panelUV||0:0;
        const changed=!old||old.mask!==mask||old.mesh!==part.mesh||old.uv!==part.uv||old.picture!==part.picture;
        if(!changed&&old.planes.length===planes.length&&old.planes.every((x,i)=>Math.abs(x-planes[i])<1e-6&&
            old.planes.feather?.[i]===planes.feather?.[i]))
            return old.visible;
        let source=changed?part.picture||vertices(doc,part.mesh,part.uv):old.source;
        if(changed&&mask)source=polyPanelStream(source,mask);
        if(volume&&changed&&(source.tangent||source.color32||source.uv1)){
            source.vertices=skinVertices(source);
            source.stride=8+(source.uv1?2:0)+(source.tangent?4:0)+(source.color32?4:0);
        }
        const clipped=planes.length?polyClipMesh(source,planes,volume):source;
        const stride=clipped?.stride||8;
        const info=item.clip={source,stride,mask,planes,picture:part.picture,mesh:part.mesh,uv:part.uv,
            builder:old&&old.mask===mask&&old.stride===stride&&!!old.source.tangent===!!source.tangent&&!!old.source.uv1===!!source.uv1?old.builder:null,visible:!!clipped?.indices.length};
        if(!info.visible)return false;
        if(!info.builder){
            const layout=[{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}];
            if(volume&&source.uv1)layout.push({name:'texture1',components:2});
            if(volume&&source.tangent)layout.push({name:'tangent',components:4});
            const base=mask?source.base:stride;
            if(volume?source.color32:base>=12)layout.push({name:'color',components:4});
            if(!volume&&base===14)layout.push({name:'texture1',components:2});
            if(mask)for(let i=1;i<=3;i++)if(mask&(1<<(i-1)))layout.push({name:'psChannel'+i,components:4});
            info.builder=new MeshBuilder(layout);
        }
        const b=info.builder;
        b.topology=MeshTopology.Triangles;b.indexType=MeshIndexType.UInt16;
        if(b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
        if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
        b.appendVerticesInterleaved(clipped.vertices);b.appendIndices(clipped.indices);
        if(!b.isValid()){info.visible=false;return false}
        b.updateMesh();item.visual.mesh=b.getMesh();
        return true;
    }
    function cameraSlices(doc,n,e){
        const pool=e.slices||(e.slices=[]);
        let index=0;
        for(const section of e.cuts||[]){
            for(let j=0;j<n.parts.length;j++){
                const item=e.visuals[j],part=n.parts[j];
                if(!item?.visual.enabled||!part.mesh)continue;
                let patch=pool[index++];
                if(!patch){
                    const obj=child(e.obj,'Camera slice');
                    patch={obj,visual:obj.createComponent('Component.RenderMeshVisual')};
                    pool.push(patch);
                }
                patch.obj.layer=section.layer;
                patch.visual.mainMaterial=item.mat;
                patch.visual.setRenderOrder(item.visual.getRenderOrder());
                patch.obj.enabled=clipGraphic(doc,patch,part,section.planes,true);
            }
        }
        for(;index<pool.length;index++)pool[index].obj.enabled=false;
    }
    function drawOrder(n){return n.drawOrder??(n.order+(n.ui?1000000:n.sortLayer*65536))}
    function surfaceOrder(item,n,part,changed,pass){
        // A shader doing its own linear composition has hardware blending
        // disabled. Lens otherwise classifies it with the opaque objects,
        // which can submit a farther background after the blended layer.
        const queue=part.customQueue??(item.layer&&!n.ui&&n.drawOrder===undefined?1000:0);
        let slot=part.pass||0;
        // A ribbon repeats one strip per material. Opaque submissions
        // group by material within a queue, whereas transparent draws
        // retain slot order. Keep the public sharedMaterials array intact.
        if(n.line&&n.parts.length>1&&queue<=500&&!part.transparent){
            const key=part.material?.id??part.materialId;
            if(key!==undefined){
                slot=0;
                for(let i=0;i<n.parts.length;i++){
                    const p=n.parts[i];
                    if(p===part||p.materialMissing||p.transparent||(p.customQueue??0)!==queue)continue;
                    const id=p.material?.id??p.materialId;
                    if(id>key||id===key&&i<pass)slot++;
                }
            }
        }
        if(changed||item.queue!==queue||item.drawPass!==slot){
            item.visual.setRenderOrder(drawOrder(n)+slot+queue);
            item.queue=queue;item.drawPass=slot;
        }
    }
    function batches(e,doc,n,parts,culling){
        // Count submitted trails and other particle triangles separately. A missed
        // upload is visible without rebuilding a second copy of each mesh.
        const submitted=doc.host?.intervals&&n.fx?(n.fx.submitted||={triangles:0}):null;
        if(submitted)submitted.surfaces=submitted.source=submitted.triangles=0;
        const field=n.fx?.clip?.flow;
        const back=field&&display?.backdrop();
        const buffer=back?null:lightPass?.buffer(n);
        const batchVariant=(n.paint?.view||n.raw).shader||(back?'refraction':buffer?'litBatch':'vertex');
        e.buffer=buffer;
        if(!e.batches)e.batches=new Map();
        for(const [id,item] of e.batches)if(!parts||!parts.has(id)){
            if(n.tilemap){
                item.visual.getSceneObject().destroy();e.batches.delete(id);
            }else{item.visual.enabled=false;item.visible=false}
        }
        if(!parts)return;
        for(const [id,data] of parts){
            const variant=data.trail?'vertex':batchVariant;
            let item=e.batches.get(id);
            if(culling&&!culling.inside(n,data.bounds)){
                if(item&&!item.culled){item.visual.enabled=false;item.culled=true}
                continue;
            }
            if(!item){
                const visual=child(e.obj,'Batch').createComponent('Component.RenderMeshVisual');
                const builder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},
                    {name:'texture0',components:2},{name:'color',components:4}]);
                builder.topology=MeshTopology.Triangles;
                builder.indexType=MeshIndexType.UInt16;
                const tex=data.trail||n.tilemap||n.fx?.cfg?.mode==='Mesh'&&n.fx.cfg.models?data.texture:id;
                item={visual,builder,tex};e.batches.set(id,item);
            }
            const swap=item.variant!==variant||data.trail&&item.tex!==data.texture;
            if(data.trail)item.tex=data.texture;
            if(swap){
                if(!script[variant])throw Error('Missing Lens batch material '+variant+' on '+n.name);
                item.mat=script[variant].clone();
                item.visual.mainMaterial=item.mat;item.variant=variant;item.pass=null;
                item.field=back&&!data.trail?field:null;item.back=null;
                item.mat.mainPass.depthWrite=false;
                item.mat.mainPass.baseColor=new vec4(1,1,1,1);
                item.mat.mainPass.blendMode=doc.panelShaders?.[variant]?.toolkit?
                    BlendMode.PremultipliedAlphaHardware:BlendMode.Normal;
                texture(doc,item.tex,item);
                if(item.field)texture(doc,item.field,item,'fieldTex');
            }
            if(!data.trail){
                if(back&&item.back!==back){item.mat.mainPass.backTex=back;item.back=back}
                if((n.paint?.view||n.raw).shader)panelShader(world,item,n,data,buffer?.maps,display?.backdrop(),swap,null,display?.opaque?.(n));
                else illumination(doc,item,buffer,data.mask,swap,data.normal);
            }
            if(n.fx?.graph&&(!textures[item.tex]?.asset||item.field&&!textures[item.field]?.asset)){
                // Never flash the white placeholder while an atlas decodes.
                item.visual.enabled=false;item.visible=false;
                continue;
            }
            const order=data.order??drawOrder(n);
            if(item.order!==order){item.order=order;item.visual.setRenderOrder(order)}
            if((n.tilemap||n.fx)&&(n.maskInteraction||item.tested)){
                item.pass||=item.mat.mainPass;
                stencil(item,n);
            }
            if(!n.tilemap||item.culled||item.visible!==true){
                item.visual.enabled=true;item.visible=true;item.culled=false;
            }
            if(n.tilemap&&item.data===data)continue;
            if(n.tilemap)item.data=data;
            const b=item.builder;
            // A trail can split while keeping the same triangle count.
            const topology=!!n.tilemap||!!data.trail||n.fx?.cfg?.mode==='Mesh'||b.getIndicesCount()!==data.indices.length;
            if(topology&&b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
            if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
            b.appendVerticesInterleaved(data.vertices);
            if(topology)b.appendIndices(data.indices);
            if(topology&&!b.isValid())throw Error('Invalid batch geometry on '+n.name);
            b.updateMesh();
            if(topology)item.visual.mesh=b.getMesh();
            if(submitted&&!data.trail)submitted.surfaces+=b.getIndicesCount()/3;
            if(submitted&&data.trail){
                submitted.triangles+=b.getIndicesCount()/3;
                submitted.source+=data.sourceTriangles??data.indices.length/3;
            }
        }
    }
    function createLabel(n,e){
        const label=child(e.obj,'Label');
        e.text=label.createComponent('Component.Text');
        const alignment=n.raw.ui&&n.raw.ui.alignment!==undefined?n.raw.ui.alignment:4;
        const col=alignment%3,row=Math.floor(alignment/3);
        e.text.horizontalAlignment=[HorizontalAlignment.Left,HorizontalAlignment.Center,HorizontalAlignment.Right][col];
        e.text.verticalAlignment=[VerticalAlignment.Top,VerticalAlignment.Center,VerticalAlignment.Bottom][row];
        if(drawOrder(n))e.text.setRenderOrder(drawOrder(n)+1);
        e.text.size=32;
        e.text.twoSided=true;
        e.text.depthTest=!n.ui?.toolkit;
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
        e.labelTransform=label.getTransform();
    }
    function create(n,doc){
        const obj=child(root,n.name),e={obj,t:obj.getTransform(),visuals:[],parent:null,last:[]};
        entries[n.id]=e;
        if(display)display.assign(n,e);
        if(n.parts&&!n.fx)for(let i=0;i<n.parts.length;i++){
            const part=n.parts[i],surface=n.raw.ui?child(obj,'Graphic'):n.kind==='SpriteRenderer'?child(obj,'Sprite'):i?child(obj,'Submesh '+i):obj;
            if(n.kind==='SpriteRenderer')e.sprite=surface;
            const visual=surface.createComponent('Component.RenderMeshVisual');
            e.visuals.push({materials:Object.create(null),visual,last:[],t:n.raw.ui?surface.getTransform():null});
        }
        if(n.label&&(!n.worldText||n.worldText.fallback))createLabel(n,e);
        if(n.light){
            e.light=obj.createComponent('Component.LightSource');
            e.light.lightType=LightType[n.light.type]===undefined?LightType.Point:LightType[n.light.type];
            e.light.falloffRange=n.light.range*doc.scale;
        }
        if(n.sound&&!n.speakers){
            e.audio=obj.createComponent('Component.AudioComponent');
            if(n.sound.auto&&n.sound.clip)audio(n,n.sound.clip,true,1);
        }
        return e;
    }
    function mix(n,e){
        const sound=n.sound;
        let gain=sound.mute?0:sound.volume*(e.gain??1);
        if(sound.mixer&&sound.route)for(const key of sound.route)gain*=Math.pow(10,sound.mixer.values[key]*.05);
        gain=Math.max(0,Math.min(1,gain));
        if(gain!==e.volume){e.volume=gain;e.audio.volume=gain}
        const spatial=sound.spatialBlend>=.5;
        if(spatial!==e.spatial){
            const sa=e.audio.spatialAudio;
            sa.enabled=e.spatial=spatial;
            if(spatial){
                sa.positionEffect.enabled=true;
                sa.distanceEffect.enabled=true;
                sa.distanceEffect.minDistance=Math.max(.01,sound.minDistance||1)*world.doc.scale;
                sa.distanceEffect.maxDistance=Math.max(sound.minDistance||1,sound.maxDistance||500)*world.doc.scale;
            }
        }
    }
    function audio(n,id,playing,gain){
        const e=entries[n.id];
        if(!e||!e.audio)return;
        if(!playing){e.audio.stop(false);return}
        if(!tracks[id])return;
        e.audio.audioTrack=tracks[id];e.gain=gain;mix(n,e);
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
    function update(e,n,enabled,doc,state,back){
        if(e.parent!==n.parent){
            e.obj.setParent(entries[n.parent]?entries[n.parent].obj:root);
            e.parent=n.parent;e.last=[];
        }
        const l=e.last,t=e.t,p=n.p,r=n.q,s=n.s;
        if(e.light&&!n.light){
            if(!isNull(e.light))e.light.destroy();
            e.light=e.lightKind=e.boundLayers=e.shadow=e.lampColor=null;
            l[13]=l[14]=undefined;
        }
        if(changed(l,0,enabled))e.obj.enabled=enabled;
        if(n.speakers||n.movieVoices)polyLensSounds(e,n,state,tracks,enabled);
        if(!enabled)return;
        if(l[1]!==p.x||l[2]!==p.y||l[3]!==p.z){t.setLocalPosition(xyz(p));l[1]=p.x;l[2]=p.y;l[3]=p.z}
        if(l[4]!==r.x||l[5]!==r.y||l[6]!==r.z||l[7]!==r.w){t.setLocalRotation(rot(r));l[4]=r.x;l[5]=r.y;l[6]=r.z;l[7]=r.w}
        const sx=s.x,sy=s.y;
        // SpriteRenderer flips affect rendered pixels alone. Keep attached
        // objects, colliders and the bone hierarchy in the authored space.
        // A late AddComponent needs the same separate flip/pixel-snap transform
        // as a sprite that existed when its scene object was created.
        if(n.kind==='SpriteRenderer'&&!e.sprite&&n.parts?.length&&!e.visuals.length){
            e.sprite=child(e.obj,'Sprite');
            e.visuals.push({materials:Object.create(null),last:[],
                visual:e.sprite.createComponent('Component.RenderMeshVisual')});
        }
        if(e.sprite&&state.cameras){
            const offset=state.cameras.spriteOffset(n,state.map[doc.camera]);
            if(offset||e.snapped)e.sprite.getTransform().setLocalPosition(offset?xyz(offset):new vec3(0,0,0));
            e.snapped=!!offset;
        }
        if(e.sprite&&(l[20]!==n.flipX||l[21]!==n.flipY)){
            e.sprite.getTransform().setLocalScale(new vec3(n.flipX?-1:1,n.flipY?-1:1,1));
            l[20]=n.flipX;l[21]=n.flipY;
        }
        if(l[8]!==sx||l[9]!==sy||l[10]!==s.z){t.setLocalScale(new vec3(sx,sy,s.z));l[8]=sx;l[9]=sy;l[10]=s.z}
        const visible=n.visible&&!n.forceRenderingOff&&n.sprite!==null&&!n.sprite?.incomplete&&!n.culled;
        const draws=n.drawMesh?state.meshes.draws(n):null;
        const bound=n.skin&&!n.cloth&&(!draws||draws[0]?.skin);
        const unbind=e.rig&&!bound;
        const vis=changed(l,11,visible)||!!unbind;
        const order=changed(l,18,drawOrder(n));
        const reflect=!!(e.sprite&&n.skin&&(n.flipX||n.flipY));
        if(bound&&(e.rig!==n.skin||e.reflect!==reflect)){
            if(!e.skin)e.skin=e.obj.createComponent('Component.Skin');
            e.rig=n.skin;e.reflect=reflect;
            if(reflect&&!e.proxy)e.proxy=[];
            for(let i=0;i<n.skin.bones.length;i++){
                const bone=ensure(state,state.map[n.skin.bones[i]]);
                if(!bone)throw Error('Missing bone '+i+' in '+n.name);
                if(reflect&&!e.proxy[i])e.proxy[i]=child(e.sprite,'Reflected joint '+i);
                e.skin.setSkinBone('Joint'+i,reflect?e.proxy[i]:bone.obj);
            }
        }else if(unbind)polyUnbindRig(e);
        const editing=n.ui?.editing,index=n.parts?.length||0;
        const required=draws?draws.length:n.line?index:editing?index+1:n.fx?0:index;
        while(e.visuals.length<required)e.visuals.push({materials:Object.create(null),
            visual:e.obj.createComponent('Component.RenderMeshVisual'),last:[]});
        for(let i=0;i<e.visuals.length;i++){
            const item=e.visuals[i],draw=draws?.[i],part=draws?draw?.part:editing&&i===index?editing:i===0&&n.ui?.art?n.ui.art:n.parts?.[i];
            if(n.ui?.inkParts&&i<index||!part||part.materialMissing||!draw&&!part.mesh&&!part.picture&&!part.slice&&!n.line){item.visual.enabled=false;continue}
            if(item.listBase)restoreListState(item);
            if(item.listStencil){
                const previous=item.pass.stencilState;
                previous.enabled=false;item.pass.stencilState=previous;item.listStencil=false;
            }
            applySurface(state,item,part,!!n.ui?.planes?.feather||part.picture?.stride>=12||!!n.line||!!draw?.mesh.colors.length&&!part.lit,!!(n.sprite&&n.sprite.joints&&!n.skin),n.stencil?null:lightPass?.buffer(n),n.sprite?.mask,!!n.stencil,n);
            const flags=n.renderFlags||n.raw.renderFlags;
            if(flags&&typeof MeshShadowMode!=='undefined'){
                const lamp=state.shadowSource?.light;
                const mode=lamp&&!(lamp.mask&(1<<n.layer))?MeshShadowMode.None:
                    flags[0]?(flags[1]?MeshShadowMode.Both:MeshShadowMode.Caster):
                        (flags[1]?MeshShadowMode.Receiver:MeshShadowMode.None);
                if(item.shadowMode!==mode){item.visual.meshShadowMode=mode;item.shadowMode=mode}
            }
            if(draw){
                if(visible)editableSurface(state,item,draw);
                item.visual.enabled=visible&&!part.passDisabled;
                surfaceOrder(item,n,part,order,i);
            }
            if(state.spriteMasks)stencil(item,n);
            if(n.line){
                surfaceOrder(item,n,part,order,i);
                const on=!!(visible&&!part.passDisabled&&lineSurface(state,item,n,part,back));
                if(item.visual.enabled!==on)item.visual.enabled=on;
                continue;
            }
            if(!draw&&n.morph&&visible&&state.morphs)morphSurface(state,n,item,part);
            if(n.cloth&&visible&&state.fabric)clothSurface(state,n,item,part,n.selectedSubmesh??i);
            const asset=draw?.skin||part.mesh;
            if(bound&&(item.skin!==e.skin||item.skinMesh!==asset)){
                item.visual.setSkin(e.skin);item.skin=e.skin;item.skinMesh=asset;
            }
            surfaceOrder(item,n,part,order,i);
            if(n.kind==='SpriteBatch'){
                item.pass.twoSided=true;
                item.visual.enabled=visible&&clipGraphic(doc,item,part,null);
            }else if(part===editing){
                item.visual.enabled=visible&&(part.displayColor||part.color).a>0&&clipGraphic(doc,item,part,n.ui.planes);
            }else if(item.t&&n.ui&&n.ui.draw){
                const d=n.ui.draw;
                if(item.last[4]!==d[0]||item.last[5]!==d[1]){
                    item.t.setLocalScale(new vec3(d[0],d[1],1));
                    item.last[4]=d[0];item.last[5]=d[1];
                }
                if(item.last[6]!==d[2]||item.last[7]!==d[3]){
                    item.t.setLocalPosition(new vec3(d[2],d[3],0));
                    item.last[6]=d[2];item.last[7]=d[3];
                }
                const enabled=n.visible&&!n.forceRenderingOff&&d[4]>0&&Math.abs(d[0]*d[1])>1e-8&&
                    (!n.ui.planes&&!item.clip&&!part.picture||clipGraphic(doc,item,part,n.ui.planes));
                item.drawable=enabled;
                const draw=enabled&&!(n.ui.mask?.bit&&n.ui.mask.show===false);
                if(changed(item.last,8,draw))item.visual.enabled=draw;
            }else if(n.stencil){
                const ready=!!textures[part.texture]?.asset&&!!n.stencilWrite;
                if(changed(item.last,8,visible&&ready))item.visual.enabled=visible&&ready;
            }else if(vis||item.passDisabled!==part.passDisabled){
                item.passDisabled=part.passDisabled;
                item.visual.enabled=visible&&!part.passDisabled;
            }
            if(n.stateBlock)applyListState(item,n.stateBlock);
            if(n.commandBias)biasOffset(item,n.commandBias);
            if(n.captured?.reverse||n.reverseFaces)reverseFaces(item);
            const tint=part.displayColor||part.color;
            if(colorChanged(item.last,tint))item.pass.baseColor=item.alpha||item.overlay||item.cutout?rgba(tint):new vec4(tint.r,tint.g,tint.b,1);
        }
        if(canvasStencil&&n.ui)canvasStencil.update(e,n,doc,textures);
        if(n.worldText?.fallback&&!e.text)createLabel(n,e);
        if(e.text&&(!n.label||n.worldText&&!n.worldText.fallback)){
            e.text.enabled=false;l[15]=false;
        }else if(e.text){
            if(n.worldText){
                const cfg=n.worldText.settings,k=Math.max(1e-6,n.label.size*43.886/32);
                const [x,y,z]=n.bounds.center;
                if(e.labelSize!==k){e.labelTransform.setLocalScale(new vec3(k,k,k));e.labelSize=k}
                e.labelTransform.setLocalPosition(new vec3(x,y,-z));
                e.text.horizontalAlignment=[HorizontalAlignment.Left,HorizontalAlignment.Center,HorizontalAlignment.Right][cfg.alignment];
                e.text.weight=(cfg.fontStyle&1)?700:400;e.text.italic=!!(cfg.fontStyle&2);
                e.text.lineSpacing=Math.max(.01,cfg.lineSpacing);e.text.enableRichText=!!cfg.richText;
            }
            const ink=n.label.displayColor||n.label.color;
            const readable=n.visible&&!n.forceRenderingOff&&!n.ui?.inkText&&ink.a>0&&(!n.ui?.legacy||!!n.ui.face&&n.label.size>0);
            if(changed(l,15,readable))e.text.enabled=readable;
            if(n.ui?.legacy||n.ui?.effects)polyStyleText(n,e,ink);
            const style=n.label.appearance;
            if(style&&(style!==e.appearance||n.label.size!==e.appearanceSize)){
                e.appearance=style;e.appearanceSize=n.label.size;
                const nowrap=style[0]===1||style[0]===2;
                e.text.horizontalOverflow=!nowrap?HorizontalOverflow.Wrap:!style[13]?HorizontalOverflow.Overflow:
                    style[14]?(style[15]===1?HorizontalOverflow.EllipsisFront:HorizontalOverflow.Ellipsis):HorizontalOverflow.Truncate;
                e.text.verticalOverflow=style[13]?VerticalOverflow.Truncate:VerticalOverflow.Overflow;
                const outline=e.text.outlineSettings,shadow=e.text.dropshadowSettings,size=Math.max(n.label.size,1);
                outline.enabled=style[1]>0&&style[5]>0;
                if(outline.enabled){
                    outline.fill.color=new vec4(style[2],style[3],style[4],style[5]);
                    outline.size=Math.min(1,style[1]/size);
                }
                // The Lens text component exposes a hard-edged shadow.
                shadow.enabled=style[11]>0;
                if(shadow.enabled){
                    shadow.fill.color=new vec4(style[8],style[9],style[10],style[11]);
                    shadow.offset=new vec2(style[6]/size,-style[7]/size);
                }
            }
            if(n.ui?.toolkit&&n.ui.alignment!==undefined&&e.toolkitAlignment!==n.ui.alignment){
                const align=e.toolkitAlignment=n.ui.alignment;
                e.text.horizontalAlignment=[HorizontalAlignment.Left,HorizontalAlignment.Center,HorizontalAlignment.Right][align%3];
                e.text.verticalAlignment=[VerticalAlignment.Top,VerticalAlignment.Center,VerticalAlignment.Bottom][Math.floor(align/3)];
            }
            if(e.factor&&n.ui){
                if(order)e.text.setRenderOrder(drawOrder(n)+1);
                const font=Math.max(1e-6,n.label.size*43.886/32);
                if(font!==e.factor){
                    e.factor=font;e.text.getSceneObject().getTransform().setLocalScale(new vec3(font,font,font));l[16]=null;
                }
                const r=n.rect,k=e.factor;
                if(l[16]!==r[2]||l[17]!==r[3]||e.left!==r[0]||e.bottom!==r[1]){
                    e.left=r[0];e.bottom=r[1];
                    e.text.layoutRect=Rect.create(r[0]/k,(r[0]+r[2])/k,r[1]/k,(r[1]+r[3])/k);
                    l[16]=r[2];l[17]=r[3];
                }
            }
            if(n.ui?.toolkit&&e.textPlain!==!!n.ui.plain){
                e.textPlain=!!n.ui.plain;
                e.text.enableRichText=!e.textPlain;
            }
            let caption=n.label.text;
            if(n.ui?.toolkit&&!n.ui.plain&&caption){
                if(n.label.weight===700)caption='<b>'+caption+'</b>';
                if(n.label.italic)caption='<i>'+caption+'</i>';
            }
            if(changed(l,12,caption))e.text.text=caption;
            if(colorChanged(e.color||(e.color=[]),ink))e.text.textFill.color=rgba(ink);
        }
        if(n.light&&!e.light)e.light=e.obj.createComponent('Component.LightSource');
        if(e.light&&!n.light){
            if(changed(l,13,false))e.light.enabled=false;
        }else if(e.light){
            const c=n.light.color;
            polySyncLight(e,n.light,state.shadowSource===n,doc.scale,state.softShadows);
            if(changed(l,13,n.light.enabled))e.light.enabled=n.light.enabled;
            if(changed(l,14,n.light.intensity))e.light.intensity=n.light.intensity;
            if(colorChanged(e.lampColor||(e.lampColor=[]),c))e.light.color=new vec3(c.r,c.g,c.b);
        }
        if(e.audio){n.sound.playing=e.audio.isPlaying();if(n.sound.playing)mix(n,e)}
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
        if(world.map[id])world.map[id].pinned=true;
        const entry=ensure(world,world.map[id]);
        return entry?entry.obj:null;
    }
    let warmup=null,presentDraws;
    function sync(state){
        if(state.lamps){
            const lighting=state.lightProfile();
            state.softShadows=lighting.soft;
            const choice=state.shadowLight(lighting);
            if(state.shadowSource!==choice&&typeof ShadowType!=='undefined'){
                const old=state.shadowSource&&entries[state.shadowSource.id];
                if(old?.light&&!isNull(old.light)){old.light.shadowType=ShadowType.None;old.shadow=0}
            }
            state.shadowSource=choice;
        }
        if(display&&!state.levels)display.update(state);
        if(!display&&state.visibility)state.visibility.prepare();
        if(!state.levels&&state.sorting)state.sorting.update();
        if(state.spriteMasks&&!state.ui?.masks)state.spriteMasks.prepare();
        if(lightPass)lightPass.update(state);
        if(comfort)comfort.draw(state.comfort.effect());
        // Only virtual XR Origin travel changes the room transform. Inverting
        // the live tracked camera here would cancel the wearer's head motion.
        const frame=state.doc.followCamera&&state.map[state.doc.camera]?state.world(state.map[state.doc.camera]):
            state.locomotion?.placement();
        if(frame){
            const view=inv(frame.q);
            root.getTransform().setLocalPosition(xyz(add(scale(rotate(view,frame.p),-state.doc.scale),scale(vec(state.doc.offset),100))));
            root.getTransform().setLocalRotation(rot(view));
        }
        // Read the physical eye after locomotion has positioned the root.
        if(display&&state.levels)display.update(state);
        if(state.levels&&state.sorting)state.sorting.update();
        if(forward&&state.probes)state.probes.prepare();
        if(forward)forward.begin(state,root.getTransform().getInvertedWorldTransform());
        for(const n of state.hidden)if(entries[n.id])update(entries[n.id],n,false,state.doc,state,null);
        state.hidden.clear();
        let back=null,reflections=null,axisX=null,axisY=null;
        for(const n of state.visible){
            if(state.ar?.located?.(n)===false||state.visibility&&!n.speakers&&!n.movieVoices&&!state.visibility.required(n)){
                const old=entries[n.id];
                if(old&&old.last[0]!==false)update(old,n,false,state.doc,state,null);
                continue;
            }
            const e=ensure(state,n);
            if(n.parent!==e.parent)ensure(state,state.map[n.parent]);
            if(n.visible&&n.line&&!back)back=state.doc.display&&state.map[state.doc.camera]?
                rotate(state.world(state.map[state.doc.camera]).q,v(0,0,-1)):
                unit(un(root.getTransform().getInvertedWorldTransform().mult(camera.getTransform().getWorldTransform())
                    .multiplyDirection(new vec3(0,0,1))));
            if(display)display.assign(n,e);
            update(e,n,true,state.doc,state,back);
            if(e.cuts?.length||e.slices)cameraSlices(state.doc,n,e);
            if(e.reflect)(reflections||(reflections=[])).push(e);
            if(n.tilemap&&n.kind==='Tilemaps.TilemapRenderer'){
                const m=n.tilemap;
                const tileView=state.visibility?.revision,tilePose=state.world(n);
                if(m.expiry<=state.time.frameCount||e.tileView!==tileView||e.tilePose!==tilePose||m.dirty.size||e.buffer!==lightPass?.buffer(n)||e.tileRev!==m.revision||e.tileVisible!==(n.visible&&!n.forceRenderingOff)||e.tileOrder!==drawOrder(n)||
                    e.tileTest!==n.maskInteraction||e.tileMask!==n.stencilRead||n.raw.shader){
                    batches(e,state.doc,n,n.visible&&!n.forceRenderingOff?state.tiles.geometry(m,id=>vertices(state.doc,id,null,true)):state.tiles.hide(m),state.visibility);
                    e.tileView=tileView;e.tilePose=tilePose;
                    e.tileTest=n.maskInteraction;e.tileMask=n.stencilRead;
                    e.tileRev=m.revision;e.tileVisible=n.visible&&!n.forceRenderingOff;e.tileOrder=drawOrder(n);
                }
            }
            if(n.fx&&(n.fx.items.length||e.batches)){
                if(!axisX){
                    if(state.doc.display&&state.map[state.doc.camera]){
                        const rot=state.world(state.map[state.doc.camera]).q;
                        axisX=rotate(rot,v(1,0,0));axisY=rotate(rot,v(0,1,0));
                    }else{
                        const toLocal=root.getTransform().getInvertedWorldTransform().mult(camera.getTransform().getWorldTransform());
                        axisX=unit(un(toLocal.multiplyDirection(new vec3(1,0,0))));
                        axisY=unit(un(toLocal.multiplyDirection(new vec3(0,1,0))));
                    }
                }
                if(n.visible&&!n.forceRenderingOff&&n.fx.items.length)
                    state.particles.submit(n,axisX,axisY,pages=>batches(e,state.doc,n,pages));
                else batches(e,state.doc,n,null);
            }
        }
        tracks.$stream?.driver?.quiet(state.time.unscaledDeltaTime);
        state.sounds?.analysis?.flush();
        const foliage=state.terrain?.foliage;
        if(state.commands||state.targets||foliage){
            const submitted=state.targets?.draws,commands=state.commands?.draws;
            let draws=commands?.length&&submitted?.length?commands.concat(submitted):submitted?.length?submitted:commands||[];
            if(foliage){
                const plants=foliage.present();
                for(let i=0;i<plants.length;i++)plants[i].id=-1000000-draws.length-i;
                draws=draws.concat(plants);
            }
            const cam=state.map[state.doc.camera];
            const canGroup=state.doc.spriteInstances&&script.vertex&&!script.graphicLayer&&!script.spriteColor&&
                !lightPass&&!state.video&&!state.pixelSnapSpacing&&!cam?.pixelSnapSpacing&&!cam?.pixel&&
                (!display||display.spriteRuns());
            const stats=presentDraws(draws,entries,create,state.doc,(e,n)=>{
                if(display)display.assign(n,e);
                update(e,n,true,state.doc,state,n.back||null);
                if(e.cuts?.length||e.slices)cameraSlices(state.doc,n,e);
            },canGroup?vertices:null);
            if(state.commands&&state.doc.spriteInstances)state.commands.spriteStats=stats;
        }
        if(warmup&&!warmup())warmup=null;
        // A reflected sprite needs its bones mirrored about the sprite
        // pivot, even if their transforms appear later in the scene.
        if(reflections)for(const e of reflections){
            const inv=e.t.getInvertedWorldTransform();
            for(let i=0;i<e.rig.bones.length;i++){
                const bone=entries[e.rig.bones[i]];
                if(bone)e.proxy[i].getTransform().setLocalTransform(inv.mult(bone.t.getWorldTransform()));
            }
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
        if(topic==='polyspecs.recenter'){requestRecenter();return}
        if(extension)extension(topic,payload,receive,entries,!!native);
    }
    function placement(doc){
        if(doc.display){
            const t=root.getTransform();
            t.setLocalPosition(new vec3(0,0,0));t.setLocalRotation(new quat(1,0,0,0));t.setLocalScale(new vec3(1,1,1));
            return;
        }
        const view=inv(vec(doc.rotation)),position=add(scale(rotate(view,vec(doc.origin)),-doc.scale),scale(vec(doc.offset),100));
        const t=root.getTransform();
        t.setLocalPosition(xyz(position));t.setLocalRotation(rot(view));t.setLocalScale(new vec3(doc.scale,doc.scale,doc.scale));
    }
    let meters=null;
    function mount(doc,program) {
        if(world)touchStream.reset();
        world?.ar?.close();
        world?.sensors?.close();
        // A new snapshot replaces objects without recentering an anchored board.
        const preserve=stage&&!isNull(stage)&&world&&world.doc.name===doc.name;
        const previous=preserve&&stage.getTransform();
        const oldPosition=previous&&previous.getWorldPosition(),oldRotation=previous&&previous.getWorldRotation();
        if(world&&world.ui)world.ui.close();
        if(world?.scheduling)world.scheduling.close();
        world?.adapter?.links?.close();
        if(world?.requests)world.requests.close();
        try{world?.fileStreams?.shutdown()}catch(error){log('Closing file streams failed '+error)}
        world?.sounds?.close();
        if(world?.video)world.video.close();
        world?.physics?.close();
        tracks.$stream?.driver?.clear();
        if(comfort){comfort.close();comfort=null}
        if(stage&&!isNull(stage))stage.destroy();
        entries=Object.create(null);meshes=Object.create(null);textures=Object.create(null);presentDraws=polyDrawPool();
        display=lightPass=forward=null;
        stage=child(null,'PolySpecs • '+doc.name);
        const canStencil=(doc.spriteMasks||doc.canvasMasks||doc.listState)&&Camera.depthStencilRenderTargetSupported();
        if(canStencil){
            const stencil=camera.depthStencilRenderTarget||Camera.createDepthStencilRenderTarget();
            stencil.stencilClearOption=StencilClearOption.CustomValue;
            stencil.clearStencilValue=0;
            camera.depthStencilRenderTarget=stencil;
        }
        canvasStencil=doc.canvasMasks&&canStencil&&typeof polyCanvasStencil==='function'?polyCanvasStencil(child,texture):null;
        if(doc.canvasMasks&&!canvasStencil)log('PS222 Native stencil unavailable. Using rectangular bounds.');
        root=child(stage,'Unity world');
        if(preserve){
            stage.getTransform().setWorldPosition(oldPosition);
            stage.getTransform().setWorldRotation(oldRotation);
        }else placementFrames=4;
        placement(doc);
        if(doc.hasDisplay&&typeof polyDisplay==='function')display=polyDisplay(M,stage,root,camera,child,xyz,rot,log,texture,white);
        if(doc.comfort&&typeof polyComfortVisual==='function')comfort=polyComfortVisual(camera,child,white);
        if(doc.light2D&&typeof polyLightPass==='function')lightPass=polyLightPass(M,root,camera,child,xyz,rot,geometry,texture,log);
        if(doc.forward&&typeof polyForward==='function')forward=polyForward(M,doc.forward,(x,y,z,w)=>new vec4(x,y,z,w));
        panelShader=doc.panelShaders&&typeof polyPanelPass==='function'?polyPanelPass(M,white,texture,forward):null;
        warmup=doc.graphs&&typeof polyGraphWarmup==='function'?polyGraphWarmup(
            doc,!!display,(id,done)=>decodeAtlas(doc,id,done),id=>!!textures[id]):null;
        const fill=child(stage,'Studio fill').createComponent('Component.LightSource');
        fill.lightType=LightType.Ambient;fill.intensity=.56;fill.color=new vec3(.96,.98,1);
        if(meters&&!isNull(meters))meters.destroy();
        meters=null;
        const measurements=doc.host?.measure;
        const report=measurements?polyFrameMeter(child,log,view=>{meters=view}):null;
        const gizmos=doc.gizmos||doc.physicsCore2D?polyGizmoVisual(M,root,child,white,display,camera):null;
        // Keep diagnostic traffic bounded on glasses while preserving an
        // exact count in the scene. Do not print payloads or request URLs.
        const reported=new Map();
        function unhandled({type,method,phase,frame,count}){
            const key=type+' '+phase+' '+method;
            if(reported.size>=64&&!reported.has(key)){
                if(reported.size===64){reported.set('',1);log('ManagedException additional locations suppressed')}
                return;
            }
            const hits=(reported.get(key)||0)+1;
            reported.set(key,hits);
            if(hits===1||hits%300===0)
                log('ManagedException '+key+' | frame '+frame+' | occurrences '+hits+' | total '+count);
        }
        world=polyScene(doc,program,{report,gizmos,unhandled,initialFrame:extension?.initialFrame,sceneSliceMs:bridge||layoutOnly?0:16,
            randomSeed:()=>Math.floor(Math.random()*4294967296),
            links:doc.deepLinks&&!layoutOnly?polyDeepLinks(log):null,
            xrTracking:doc.xr?.integratedInput&&!layoutOnly&&!config.live?polyLensOrigin(M,doc,script,camera,stage,root):null,
            location:doc.sensors?.location&&!layoutOnly&&!config.live?polyLensLocation():null,
            headMotion:doc.sensors?.motion&&!layoutOnly&&!config.live?polyHeadMotion(M,camera,script):null,
            environment:doc.ar&&!layoutOnly?polyAREnvironment(M,doc.ar,script,()=>root.getTransform(),child,log,id=>{
                let entry=textures[id];
                if(!entry&&doc.textures?.[doc.textureInfo?.[id]?.image||id])entry=decodeAtlas(doc,id);
                return entry?.loading?undefined:entry?.asset||null;
            }):null,
            viewer:()=>({eye:un(root.getTransform().getInvertedWorldTransform().multiplyPoint(camera.getTransform().getWorldPosition())),
                image:{ortho:false,fov:camera.fov}}),
            frameWindow:meter,
            // Replay extensions supply a recorded frame timeline. Live
            // games can also observe time spent inside a single frame.
            liveClock:!bridge&&!layoutOnly&&!extension?.initialFrame&&!extension?.beforeTick,
            nanos:typeof getRealTimeNanos==='function'?()=>Number(getRealTimeNanos()):null,
            webRead:doc.webOrigins?.length?polyLensRead:null,webImage:doc.webDecoders?polyLensWebImage:null,
            microphone:doc.voices?.microphone==='local'&&!layoutOnly&&typeof polyLensMicrophone==='function'?
                polyLensMicrophone(tracks.$microphone):null,
            clipData:id=>tracks[id].bytes?.slice()||Base64.decode(JSON.parse(tracks[id].encoded.getString()).song),
            unloadClip:id=>{if(tracks[id]?.decoded)tracks[id].decoded=null},
            webAudio:doc.webDecoders&&doc.voices?polyLensWebAudio:null,
            battery:()=>global.deviceInfoSystem?.getBatteryState?.(),
            language:typeof polyDeviceLanguage==='function'?polyDeviceLanguage:null,
            online:()=>global.deviceInfoSystem?.isInternetAvailable()||false,layoutOnly,deferDraw:true,drawReady,readGameView,openPlanar,openCore2D,openCloth,bakeNavigation,openFace,compute,archive,images,openPlugins,canvasMasks:!!canvasStencil,maskedText:!!script.maskedText,bytes:decodeBytes,log,sync,destroy,audio:doc.voices?null:audio,upload,mipChanges,readTexture,releaseCube,releaseTarget,send,placement,haptic,controllers:pad,rumble:pad?.rumble,
            hapticAvailable:side=>extension?.haptic?extension.hapticAvailable?.(side)===true:!!pad?.connected(),
            shadowMesh:id=>vertices(doc,id,null,true),openMovie,keyboard:typeof polyKeyboard==='function'?polyKeyboard:null,store:global.persistentStorageSystem.store,restart:()=>{reset=true}},native);
        if(layoutOnly){
            log(doc.name+' | Layout only. Choose Run Simulator to load required native libraries.');
            failed=false;return world;
        }
        const generated=world.nodes.length-(world.scenes?.initial.length??doc.nodes.length);
        log(doc.name+' ready | '+doc.nodes.length+' objects | '+Object.keys(meshes).length+' meshes | '+program.length+
            ' methods | '+(native?'NDK':'portable')+(world.physics?.world3D?' | PhysX 4.1.2':'')+(generated?' | '+generated+' runtime objects':''));
        failed=false;return world;
    }
    let meter=null;
    function submit(data){
        if(meter)meter.pointer(data.slot??0,data.held&&!data.cancel);
        if(!world||layoutOnly||world.loadingScene)return;
        if(display?.active()){
            data=display.pointer(data);
            // Share the display-space path with the standalone runner.
            // Panel captures are resolved before any scene physics query.
            if(!bridge&&world.spatial){
                world.spatial.update(data);
                return;
            }
            if(!data.cancel){
                const r=world.cameras.screenRay(data.x,data.y);
                if(!r)data.cancel=true;
                else data.ray=ar(r.origin).concat(ar(r.direction));
            }
        }
        if(!data.cancel&&data.ray&&!data.point){
            const r=data.ray,origin=v(r[0],r[1],r[2]),direction=v(r[3],r[4],r[5]);
            const closest=world.physics.raycast({origin,direction});
            data.point=ar(closest?closest.point:add(origin,scale(direction,2)));
            if(closest&&!data.id)data.id=closest.transform.$node.id;
        }
        if(bridge)bridge.spatial(data);
        else if(world.spatial)world.spatial.update(data);
        else {
            if(data.cancel)world.contacts?.end(0);
            world.pointer(data.x,data.y,data.held,data.id);
        }
    }
    function surface(hit){
        if(bridge)bridge.surface(hit);
        else if(world&&world.spatial)world.spatial.surface(hit);
    }
    const tracking=handAssets?polyTracking(M,handAssets,scene,camera,()=>display?.active()?stage.getTransform():root&&root.getTransform(),submit,surface,log):null;
    function additional(slot,x,y,held,cancel){
        if(bridge)bridge.contact(slot,x,y,held,cancel);
        else if(world?.contacts){
            if(cancel)world.contacts.end(slot);
            else world.contacts.sample(slot,x,y,held);
        }else world?.ui?.contact(slot,x,y,held,cancel);
    }
    function point(pos,pressed,slot=0,canceled=false){
        if(world?.loadingScene)return;
        if(canceled){
            if(slot)additional(slot,0,0,false,true);
            else submit({slot:0,x:lastPoint.x,y:1-lastPoint.y,held:false,id:0,cancel:true});
            return;
        }
        if(!slot)lastPoint=pos;
        const x=pos.x,y=1-pos.y;
        let id=0,ray=null;
        if(world) {
            const screen=new vec2(pos.x,pos.y);
            const matrix=(display?.active()?stage:root).getTransform().getInvertedWorldTransform();
            const origin=un(matrix.multiplyPoint(camera.getTransform().getWorldPosition()));
            const end=un(matrix.multiplyPoint(camera.screenSpaceToWorldSpace(screen,100)));
            const direction=unit(sub(end,origin));
            ray=ar(origin).concat(ar(direction));
            if(slot){
                const hit=display?.active()?display.map(ray):{x,y};
                additional(slot,hit?.x||0,hit?.y||0,pressed&&!!hit,!hit);
                return;
            }
            if(display?.active()){submit({slot:0,x,y,held:pressed,id,mode:0,strength:+pressed,ray});return}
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
    const touchStream=polyTouchRouter(point);
    // Optional extensions can inject a normalized camera contact. Keep
    // synthetic IDs disjoint from the native TouchEvent ID space.
    function touch(id,x,y,phase){
        if(!world||world.loadingScene||!Number.isInteger(id)||id<0||id>2147483647||
            !Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1||
            !['down','move','up','cancel'].includes(phase))return false;
        touchStream.receive({getTouchId:()=>id+4294967296,getTouchPosition:()=>({x,y:1-y}),
            isCancelled:()=>phase==='cancel'},phase==='down'?1:phase==='move'?2:3);
        return true;
    }
    let content=null;
    event('TouchStartEvent',e=>content?content.retry?.():touchStream.receive(e,1));
    event('TouchMoveEvent',e=>touchStream.receive(e,2));
    event('TouchEndEvent',e=>touchStream.receive(e,3));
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
    event('OnPauseEvent',()=>{meter?.pause(true);touchStream.reset();bridge?.pause(true);if(pad)pad.pause(true);if(tracking)tracking.pause();if(world)world.pause(true)});
    event('OnResumeEvent',()=>{meter?.pause(false);bridge?.pause(false);if(pad)pad.pause(false);if(world)world.pause(false)});
    event('OnDestroyEvent',()=>{
        meter?.close();
        disposed=true;content?.close();
        try{world?.host?.close()}catch(error){log('OnApplicationQuit failed '+error)}
        world?.ar?.close();
        world?.sensors?.close();
        if(meters&&!isNull(meters))meters.destroy();
        if(pad)pad.close();if(comfort)comfort.close();if(tracking)tracking.close();if(bridge)bridge.close();
        if(world&&world.ui)world.ui.close();
        if(world?.scheduling)world.scheduling.close();
        world?.adapter?.links?.close();
        if(world?.requests)world.requests.close();
        try{world?.fileStreams?.shutdown()}catch(error){log('Closing file streams failed '+error)}
        world?.sounds?.close();
        if(world?.video)world.video.close();
        world?.physics?.close();
        tracks.$stream?.driver?.clear();
        if(stage&&!isNull(stage))stage.destroy();
    });
    let frames=0,placementFrames=0;
    function requestRecenter(){
        if(world?.xrSystems&&world.adapter.xrTracking)world.xrSystems.recenter();
        else placementFrames=1;
    }
    function frameDone(){
        if(world.apiUsage?.frame===world.time.frameCount)world.apiUsage.emit(log);
        if(reset){reset=false;mount(config.data,config.program)}
        if(++frames===60)log('60 frames | '+world.nodes.length+' objects');
    }
    event('UpdateEvent',()=>{
        if(disposed||failed)return;
        try{
            if(content){content.update?.(getDeltaTime());return}
            if(world?.loadingScene||world?.waitingForRender){
                world.tick(getDeltaTime());
                if(!world.loadingScene&&!world.waitingForRender)frameDone();
                return;
            }
            if(world?.xrSystems?.beforeInput())placementFrames=0;
            if(stage&&(placementFrames>0||world&&world.doc.followViewer)){
                if(placementFrames>0&&world?.xrSystems)world.xrDevices.resetMotion();
                const viewer=camera.getTransform();
                stage.getTransform().setWorldPosition(viewer.getWorldPosition());
                stage.getTransform().setWorldRotation(viewer.getWorldRotation());
                if(placementFrames>0)placementFrames--;
            }
            if(layoutOnly){
                if(world)sync(world);
                return;
            }
            if(world&&!bridge&&world.doc.xr&&world.doc.xr.trackedCamera!==undefined&&!world.doc.followCamera){
                const view=world.map[world.doc.camera];
                if(view&&world.active(view)){
                    const t=root.getTransform(),viewer=camera.getTransform(),mode=world.doc.xr.trackedCamera;
                    if(mode!==1){
                        const parent=world.map[view.parent];
                        world.move(view,world.xrSystems?.disablePosition?(parent?world.world(parent).p:v()):
                            un(t.getInvertedWorldTransform().multiplyPoint(viewer.getWorldPosition())));
                    }
                    if(mode!==2){
                        const r=t.getWorldRotation().invert().multiply(viewer.getWorldRotation());
                        world.turn(view,q(-r.x,-r.y,r.z,r.w));
                    }
                }
            }
            if(tracking&&world)tracking.tick(getDeltaTime(),world.doc.xr);
            if(bridge)bridge.tick(getDeltaTime());
            else if(world){
                // Local export extensions can replay a test through the same
                // physical pointer projection as tracked hands, after tracking.
                if(pad)pad.tick(world.actions||world.legacy);
                const frame=extension?.beforeTick?.(world,submit,entries,comfort?.mesh(),display?.output());
                // A recorded input stream can supply its original interval.
                // Game-time capture and timeScale remain owned by Time.
                const dt=frame?.frameDelta??getDeltaTime();
                if(!Number.isFinite(dt)||dt<0)throw Error('Invalid frame interval');
                world.tick(dt);
                if(!world.loadingScene&&!world.waitingForRender)frameDone();
            }
        }catch(error){meter?.interrupt();failed=true;log('FAULT '+error+' '+error.stack);throw error}
    });
    function start(){
        if(disposed)return;
        try{
            if(config.content){
                content=polyContentStart(config.content,config.data,tracks,script.getSceneObject(),()=>{
                    content=null;
                    if(!disposed)startScene();
                },log);
            }else startScene();
        }
        catch(error){failed=true;log('FAULT mounting '+error+' '+error.stack);throw error}
    }
    function startScene(){
        const missingCore2D=!!config.data?.physicsCore2D&&!openCore2D;
        const missingSound=tracks.$stream&&!tracks.$stream.driver;
        const missingCloth=!!config.data?.fabric&&!openCloth;
        const missingNav=!!config.data?.navMesh?.builder&&!bakeNavigation;
        const missingText=!!config.data?.fontEngine?.native&&!openFace;
        const missingPlugin=!!config.data?.plugins?.native&&!openPlugins;
        const missingImages=!!config.data?.imageNative&&!images;
        const missingArchive=!!config.data?.archive&&!archive;
        if(missingCore2D||missingSound||missingCloth||missingImages||missingArchive||missingPlugin||missingText||missingNav||config.data?.world3D?.required&&!native?.openPhysics3D){
            const editor=global.deviceInfoSystem?.isEditor();
            const banner=child(script.getSceneObject(),'PolySpecs native status');
            banner.getTransform().setLocalPosition(new vec3(0,12.8,-50));
            const message=banner.createComponent('Component.Text');
            message.size=31;message.twoSided=true;message.depthTest=false;message.setRenderOrder(1000001);
            message.horizontalAlignment=HorizontalAlignment.Center;message.verticalAlignment=VerticalAlignment.Center;
            if(!editor||missingCore2D){
                message.text=missingCore2D?'Physics Core 2D needs Run Simulator':missingSound?'Audio decoder unavailable':missingCloth?'Cloth unavailable':missingImages?'Image conversion unavailable':missingArchive?'Archive module unavailable':missingPlugin?'Native plugin unavailable':missingText?'Font engine unavailable':missingNav?'Runtime navigation unavailable':'Native physics unavailable';
                log('FAULT '+(missingCore2D?'Physics Core 2D':missingSound?'Audio decoder':missingCloth?'Cloth':missingImages?'Images':missingArchive?'Archive':missingPlugin?'C/C++':missingText?'FreeType':missingNav?'Navigation':'PhysX')+' module missing. Check the SPECS native libraries.');
                failed=true;return;
            }
            // The ordinary editor panel deliberately leaves NDK assets empty.
            // Show authoring geometry without advancing scripts or pretending
            // the portable contact solver can enforce a required constraint.
            layoutOnly=true;
            message.text='Layout only   /   Run Simulator for '+(missingSound?'audio':missingCloth?'cloth':missingImages?'runtime images':missingArchive?'AssetBundles and hashing':missingPlugin?'plugins':missingText?'fonts':missingNav?'navigation':'physics');
        }
        if(config.frameTestSeconds&&!layoutOnly&&!config.live)
            meter=polyFrameOverlay(config.frameTestSeconds,script.getSceneObject(),child,log);
        if(config.live)bridge=polyLive(config,mount,log,send);
        else mount(config.data,config.program);
        global.PolySpecs={receive,submit,surface,touch,gameToScreen:(x,y)=>display?.gameToScreen(x,y)??null,
            setController:(side,state)=>world?.controllers?.set(side,state),
            setMouse:state=>world?.actions?world.actions.setMouse(state):world?.screen.setMouse(state),setGaze:pose=>world?.actions?.setGaze(pose),
            setGamepad:state=>(world?.actions||world?.legacy)?.setGamepad(state),
            setKeys:names=>(world?.actions||world?.legacy)?.setKeys(names),
            setJoystick:(index,state)=>world?.legacy?.setJoystick(index,state),recenter:requestRecenter,object};
    }
    function ready(){
        const stream=tracks.$stream;
        if(!stream){loadPlanar();return}
        function loaded(module){
            if(disposed)return;
            if(module?.version===1&&typeof module.openTrack==='function'&&typeof module.renderPCM==='function')
                stream.driver=polySoundStream(module,stream.outputs);
            else if(global.deviceInfoSystem?.isEditor()&&!native){
                stream.driver=polySoundStream(polyPreviewSound(),stream.outputs);
                log('Preview audio | Linear interpolation and platform Vorbis. Use Run Simulator to check stereo and resampling.');
            }
            loadPlanar();
        }
        stream.library.load().then(loaded,()=>loaded(null));
    }
    function loadPlanar(){
        if(tracks.$core2d){
            function loadedCore(module){
                if(disposed)return;
                if(module?.version===1&&typeof module.openCore2D==='function')openCore2D=()=>module.openCore2D();
                loadPlanarStep();
            }
            tracks.$core2d.load().then(loadedCore,()=>loadedCore(null));
            return;
        }
        loadPlanarStep();
    }
    function loadPlanarStep(){
        if(!planarLibrary){loadCloth();return}
        function loaded(module){
            if(disposed)return;
            if(module?.version===1&&typeof module.openPlanar==='function'){
                openPlanar=()=>module.openPlanar();
                log('Physics2D | native Box2D available');
            }else log('Physics2D | script solver: native module unavailable');
            loadCloth();
        }
        planarLibrary.load().then(loaded,()=>loaded(null));
    }
    function loadCloth(){
        if(!clothLibrary){loadImages();return}
        clothLibrary.load().then(module=>{
            if(module.version===1&&module.openCloth)openCloth=()=>module.openCloth();
            loadImages();
        },loadImages);
    }
    function loadImages(){
        if(!imageLibrary){loadArchive();return}
        imageLibrary.load().then(module=>{
            if(module.version===1&&typeof module.convert==='function'){
                images=(plan,data)=>{
                    // The CoreJS ABI transfers a complete ArrayBuffer. Exclude
                    // trailing mips and padding outside a selected array view.
                    const src=data.byteOffset||data.byteLength!==data.buffer.byteLength?data.slice():data;
                    const copy=module.convert(plan.buffer,src.buffer);
                    const count=plan[6];
                    if(typeof copy!=='function'||count<1||count>20971520)return null;
                    const result=new Uint8Array(count);
                    return copy(result.buffer)===1?result:null;
                };
            }
            loadArchive();
        },e=>{log('Image module unavailable: '+e);loadArchive()});
    }
    function loadArchive(){
        if(!archiveLibrary){loadPlugins();return}
        archiveLibrary.load().then(module=>{
            if(module.version===1){
                const ops={};
                for(const op of ['hash','crc','lz4','lzma','pack']){
                    ops[op]=(source,destination)=>{
                        // CoreJS receives whole buffers. Do not expose any
                        // bytes outside the requested slice of the archive.
                        const src=source.byteOffset||source.byteLength!==source.buffer.byteLength?new Uint8Array(source):source;
                        const dst=destination.byteOffset||destination.byteLength!==destination.buffer.byteLength?
                            new Uint8Array(destination):destination;
                        const count=module[op](src.buffer,dst.buffer);
                        if(count>0&&dst!==destination)destination.set(dst.subarray(0,count));
                        return count;
                    };
                }
                archive=ops;
            }
            loadPlugins();
        },e=>{log('Archive module unavailable: '+e);loadPlugins()});
    }
    function loadPlugins(){
        if(!pluginLibrary){loadCompute();return}
        pluginLibrary.load().then(module=>{
            if(module.version===1&&typeof module.openPlugins==='function')openPlugins=()=>module.openPlugins();
            loadCompute();
        },e=>{log('Native plugin unavailable: '+e);loadCompute()});
    }
    function loadCompute(){
        if(!computeLibrary){loadFonts();return}
        computeLibrary.load().then(module=>{
            if(module.version===1){
                const dispatch=module.openCompute();
                compute={metal:!!module.metal,run(...views){
                    // CoreJS consumes whole ArrayBuffers. Keep byte offsets
                    // and sizes exact for subranges such as constant blocks.
                    const windows=[];
                    const buffers=views.map(v=>{
                        if(v.byteOffset===0&&v.byteLength===v.buffer.byteLength)return v.buffer;
                        const tmp=new Uint8Array(v);
                        windows.push([v,tmp]);return tmp.buffer;
                    });
                    const error=dispatch(...buffers);
                    if(!error)for(const [view,tmp] of windows)view.set(tmp);
                    return error;
                }};
            }
            loadFonts();
        },e=>{log('Compute module unavailable: '+e);loadFonts()});
    }
    function loadFonts(){
        if(!fontLibrary){loadNavigation();return}
        fontLibrary.load().then(module=>{
            if(module.version===1)openFace=()=>module.openFace();
            loadNavigation();
        },loadNavigation);
    }
    function loadNavigation(){
        if(!navigation){start();return}
        navigation.load().then(module=>{
            if(module.version===1)bakeNavigation=(from,to)=>module.bake(from,to);
            start();
        },start);
    }
    if(library)library.load().then(module=>{
        if(module.version===1)native=module;
        ready();
    },err=>{
        if(!config.data?.world3D?.required)log('NDK unavailable, using JS. '+err);
        ready();
    });
    else ready();
}
