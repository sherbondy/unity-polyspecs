// ScriptableRenderContext.Cull owns visibility and light assignment for a
// camera. Retain the scalar data, driven by Unity-space transforms, until the
// last graph pass finishes. Never ask the viewer camera for tracking pixels.
function polyCullingResults(M,S){
    const {v,v2,q,copy,color,add,sub,dot,scale,rotate,len,unit,rad,clamp}=M;
    const cfg=S.doc.cullingResults,format='Unity.Collections.NativeArray`1';
    const matrix=(name,x,...args)=>S.values.call('Matrix4x4',name,x,args);
    const world=n=>S.call('Transform','get_localToWorldMatrix',n.components.Transform,[]);
    const id=x=>x?S.entityId(x):S.zero('EntityId');
    const F=Math.fround;
    function radiance(l){
        const settings=S.doc.forward||{},graphics=S.host?.graphics;
        const temperature=graphics?.lightsUseColorTemperature??(settings.useTemperature!==false);
        const tint=temperature&&l.useTemperature&&settings.temperatures?
            M.temperature(settings.temperatures,Math.min(20000,l.temperature)):null;
        const physical=graphics?.lightsUseLinearIntensity??!!settings.linearIntensity;
        const gamma=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
        const linear=settings.linear??S.doc.targets?.linear;
        const channel=c=>F((tint?.[c]??1)*(linear?
            physical?gamma(l.color[c])*l.intensity:gamma(l.color[c]*l.intensity):l.color[c]*l.intensity));
        return color(channel('r'),channel('g'),channel('b'),F(l.color.a*l.intensity));
    }
    function bounds(a){
        const p=a.center,e=a.extents;
        return {$type:'Bounds',center:copy(p),extents:copy(e)};
    }
    // The culler only needs the center and half axes internally. C# can
    // also read size/min/max, change them, or copy a Bounds out of a probe.
    function publicBounds(a){
        return a?S.values.box(a.center,scale(a.extents,2)):S.values.box(v(),v());
    }
    function overlaps(a,b){
        const d=sub(a.center,b.center),e=add(a.extents,b.extents);
        return Math.abs(d.x)<=e.x&&Math.abs(d.y)<=e.y&&Math.abs(d.z)<=e.z;
    }
    const spread=(u,e)=>Math.abs(u.x)*e.x+Math.abs(u.y)*e.y+Math.abs(u.z)*e.z;
    function boxIn(box,planes){
        for(const p of planes)if(dot(box.center,p.normal)+p.distance+spread(p.normal,box.extents)<0)return false;
        return true;
    }
    function intersects(entry,box,strict=false){
        if(entry.directional)return true;
        const d=sub(box.center,entry.origin),e=box.extents;
        const x=Math.max(0,Math.abs(d.x)-e.x),y=Math.max(0,Math.abs(d.y)-e.y),z=Math.max(0,Math.abs(d.z)-e.z);
        const separation=x*x+y*y+z*z,limit=entry.range*entry.range;
        if(strict?F(separation)>=F(limit):separation>limit)return false;
        if(!entry.spot)return true;
        const depth=dot(entry.axis,d),h=spread(entry.axis,e);
        if(depth+h<0||depth-h>entry.range)return false;
        const side=sub(d,scale(entry.axis,depth)),radius=len(side);
        if(radius<1e-7)return true;
        const tangent=sub(scale(side,1/radius),scale(entry.axis,entry.slope));
        return dot(tangent,d)<=spread(tangent,e);
    }
    // Project the point light's bound or the spot's base and apex. Clip
    // edges at the near plane before division, including cones whose apex
    // is behind the camera. The resulting rectangle is in viewport units.
    function screen(camera,entry){
        const {view,projection,near,far}=camera;
        const full={rect:{$type:'Rect',x:0,y:0,width:1,height:1},flags:0};
        if(entry.directional)return full;
        const points=[],edges=[];
        const vertex=p=>points.push(matrix('MultiplyPoint3x4',view,p));
        const {origin,range,axis}=entry;
        if(entry.spot){
            vertex(origin);
            const end=add(origin,scale(axis,range)),size=entry.slope*range;
            const right=scale(rotate(entry.pose.q,v(1,0,0)),size),up=scale(rotate(entry.pose.q,v(0,1,0)),size);
            for(let k=0;k<4;k++){
                vertex(add(add(end,scale(right,k&1?1:-1)),scale(up,k&2?1:-1)));
                edges.push([0,k+1],[k+1,(k^1)+1],[k+1,(k^2)+1]);
            }
        }else{
            for(let k=0;k<8;k++){
                vertex(add(origin,v(k&1?range:-range,k&2?range:-range,k&4?range:-range)));
                for(const bit of [1,2,4])if(k&bit)edges.push([k,k^bit]);
            }
        }
        let left=1,right=0,bottom=1,top=0,flags=full.flags;
        function include(p){
            const w=projection.m30*p.x+projection.m31*p.y+projection.m32*p.z+projection.m33;
            if(w<=0)return;
            const x=.5+.5*(projection.m00*p.x+projection.m01*p.y+projection.m02*p.z+projection.m03)/w;
            const y=.5+.5*(projection.m10*p.x+projection.m11*p.y+projection.m12*p.z+projection.m13)/w;
            left=Math.min(x,left);right=Math.max(x,right);bottom=Math.min(y,bottom);top=Math.max(y,top);
        }
        for(const p of points){
            if(-p.z<near)flags|=1;
            else include(p);
            if(-p.z>far)flags|=2;
        }
        if(flags&1)for(const [i,j] of edges){
            const a=points[i],b=points[j];
            if((-a.z<near)!==(-b.z<near))include(add(a,scale(sub(b,a),(-near-a.z)/(b.z-a.z))));
        }
        const x=clamp(left),y=clamp(bottom);
        return {flags,rect:{$type:'Rect',x:F(x),y:F(y),width:F(Math.max(0,clamp(right)-x)),height:F(Math.max(0,clamp(top)-y))}};
    }
    const typeOrder=[1,0,2,3,4,5,6,7];
    function lamp(n){
        const l=n.light,pose=S.world(n),kind=S.call('Light','get_type',n.components.Light,[]);
        const directional=kind===1,spot=kind===0||kind===5;
        let origin=pose.p,range=l.range;
        const axis=rotate(pose.q,v(0,0,1)),slope=spot?Math.tan(l.angle*.5*rad):0;
        if(kind===3||kind===4)range=S.call('Light','get_dilatedRange',n.components.Light,[]);
        const entry={n,l,kind,pose,origin,range,axis,slope,directional,spot,force:!!l.forceVisible};
        if(l.useBoundingSphereOverride&&l.boundingSphereOverride){
            const value=l.boundingSphereOverride;
            entry.bound={center:v(value[0],value[1],value[2]),radius:value[3]};
        }
        return entry;
    }
    function lampIn(entry,planes,stretch=1){
        if(entry.directional)return true;
        const {origin,axis,range,bound}=entry;
        let center=bound?.center||origin,radius=(bound?.radius??range)*stretch;
        if(!bound&&entry.spot){
            const angle=entry.l.angle*.5*rad;
            const offset=radius*(angle<Math.PI/4 ? .5/Math.cos(angle) : Math.cos(angle));
            center=add(origin,scale(axis,offset));
            radius=angle<Math.PI/4?offset:radius*Math.sin(angle);
        }
        // Use the player's float comparison at tangency. A touching light
        // can still contribute vertex lighting outside the visible volume.
        for(const plane of planes)if(F(F(dot(plane.normal,center))+plane.distance)<=-F(radius))return false;
        return true;
    }
    function lightRecord(entry,camera){
        const {n,l,kind}=entry;
        const {flags,rect}=entry.window||screen(camera,entry);
        return {$type:'Rendering.VisibleLight',$struct:true,
            m_EntityId:id(n.components.Light),m_LightType:kind,m_Flags:flags,m_ScreenRect:rect,
            m_FinalColor:radiance(l),m_LocalToWorldMatrix:world(n),m_Range:l.range,
            m_InnerSpotAngle:l.inner,m_SpotAngle:l.angle,m_AreaSize:v2(...(l.areaSize||[1,1])),m_ShapeRadius:l.shapeRadius};
    }
    function probeRecord(entry){
        const {n,h,box,texture}=entry;
        return {$type:'Rendering.VisibleReflectionProbe',$struct:true,
            m_EntityId:id(n.components.ReflectionProbe),m_TextureId:id(texture),
            m_HdrData:S.probes.call('get_textureHDRDecodeValues',n,[]),
            m_Center:copy(h.center),m_Bounds:publicBounds(box),m_Importance:h.importance,
            m_BoxProjection:+!!h.boxProjection,m_BlendDistance:h.blendDistance,m_LocalToWorldMatrix:world(n)};
    }
    function probeList(p,planes){
        const list=[];
        if(!(p.cullingOptions&8)||!S.probes)return list;
        for(const n of S.probes.all){
            const h=n.reflection;
            if(!h||n.prefab||n.dead||!n.components.ReflectionProbe.$enabled||!S.active(n))continue;
            const texture=S.probes.current(h);
            if(!texture&&(p.cullingOptions&128))continue;
            const box=S.probes.bounds(n),e=box.extents;
            list.push({n,h,texture,box,volume:e.x*e.y*e.z,visible:boxIn(box,planes)});
        }
        const order=p.reflectionProbeSortingCriteria;
        if(order)list.sort((a,b)=>(order!==2&&b.h.importance-a.h.importance)||
            (order===1?0:order===4?b.volume-a.volume:a.volume-b.volume));
        return list;
    }
    function lightsFor(p,planes,camera){
        const found=[],off=[];
        if(!(p.cullingOptions&4)||!p.maximumVisibleLights)return [found,off];
        const sun=S.harmonics?.explicitSun?.$node;
        for(const n of S.lamps||[]){
            const l=n.light;
            if(!l?.enabled||n.dead||n.prefab||l.intensity<=0||!S.active(n)||!(l.mask&p.cullingMask)||
                l.bakingOutput?.isBaked&&l.bakingOutput.lightmapBakeType===2)continue;
            const e=lamp(n);
            if(!lampIn(e,planes)){
                if(lampIn(e,planes,2))off.push(e);
                continue;
            }
            e.window=screen(camera,e);
            if(!e.window.rect.width||!e.window.rect.height){
                off.push(e);
                continue;
            }
            const delta=sub(e.origin,p.origin);
            e.weight=e.directional?l.intensity:l.intensity*e.range/Math.max(.0001,dot(delta,delta));
            e.priority=e.directional?3:e.force?2:l.renderMode===1?1:0;
            e.sun=+(n===sun);
            found.push(e);
        }
        // Native tie order is unstable across player launches. Keep scene
        // order for ties after the priority and light-type groups.
        if(p.maximumVisibleLights>0&&found.length>p.maximumVisibleLights){
            found.sort((a,b)=>b.sun-a.sun||b.priority-a.priority||b.weight-a.weight);
            found.length=p.maximumVisibleLights;
        }
        found.sort((a,b)=>typeOrder[a.kind]-typeOrder[b.kind]||b.sun-a.sun);
        off.sort((a,b)=>typeOrder[a.kind]-typeOrder[b.kind]);
        return [found,off];
    }
    function borrowed(frame,records,stride){
        const value=S.buffers.borrow(records,stride);
        (frame.allocations||(frame.allocations=[])).push(value.block);
        return value;
    }
    function indexData(entries,renderers,hit,sort){
        const map=entries.map((_,i)=>i),uses=[];
        for(const r of renderers){
            const row=[];
            for(let i=0;i<entries.length;i++)if(hit(entries[i],r))row.push(i);
            if(sort&&row.length>1)sort(entries,row,r.box.center);
            for(const i of row)uses.push(i);
        }
        return {map,uses};
    }
    function sortLights(entries,row,center){
        // CullingResults enumerates lights per renderer. The camera's
        // visible-light array is only the dictionary for those indices.
        const ranked=row.map(i=>{
            const {origin,directional,range,l}=entries[i],c=l.color;
            const delta=sub(origin,center);
            const intensity=l.intensity*(.299*c.r+.587*c.g+.114*c.b);
            const brightness=directional?intensity:intensity/(1+25*dot(delta,delta)/Math.max(1e-8,range*range));
            const mode=l.renderMode===1?1:l.renderMode===2?-1:0;
            return {i,mode,brightness,directional};
        });
        ranked.sort((a,b)=>b.mode-a.mode||b.directional-a.directional||b.brightness-a.brightness||a.i-b.i);
        for(let i=0;i<ranked.length;i++)row[i]=ranked[i].i;
    }
    function upload(data,target){
        if(!target)throw S.exception('A destination buffer is required','System.ArgumentNullException');
        const b=S.compute.storage.requireBuffer(target);
        // Both overloads write packed 32-bit light indices, followed by
        // packed reflection probe indices. A spare tail remains untouched.
        const end=(data.light.uses.length+data.probe.uses.length)*4;
        if(b.data.byteLength<end)throw S.exception('The index buffer is too small','System.ArgumentException');
        const view=new DataView(b.data.buffer,b.data.byteOffset,b.data.byteLength);
        let offset=0;
        for(const table of [data.light,data.probe])for(const i of table.uses){
            view.setInt32(offset,table.map[i],true);
            offset+=4;
        }
        if(end)b.owner?.commit(0,end);
    }
    const combined=(a,b)=>matrix('op_Multiply',null,a,b);
    const xyz=['x','y','z'];
    function enclosing(a,b){
        if(!a)return bounds(b);
        for(const k of xyz){
            const min=Math.min(a.center[k]-a.extents[k],b.center[k]-b.extents[k]);
            const max=Math.max(a.center[k]+a.extents[k],b.center[k]+b.extents[k]);
            a.center[k]=(min+max)*.5;
            a.extents[k]=(max-min)*.5;
        }
        return a;
    }
    function collectShadows(p,planes,lights,renderers,camera){
        if(!(p.cullingOptions&64)||p.shadowDistance<=0)return;
        const far=Math.min(camera.far,p.shadowDistance);
        const sources=renderers.filter(r=>((r.node.renderFlags||r.node.raw?.renderFlags)?.[0]??1)!==0);
        const volume={origin:copy(p.origin),forward:copy(p.forward),near:camera.near,far,planes:planes.map(copy),
            view:copy(camera.view),projection:copy(camera.projection),conservative:!!p.conservativeEnclosingSphere,
            iterations:p.numIterationsEnclosingSphere,shadowOffset:p.shadowNearPlaneOffset||0};
        const receivers=planes.slice();
        receivers.push({normal:scale(volume.forward,-1),distance:dot(volume.origin,volume.forward)+far});
        for(const e of lights){
            const l=e.l;
            if(!l.shadows||!lampIn(e,receivers))continue;
            // A caster can sit outside the camera, including behind the
            // near plane. Keep it when it projects onto the receiver volume.
            const hull=silhouette(volume,e.axis,camera.near,far,e.directional?null:e.origin);
            let box=null;
            for(const r of sources){
                if(!(l.mask&r.mask)||!boxIn(r.box,hull)||!intersects(e,r.box,true))continue;
                box=enclosing(box,r.box);
            }
            if(box)e.shadow={box,volume,origin:copy(e.origin),q:copy(e.pose.q),near:l.shadowNearPlane,
                angle:l.angle,range:e.range};
        }
    }
    function splitData(planes,cullingMatrix,near,sphere=q(0,0,0,-Infinity)){
        return {$type:'Rendering.ShadowSplitData',$struct:true,planes,m_CullingPlaneCount:planes.length,
            m_CullingSphere:sphere,m_CullingMatrix:cullingMatrix,m_CullingNearPlane:near,
            m_ShadowCascadeBlendCullingFactor:0};
    }
    function viewFrame(x,y,z,origin){
        const m=matrix('get_identity',null);
        for(const [i,row] of [x,y,z].entries()){
            for(let j=0;j<3;j++)m['m'+i+j]=F(row[xyz[j]]);
            m['m'+i+3]=F(-dot(row,origin));
        }
        return m;
    }
    function punctual(shadow,face,bias){
        const {origin,q:rotation,angle,near,range}=shadow;
        let view,fov,far;
        if(face===undefined){
            view=viewFrame(rotate(rotation,v(1)),rotate(rotation,v(0,1)),rotate(rotation,v(0,0,-1)),origin);
            fov=angle;far=range;
        }else{
            if(!Number.isInteger(face)||face<0||face>5)return;
            // Cubemap faces have a fixed world-space orientation, even on a
            // rotated point light. Its draw view and split clip matrix use
            // different Y and depth conventions.
            const side=face>>1,sign=face&1?-1:1;
            const z=side===0?v(-sign):side===1?v(0,-sign):v(0,0,-sign);
            const y=side===1?v(0,0,sign):v(0,-1);
            view=viewFrame(M.cross(y,z),y,z,origin);
            fov=90+bias;far=range*1.01;
        }
        if(!(far>near&&fov>0&&fov<180))return;
        const projection=matrix('Perspective',null,fov,1,near,far);
        const clip=combined(projection,view);
        const planes=S.cameras.geometry('CalculateFrustumPlanes',[clip]);
        if(face!==undefined)for(let j=0;j<4;j++){
            clip['m1'+j]*=-1;
            clip['m2'+j]*=-1;
        }
        return [view,projection,splitData(planes,clip,near)];
    }
    // Extrude the clipped frustum back along the light. Faces pointing
    // away from the source remain. Edges between the two sets of faces
    // each contribute a plane containing that edge and the light vector.
    const edges=[[4,1],[4,3],[4,0],[4,2],[5,1],[5,3],[5,0],[5,2],[1,3],[1,2],[0,3],[0,2]];
    function silhouette(volume,direction,near,far,source=null){
        const {origin,forward,view,projection:m}=volume;
        const clip=combined(m,view);
        const faces=S.cameras.geometry('CalculateFrustumPlanes',[clip]);
        const d=dot(origin,forward);
        faces[4]={$type:'Plane',normal:forward,distance:F(-d-near)};
        faces[5]={$type:'Plane',normal:scale(forward,-1),distance:F(d+far)};
        // For a finite source the separating plane through each silhouette
        // edge must pass through the light, not run parallel to a fixed ray.
        const side=faces.map(p=>source?-(dot(p.normal,source)+p.distance):dot(p.normal,direction));
        const retained=faces.filter((p,i)=>side[i]<0);
        for(const [a,b] of edges){
            if((side[a]<0)===(side[b]<0))continue;
            const x=Math.abs(side[b]),y=Math.abs(side[a]),p=faces[a],q=faces[b];
            const normal=add(scale(p.normal,x),scale(q.normal,y)),length=len(normal);
            if(length<1e-6)continue;
            retained.push({$type:'Plane',normal:scale(normal,1/length),distance:F((x*p.distance+y*q.distance)/length)});
        }
        return retained;
    }
    function directionalFrame(shadow,sphere,lo,count,resolution,nearOffset){
        const {volume,q:rotation}=shadow;
        const x=rotate(rotation,v(1)),y=rotate(rotation,v(0,1)),axis=rotate(rotation,v(0,0,1));
        const {center,radius}=sphere;
        const edge=radius*(count>1?1+10/resolution:1);
        const step=2*edge/resolution;
        if(!(step>0))return;
        const view=viewFrame(x,y,scale(axis,-1),center);
        // Keep a split stable as the camera moves by fractions of a texel.
        view.m03=F(Math.trunc(view.m03/step)*step);
        view.m13=F(Math.trunc(view.m13/step)*step);
        view.m23=F(view.m23-1.2*radius);
        const projection=matrix('Ortho',null,-edge,edge,-edge,edge,.1*radius-10*nearOffset,2.3*radius);
        const depth=dot(volume.forward,sub(center,volume.origin));
        const near=2*volume.near+volume.shadowOffset-lo;
        const far=Math.min(volume.far,depth+radius);
        const planes=silhouette(volume,axis,near,far);
        const clip=combined(projection,view);
        const range=q(center.x,center.y,center.z,radius);
        return [view,projection,splitData(planes,clip,F(lo),range)];
    }
    function directional(shadow,index,count,ratios,resolution,nearOffset){
        if(!Number.isInteger(count)||count<1||count>4||!Number.isInteger(index)||index<0||index>=count||
            !Number.isInteger(resolution)||resolution<=0||!Number.isFinite(nearOffset))return;
        const {volume}=shadow,{view,origin,forward,near,far,projection:m}=volume;
        if(!(far>near)||!m.m00||!m.m11)return;
        const ortho=m.m33!==0;
        const w=Math.abs(1/m.m00),h=Math.abs(1/m.m11);
        const radial=w*w+h*h;
        let extent=far;
        if(!volume.conservative){
            // The default player split places its far corner inside the
            // shadow distance. Solve t*(t+1+a)=a*diagonal^2 for t >= 0.
            const slope2=ortho?radial/(far*far):radial;
            const a=1/(.2+(ortho?0:1.6*Math.atan(h)/Math.PI)),b=1+a;
            const t=2*a*slope2/(b+Math.sqrt(b*b+4*a*slope2));
            extent=near+(far-near)/(1+t);
        }
        const start=index===0?0:ratios[xyz[index-1]];
        const end=index+1===count?1:ratios[xyz[index]];
        if(!(start>=0&&end>start&&end<=1))return;
        const lo=near+(extent-near)*start,hi=near+(extent-near)*end;
        const depth=ortho?(lo+hi)*.5:Math.min(hi,(lo+hi)*.5*(1+radial));
        const radius=Math.sqrt((hi-depth)*(hi-depth)+(ortho?radial:hi*hi*radial));
        const center=add(origin,scale(forward,depth));
        // Moving the culling plane also increases the depth that the
        // split ratios cover. The projection still fits the camera slice.
        const fraction=start*(extent-near)/(far-near);
        const plane=lo-volume.shadowOffset*(1-fraction);
        return directionalFrame(shadow,{center,radius},plane,count,resolution,nearOffset);
    }
    function shadowMatrices(name,data,args){
        const [i,face,bias]=args,e=data.lights[i];
        let result;
        if(e?.shadow){
            if(name==='ComputeDirectionalShadowMatricesAndCullingPrimitives'&&e.directional)
                result=directional(e.shadow,args[1],args[2],args[3],args[4],args[5]);
            if(name==='ComputeSpotShadowMatricesAndCullingPrimitives'&&e.spot)
                result=punctual(e.shadow);
            if(name==='ComputePointShadowMatricesAndCullingPrimitives'&&e.kind===2)
                result=punctual(e.shadow,face,bias);
        }
        const offset=args.length-3;
        for(let j=0;j<3;j++)S.write(args[j+offset],result?.[j]??
            (j===2?splitData([],matrix('get_zero',null),0,q(0,0,0,0)):matrix('get_zero',null)));
        return +!!result;
    }
    function snapshot(p,planes,visible,frame){
        const n=p.camera,read=k=>S.cameras.call('get_'+k,n,[]);
        const camera={view:read('worldToCameraMatrix'),projection:read('projectionMatrix'),
            near:n.projection.near,far:n.projection.far};
        const renderers=[],received=[];
        S.readSpace(()=>{
            for(const node of S.visible){
                if(!node.visible||node.forceRenderingOff||!node.kind||node.dead||node.prefab||
                    node.ui||!S.active(node)||!S.hasRenderer(node)||!(p.cullingMask&(1<<node.layer)))continue;
                const r={node,box:bounds(S.rendererBounds(node)),mask:1<<node.layer};
                renderers.push(r);
                if(visible.has(node)&&!(p.cullingOptions&32))received.push(r);
            }
        });
        const [lights,off]=lightsFor(p,planes,camera),probes=probeList(p,planes);
        collectShadows(p,planes,lights,renderers,camera);
        const records={frame,lights,renderers,
            visibleLights:borrowed(frame,lights.map(x=>lightRecord(x,camera)),cfg.lightStride),
            visibleOffscreenVertexLights:borrowed(frame,off.map(x=>lightRecord(x,camera)),cfg.lightStride),
            visibleReflectionProbes:borrowed(frame,probes.filter(x=>x.visible).map(probeRecord),cfg.probeStride),
            light:indexData(lights.concat(off),received,(e,r)=>e.l.mask&r.mask&&intersects(e,r.box),sortLights),
            probe:indexData(probes,received,(e,r)=>overlaps(e.box,r.box))};
        return records;
    }
    function close(frame){
        frame.finished=true;
        for(const block of frame.allocations||[]){
            block.live=false;block.data=[];
        }
    }
    function remap(indices,values){
        const input=S.buffers.toArray(values);
        if(input.length!==indices.map.length)
            throw S.exception('Index map length does not match the culling results','System.ArgumentException');
        // Remapping replaces the lookup table. Removing an index also
        // compacts each renderer's list. A second map cannot resurrect it.
        indices.map=input.slice();
        indices.uses=indices.uses.filter(i=>input[i]>=0);
    }
    function call(name,data,args){
        if(!data)throw S.exception('Culling results are empty','System.NullReferenceException');
        if(data.frame.finished)throw S.exception('Culling results have expired','System.InvalidOperationException');
        const [a]=args;
        switch(name){
            case 'FillLightAndReflectionProbeIndices':return upload(data,a);
            case 'GetShadowCasterBounds':{
                const b=data.lights[a]?.shadow?.box;
                S.write(args[1],publicBounds(b));
                return +!!b;
            }
            case 'ComputeDirectionalShadowMatricesAndCullingPrimitives':
            case 'ComputeSpotShadowMatricesAndCullingPrimitives':
            case 'ComputePointShadowMatricesAndCullingPrimitives':return shadowMatrices(name,data,args);
            case 'get_visibleLights':case 'get_visibleOffscreenVertexLights':case 'get_visibleReflectionProbes':
                return copy(data[name.slice(4)]);
            case 'get_lightIndexCount':return data.light.uses.length;
            case 'get_reflectionProbeIndexCount':return data.probe.uses.length;
            case 'get_lightAndReflectionProbeIndexCount':return data.light.uses.length+data.probe.uses.length;
            case 'GetLightIndexMap':case 'GetReflectionProbeIndexMap':{
                const values=(name==='GetLightIndexMap'?data.light:data.probe).map;
                return S.buffers.fromValues(format,values.length,a,0,4,values);
            }
            case 'SetLightIndexMap':return remap(data.light,a);
            case 'SetReflectionProbeIndexMap':return remap(data.probe,a);
        }
        throw S.exception('Unknown culling operation '+name);
    }
    return {snapshot,close,call};
}
