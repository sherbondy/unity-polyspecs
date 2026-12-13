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
    let display=null,lightPass=null,comfort=null,panelShader=null;
    let stage,root,entries,meshes,textures,world,bridge,native=null,disposed=false,reset=false,failed=false,lastPoint={x:.5,y:.5};
    let layoutOnly=false;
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
    function vertices(doc,id,uv,plain=false){
        const mesh=doc.meshes[id];
        const unpacked=polyDecode(plain?{v:mesh.v,i:mesh.i}:mesh,s=>Base64.decode(s),native);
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
    function updateSkin(builder,unpacked,positions=unpacked.vertices){
        // setBones can expand indexed vertices to one record per corner.
        // Never use a Unity vertex index to address that expanded buffer.
        const count=builder.getVerticesCount(),expanded=count!==positions.length/8;
        if(expanded&&count!==unpacked.indices.length)throw Error('Unexpected skinned mesh layout');
        const {bones,weights}=unpacked.skin,row=Array(12);
        for(let k=0;k<count;k++){
            const src=expanded?unpacked.indices[k]:k;
            for(let j=0;j<8;j++)row[j]=positions[src*8+j];
            for(let j=0;j<4;j++)row[8+j]=bones[src*4+j]+Math.min(.99998,weights[src*4+j]);
            builder.setVertexInterleaved(k,row);
        }
    }
    function geometry(doc,id,uv,dynamic=false,plain=false) {
        const key=(plain?'static:':'')+(uv?id+'@'+uv.join(','):id);
        if(!dynamic&&meshes[key])return meshes[key];
        const unpacked=vertices(doc,id,uv,plain);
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
    function editableSurface(state,item,draw){
        const {mesh,part,data}=draw,colors=!!mesh.colors.length;
        if(item.stream===mesh&&item.revision===mesh.revision&&item.batch===data&&item.uv===part.uv)return;
        let builder=item.editable;
        if(!builder||item.colors!==colors){
            const layout=[{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}];
            if(colors)layout.push({name:'color',components:4});
            builder=item.editable=new MeshBuilder(layout);
            builder.topology=MeshTopology.Triangles;builder.indexType=MeshIndexType.UInt16;
            item.colors=colors;item.batch=null;
        }
        const topology=item.batch!==data;
        if(topology&&builder.getIndicesCount())builder.eraseIndices(0,builder.getIndicesCount());
        if(builder.getVerticesCount())builder.eraseVertices(0,builder.getVerticesCount());
        builder.appendVerticesInterleaved(state.meshes.interleaved(draw));
        if(topology){
            builder.appendIndices(data.indices);
            if(!builder.isValid())throw Error('Invalid procedural mesh '+mesh.name);
        }
        builder.updateMesh();
        if(topology)item.visual.mesh=builder.getMesh();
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
        const doc=state.doc,def=doc.meshes[part.mesh]?.morph;
        if(!def)return;
        let m=item.morph;
        if(!m||m.id!==part.mesh||m.uv!==part.uv){
            const builder=geometry(doc,part.mesh,part.uv,true);
            const base=vertices(doc,part.mesh,part.uv);
            m=item.morph={builder,base,id:part.mesh,uv:part.uv,version:0,output:base.vertices.slice(),
                sets:state.morphs.prepare(def,base.vertices.length/8,s=>Base64.decode(s))};
            item.visual.mesh=builder.getMesh();
            item.skinMesh=null;
        }
        if(m.version===n.morph.version)return;
        const data=state.morphs.deform(m.output,m.base.vertices,m.sets,n.morph.weights);
        const builder=m.builder;
        if(m.base.skin)updateSkin(builder,m.base,data);
        else{
            builder.eraseVertices(0,builder.getVerticesCount());
            builder.appendVerticesInterleaved(data);
        }
        builder.updateMesh();m.version=n.morph.version;
    }
    function upload(t,bytes){
        if(!bytes){delete textures[t.id];return}
        const asset=textures[t.id]?.asset||ProceduralTextureProvider.createWithFormat(t.width,t.height,TextureFormat.RGBA8Unorm);
        asset.control.setPixels(0,0,t.width,t.height,bytes);
        const entry=textures[t.id]||(textures[t.id]={waiting:new Set()});
        entry.asset=asset;
        for(const item of entry.waiting)
            assignTexture(item,t.id,asset);
        entry.waiting.clear();
    }
    function assignTexture(item,id,asset){
        if(isNull(item.visual)||isNull(item.mat))return;
        if(item.tex===id)item.mat.mainPass.baseTex=asset;
        if(item.buffer&&item.mask===id)item.mat.mainPass.spriteMask=asset;
        if(item.field===id)item.mat.mainPass.fieldTex=asset;
        if(item.buffer&&item.normalMap===id)item.mat.mainPass.normalTex=asset;
        if(item.shaderMaps)for(const key in item.shaderMaps)
            if(item.shaderMaps[key]===id)item.mat.mainPass[key]=asset;
    }
    function texture(doc,id,item,key='baseTex'){
        const pass=item.pass||(item.pass=item.mat.mainPass);
        pass[key]=white;
        if(!id)return;
        if(id.startsWith('movie')&&tracks[id]){pass[key]=tracks[id];return}
        if(id.startsWith(':rt:'))return;
        if(display&&doc.textureInfo?.[id]?.target){pass[key]=display.target(doc,id);return}
        const dynamic=id.startsWith(':pixels:');
        const info=dynamic?world?.pixels?.pool[id]:doc.textureInfo&&doc.textureInfo[id];
        if(info&&pass.samplers&&pass.samplers[key]){
            const sampler=pass.samplers[key];
            sampler.wrap=info.wrap===0?WrapMode.Repeat:info.wrap===2?WrapMode.MirroredRepeat:WrapMode.ClampToEdge;
            sampler.filtering=info.filter===0?FilteringMode.Nearest:FilteringMode.Bilinear;
        }
        if(!textures[id]){
            const pending=textures[id]={waiting:new Set()};
            if(!dynamic)Base64.decodeTextureAsync(doc.textures[id],asset=>{
                if(disposed||textures[id]!==pending)return;
                pending.asset=asset;
                // Ignore stale asynchronous completions after an atlas switch.
                for(const entry of pending.waiting)
                    assignTexture(entry,id,asset);
                pending.waiting.clear();
            },()=>log('Texture decode failed '+id));
        }
        const t=textures[id];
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
        const props=part.overrides,base=part.material?.values||part.values;
        const colorKey=hand?'@_EdgeColor':'@_RimColor',powerKey=hand?'@_EdgeHighlightPower':'@_RimPower';
        const power=props?.[powerKey]??base?.[powerKey]??3;
        if(swap||item.power!==power||item.hand!==hand){
            item.power=power;item.hand=hand;
            pass.edgeOptions=new vec4(power,hand?1:0,0,0);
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
    function applySurface(state,item,part,line=false,plain=false,buffer=null,mask=null,writer=false,n=null){
        const doc=state.doc,movie=state.video?.outputs.get(part.texture);
        if(movie)part={...part,texture:movie,lit:false};
        const custom=n?.raw.shader;
        const variant=writer?'stencil':custom|| (buffer?'litSprite':line?'vertex':part.highlight?'highlight':part.lit&&!part.transparent?'surface':part.texture||part.transparent?'decal':'flat');
        const swap=variant!==item.variant;
        if(swap){
            item.variant=variant;
            if(!item.materials[variant])item.materials[variant]=script[variant].clone();
            item.mat=item.materials[variant];item.pass=null;
            item.visual.mainMaterial=item.mat;
            item.last[0]=undefined;
        }
        const pass=item.pass||(item.pass=item.mat.mainPass);
        if(custom)panelShader(state,item,n,n.sprite,buffer?.maps,display?.backdrop(),swap);
        else illumination(doc,item,buffer,mask,swap,n?.sprite?.normal);
        if(swap||item.tex!==part.texture){
            item.tex=part.texture;
            if(variant!=='flat')texture(doc,part.texture,item);
        }
        if(variant==='highlight')highlights(item,part,pass,swap);
        const depthChange=item.depthOnly!==!!part.depthOnly;
        if(swap||depthChange||item.alpha!==!!part.transparent||item.overlay!==!!part.overlay){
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
            if(custom||line)pass.blendMode=BlendMode.Normal;
            else if((variant==='decal'||variant==='highlight')&&!line)pass.blendMode=item.alpha||item.overlay?BlendMode.Normal:BlendMode.Disabled;
            pass.depthWrite=!!part.depthOnly||(!item.alpha&&!item.overlay);
            pass.depthTest=!item.overlay;
        }
        if(variant==='surface'){
            if(swap||item.metallic!==part.metallic)pass.metallic=item.metallic=part.metallic;
            if(swap||item.roughness!==part.roughness)pass.roughness=item.roughness=part.roughness;
        }
        if(line||n?.drawMesh)return;
        const uv=part.uv;
        if(part.slice)return sliceSurface(state,item,part.slice,uv);
        item.slice=null;
        if(item.mesh!==part.mesh||item.plain!==plain){
            item.mesh=part.mesh;item.uv=uv;item.dynamic=null;item.plain=plain;
            item.visual.mesh=geometry(doc,part.mesh,uv,false,plain).getMesh();
        }else if(item.uv!==uv){
            // A scrolling texture changes UVs continuously. Do not put each
            // distinct offset in the shared immutable mesh cache.
            item.uv=uv;
            if(!item.dynamic){
                item.dynamic=geometry(doc,part.mesh,uv,true,plain);
                item.visual.mesh=item.dynamic.getMesh();
            }else{
                const builder=item.dynamic;
                const unpacked=vertices(doc,part.mesh,uv,plain);
                if(unpacked.skin){
                    updateSkin(builder,unpacked);
                }else{
                    builder.eraseVertices(0,builder.getVerticesCount());
                    builder.appendVerticesInterleaved(unpacked.vertices);
                }
                builder.updateMesh();
            }
        }
    }
    // Strip indices can change on a turn even when their count is
    // unchanged. Upload only when the triangle order actually changed.
    function lineSurface(state,item,n,part,back){
        const l=n.line,pose=state.world(n);
        const fixed=l.localZ,view=item.ribbonView;
        if(n.raw.shader)item.pass.baseColor=new vec4(1,1,1,1);
        else if(colorChanged(item.last,part.color))item.pass.baseColor=rgba(part.color);
        if(item.line===l&&item.lineRevision===l.revision&&item.lineUV===part.uv&&
            (fixed&&!l.world||pose===item.linePose)&&
            (fixed||view&&view.x===back.x&&view.y===back.y&&view.z===back.z))return item.lineDraws;
        item.line=l;item.lineRevision=l.revision;item.linePose=pose;
        item.lineUV=part.uv;item.ribbonView=back;
        const data=state.lines.geometry(n,back,part.uv,pose);
        item.lineDraws=!!data;
        if(!data)return false;
        if(!item.ribbon){
            item.ribbon=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},
                {name:'texture0',components:2},{name:'color',components:4}]);
            item.ribbon.topology=MeshTopology.Triangles;item.ribbon.indexType=MeshIndexType.UInt16;
        }
        const b=item.ribbon,ix=item.ribbonIndices;
        const topology=!ix||ix.length!==data.indices.length||ix.some((k,i)=>k!==data.indices[i]);
        if(topology&&b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
        if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
        b.appendVerticesInterleaved(data.vertices);
        if(topology){
            b.appendIndices(data.indices);item.ribbonIndices=data.indices;
            if(!b.isValid())throw Error('Invalid line geometry');
        }
        b.updateMesh();
        if(topology)item.visual.mesh=b.getMesh();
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
    function drawOrder(n){return n.drawOrder??(n.order+(n.ui?1000000:n.sortLayer*65536))}
    function batches(e,doc,n,parts,culling){
        const field=n.fx?.clip?.flow;
        const back=field&&display?.backdrop();
        const buffer=back?null:lightPass?.buffer(n);
        const variant=n.raw.shader||(back?'refraction':buffer?'litBatch':'vertex');
        e.buffer=buffer;
        if(!e.batches)e.batches=new Map();
        for(const [id,item] of e.batches)if(!parts||!parts.has(id)){
            if(n.tilemap&&parts){
                item.visual.getSceneObject().destroy();e.batches.delete(id);
            }else{item.visual.enabled=false;item.visible=false}
        }
        if(!parts)return;
        for(const [id,data] of parts){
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
                const tex=n.tilemap?data.texture:id;
                item={visual,builder,tex};e.batches.set(id,item);
            }
            const swap=item.variant!==variant;
            if(swap){
                item.mat=script[variant].clone();
                item.visual.mainMaterial=item.mat;item.variant=variant;item.pass=null;
                item.field=back?field:null;item.back=null;
                item.mat.mainPass.depthWrite=false;
                item.mat.mainPass.baseColor=new vec4(1,1,1,1);
                item.mat.mainPass.blendMode=BlendMode.Normal;
                texture(doc,item.tex,item);
                if(item.field)texture(doc,item.field,item,'fieldTex');
            }
            if(back&&item.back!==back){item.mat.mainPass.backTex=back;item.back=back}
            if(n.raw.shader)panelShader(world,item,n,data,buffer?.maps,display?.backdrop(),swap);
            else illumination(doc,item,buffer,data.mask,swap,data.normal);
            if(n.fx?.graph&&(!textures[item.tex]?.asset||item.field&&!textures[item.field]?.asset)){
                // Never flash the white placeholder while an atlas decodes.
                item.visual.enabled=false;item.visible=false;
                continue;
            }
            if(item.order!==drawOrder(n)){item.order=drawOrder(n);item.visual.setRenderOrder(item.order)}
            if(!n.tilemap||item.culled||item.visible!==true){
                item.visual.enabled=true;item.visible=true;item.culled=false;
            }
            if(n.tilemap&&item.data===data)continue;
            if(n.tilemap)item.data=data;
            const b=item.builder;
            const topology=!!n.tilemap||b.getIndicesCount()!==data.indices.length;
            if(topology&&b.getIndicesCount())b.eraseIndices(0,b.getIndicesCount());
            if(b.getVerticesCount())b.eraseVertices(0,b.getVerticesCount());
            b.appendVerticesInterleaved(data.vertices);
            if(topology)b.appendIndices(data.indices);
            if(topology&&!b.isValid())throw Error('Invalid batch geometry on '+n.name);
            b.updateMesh();
            if(topology)item.visual.mesh=b.getMesh();
        }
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
        if(n.label){
            const label=child(obj,'Label');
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
        if(changed(l,0,enabled))e.obj.enabled=enabled;
        if(!enabled)return;
        if(l[1]!==p.x||l[2]!==p.y||l[3]!==p.z){t.setLocalPosition(xyz(p));l[1]=p.x;l[2]=p.y;l[3]=p.z}
        if(l[4]!==r.x||l[5]!==r.y||l[6]!==r.z||l[7]!==r.w){t.setLocalRotation(rot(r));l[4]=r.x;l[5]=r.y;l[6]=r.z;l[7]=r.w}
        const sx=s.x,sy=s.y;
        // SpriteRenderer flips affect rendered pixels alone. Keep attached
        // objects, colliders and the bone hierarchy in the authored space.
        if(e.sprite&&(l[20]!==n.flipX||l[21]!==n.flipY)){
            e.sprite.getTransform().setLocalScale(new vec3(n.flipX?-1:1,n.flipY?-1:1,1));
            l[20]=n.flipX;l[21]=n.flipY;
        }
        if(l[8]!==sx||l[9]!==sy||l[10]!==s.z){t.setLocalScale(new vec3(sx,sy,s.z));l[8]=sx;l[9]=sy;l[10]=s.z}
        const visible=n.visible&&n.sprite!==null&&!n.culled;
        const vis=changed(l,11,visible);
        const order=changed(l,18,drawOrder(n));
        const reflect=!!(e.sprite&&n.skin&&(n.flipX||n.flipY));
        if(n.skin&&(e.rig!==n.skin||e.reflect!==reflect)){
            if(!e.skin)e.skin=e.obj.createComponent('Component.Skin');
            e.rig=n.skin;e.reflect=reflect;
            if(reflect&&!e.proxy)e.proxy=[];
            for(let i=0;i<n.skin.bones.length;i++){
                const bone=ensure(state,state.map[n.skin.bones[i]]);
                if(!bone)throw Error('Missing bone '+i+' in '+n.name);
                if(reflect&&!e.proxy[i])e.proxy[i]=child(e.sprite,'Reflected joint '+i);
                e.skin.setSkinBone('Joint'+i,reflect?e.proxy[i]:bone.obj);
            }
        }else if(!n.skin&&e.rig){
            // RenderMeshVisual has no clearSkin operation. Drop the bound
            // visual only for a transition from a rig to a static frame.
            e.rig=null;e.reflect=false;
            const item=e.visuals[0];
            item.visual.destroy();
            item.visual=e.sprite.createComponent('Component.RenderMeshVisual');
            item.skin=item.mesh=item.variant=item.slice=undefined;
            item.visual.enabled=visible;
            item.visual.setRenderOrder(drawOrder(n));
        }
        const draws=n.drawMesh?state.meshes.draws(n):null;
        const required=draws?draws.length:n.line?1:0;
        while(e.visuals.length<required)e.visuals.push({materials:Object.create(null),
            visual:e.obj.createComponent('Component.RenderMeshVisual'),last:[]});
        for(let i=0;i<e.visuals.length;i++){
            const item=e.visuals[i],draw=draws?.[i],part=draws?draw?.part:n.parts[i];
            if(!part||!draw&&!part.mesh&&!part.slice&&!n.line){item.visual.enabled=false;continue}
            applySurface(state,item,part,!!n.line||!!draw?.mesh.colors.length,!!(n.sprite&&n.sprite.joints&&!n.skin),n.stencil?null:lightPass?.buffer(n),n.sprite?.mask,!!n.stencil,n);
            if(draw){
                if(visible)editableSurface(state,item,draw);
                item.visual.enabled=visible;
                if(order||item.drawPass!==i){
                    item.visual.setRenderOrder(drawOrder(n)+(part.pass||0));item.drawPass=i;
                }
            }
            if(state.spriteMasks)stencil(item,n);
            if(n.line){
                if(order)item.visual.setRenderOrder(drawOrder(n));
                const on=visible&&lineSurface(state,item,n,part,back);
                if(changed(item.last,8,on))item.visual.enabled=on;
                continue;
            }
            if(n.morph&&visible&&state.morphs)morphSurface(state,n,item,part);
            if(n.skin&&(item.skin!==e.skin||item.skinMesh!==part.mesh)){
                item.visual.setSkin(e.skin);item.skin=e.skin;item.skinMesh=part.mesh;
            }
            if(order)item.visual.setRenderOrder(drawOrder(n)+(part.pass||0));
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
            }else if(n.stencil){
                const ready=!!textures[part.texture]?.asset&&!!n.stencilWrite;
                if(changed(item.last,8,visible&&ready))item.visual.enabled=visible&&ready;
            }else if(vis)item.visual.enabled=visible;
            const tint=part.displayColor||part.color;
            if(colorChanged(item.last,tint))item.pass.baseColor=item.alpha||item.overlay?rgba(tint):new vec4(tint.r,tint.g,tint.b,1);
        }
        if(e.text){
            const ink=n.label.displayColor||n.label.color;
            if(changed(l,15,n.visible&&ink.a>0))e.text.enabled=n.visible&&ink.a>0;
            if(e.factor&&n.ui){
                if(order)e.text.setRenderOrder(drawOrder(n)+1);
                const font=Math.max(1e-6,n.label.size*43.886/32);
                if(font!==e.factor){
                    e.factor=font;e.text.getSceneObject().getTransform().setLocalScale(new vec3(font,font,font));l[16]=null;
                }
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
    function sync(state){
        if(display)display.update(state);
        if(state.visibility)state.visibility.prepare();
        if(state.sorting)state.sorting.update();
        if(state.spriteMasks)state.spriteMasks.prepare();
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
        for(const n of state.hidden)if(entries[n.id])update(entries[n.id],n,false,state.doc,state,null);
        state.hidden.clear();
        let back=null,reflections=null,axisX=null,axisY=null;
        for(const n of state.visible){
            if(state.visibility&&!state.visibility.required(n)){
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
            if(e.reflect)(reflections||(reflections=[])).push(e);
            if(n.tilemap&&n.kind==='Tilemaps.TilemapRenderer'){
                const m=n.tilemap;
                const tileView=state.visibility?.revision,tilePose=state.world(n);
                if(e.tileView!==tileView||e.tilePose!==tilePose||m.dirty.size||e.buffer!==lightPass?.buffer(n)||e.tileRev!==m.revision||e.tileVisible!==n.visible||e.tileOrder!==drawOrder(n)||n.raw.shader){
                    batches(e,state.doc,n,n.visible?state.tiles.geometry(m,id=>vertices(state.doc,id,null,true)):null,state.visibility);
                    e.tileView=tileView;e.tilePose=tilePose;
                    e.tileRev=m.revision;e.tileVisible=n.visible;e.tileOrder=drawOrder(n);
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
                batches(e,state.doc,n,n.visible&&n.fx.items.length?state.particles.geometry(n,axisX,axisY):null);
            }
        }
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
        if(topic==='polyspecs.recenter'){placementFrames=1;return}
        if(extension)extension(topic,payload,receive,entries);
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
    function mount(doc,program) {
        // A new snapshot replaces objects without recentering an anchored board.
        const preserve=stage&&!isNull(stage)&&world&&world.doc.name===doc.name;
        const previous=preserve&&stage.getTransform();
        const oldPosition=previous&&previous.getWorldPosition(),oldRotation=previous&&previous.getWorldRotation();
        if(world&&world.ui)world.ui.close();
        if(world?.video)world.video.close();
        if(world?.physics?.world3D)world.physics.world3D.close();
        if(comfort){comfort.close();comfort=null}
        if(stage&&!isNull(stage))stage.destroy();
        entries=Object.create(null);meshes=Object.create(null);textures=Object.create(null);
        display=lightPass=null;
        stage=child(null,'PolySpecs • '+doc.name);
        if(doc.spriteMasks&&Camera.depthStencilRenderTargetSupported()){
            const stencil=camera.depthStencilRenderTarget||Camera.createDepthStencilRenderTarget();
            stencil.stencilClearOption=StencilClearOption.CustomValue;
            stencil.clearStencilValue=0;
            camera.depthStencilRenderTarget=stencil;
        }
        root=child(stage,'Unity world');
        if(preserve){
            stage.getTransform().setWorldPosition(oldPosition);
            stage.getTransform().setWorldRotation(oldRotation);
        }else placementFrames=4;
        placement(doc);
        panelShader=doc.panelShaders&&typeof polyPanelPass==='function'?polyPanelPass(M,white,texture):null;
        if(doc.hasDisplay&&typeof polyDisplay==='function')display=polyDisplay(M,stage,root,camera,child,xyz,rot,log,texture,white);
        if(doc.comfort&&typeof polyComfortVisual==='function')comfort=polyComfortVisual(camera,child,white);
        if(doc.light2D&&typeof polyLightPass==='function')lightPass=polyLightPass(M,root,camera,child,xyz,rot,geometry,texture,log);
        const fill=child(stage,'Studio fill').createComponent('Component.LightSource');
        fill.lightType=LightType.Ambient;fill.intensity=.56;fill.color=new vec3(.96,.98,1);
        world=polyScene(doc,program,{layoutOnly,bytes:s=>Base64.decode(s),log,sync,destroy,audio,upload,send,placement,haptic,rumble:pad?.rumble,
            shadowMesh:id=>vertices(doc,id,null,true),videoControl:id=>tracks[id]?.control,keyboard:typeof polyKeyboard==='function'?polyKeyboard:null,store:global.persistentStorageSystem.store,restart:()=>{reset=true}},native);
        if(layoutOnly){
            log(doc.name+' | Layout only. Choose Run Simulator to load the native 3D physics library.');
            failed=false;return world;
        }
        const generated=world.nodes.length-(world.scenes?.initial.length??doc.nodes.length);
        log(doc.name+' ready | '+doc.nodes.length+' objects | '+Object.keys(meshes).length+' meshes | '+program.length+
            ' methods | '+(native?'NDK':'portable')+(world.physics?.world3D?' | PhysX 4.1.2':'')+(generated?' | '+generated+' runtime objects':''));
        failed=false;return world;
    }
    function submit(data){
        if(!world||layoutOnly)return;
        if(display?.active()){
            data=display.pointer(data);
            if(!data.cancel){
                const view=world.component(world.map[world.doc.camera],'Camera');
                const r=world.call('Camera','ViewportPointToRay',view,[v(data.x,data.y,0)]);
                data.ray=ar(r.origin).concat(ar(r.direction));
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
        else world.pointer(data.x,data.y,data.held,data.id);
    }
    function surface(hit){
        if(bridge)bridge.surface(hit);
        else if(world&&world.spatial)world.spatial.surface(hit);
    }
    const tracking=handAssets?polyTracking(M,handAssets,scene,camera,()=>display?.active()?stage.getTransform():root&&root.getTransform(),submit,surface,log):null;
    function point(pos,pressed){
        lastPoint=pos;
        const x=pos.x,y=1-pos.y;
        let id=0,ray=null;
        if(world) {
            const screen=new vec2(pos.x,pos.y);
            const matrix=(display?.active()?stage:root).getTransform().getInvertedWorldTransform();
            const origin=un(matrix.multiplyPoint(camera.getTransform().getWorldPosition()));
            const end=un(matrix.multiplyPoint(camera.screenSpaceToWorldSpace(screen,100)));
            const direction=unit(sub(end,origin));
            ray=ar(origin).concat(ar(direction));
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
    event('OnPauseEvent',()=>{if(pad)pad.pause(true);if(tracking)tracking.pause();if(world)world.pause(true)});
    event('OnResumeEvent',()=>{if(pad)pad.pause(false);if(world)world.pause(false)});
    event('OnDestroyEvent',()=>{
        disposed=true;if(pad)pad.close();if(comfort)comfort.close();if(tracking)tracking.close();if(bridge)bridge.close();
        if(world&&world.ui)world.ui.close();
        if(world?.video)world.video.close();
        if(world?.physics?.world3D)world.physics.world3D.close();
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
            if(layoutOnly){
                if(world)sync(world);
                return;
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
                // Local export extensions can replay a test through the same
                // physical pointer projection as tracked hands, after tracking.
                if(pad)pad.tick(world.actions);
                if(extension&&extension.beforeTick)extension.beforeTick(world,submit,entries);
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
        if(config.data?.world3D?.required&&!native?.openPhysics3D){
            const editor=global.deviceInfoSystem?.isEditor();
            const banner=child(script.getSceneObject(),'PolySpecs physics status');
            banner.getTransform().setLocalPosition(new vec3(0,12.8,-50));
            const message=banner.createComponent('Component.Text');
            message.size=31;message.twoSided=true;message.depthTest=false;message.setRenderOrder(1000001);
            message.horizontalAlignment=HorizontalAlignment.Center;message.verticalAlignment=VerticalAlignment.Center;
            if(!editor){
                message.text='Native physics unavailable';
                log('FAULT PhysX module missing. Check the SPECS native libraries.');
                failed=true;return;
            }
            // The ordinary editor panel deliberately leaves NDK assets empty.
            // Show authoring geometry without advancing scripts or pretending
            // the portable contact solver can enforce a required constraint.
            layoutOnly=true;
            message.text='Layout only   /   Run Simulator for physics';
        }
        if(config.live)bridge=polyLive(config,mount,log,send);
        else mount(config.data,config.program);
        global.PolySpecs={receive,submit,surface,setController:(side,state)=>world?.actions?.setController(side,state),
            setMouse:state=>world?.actions?.setMouse(state),setGaze:pose=>world?.actions?.setGaze(pose),
            setGamepad:state=>world?.actions?.setGamepad(state),setKeys:names=>world?.actions?.setKeys(names),recenter:()=>{placementFrames=1},object};
    }
    if(library)library.load().then(module=>{
        if(module.version===1)native=module;
        start();
    },err=>{
        if(!config.data?.world3D?.required)log('NDK unavailable, using JS. '+err);
        start();
    });
    else start();
}
