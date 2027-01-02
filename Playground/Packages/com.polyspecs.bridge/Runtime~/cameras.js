// Unity's projection and view matrices use a right-handed camera frame.
// The Transform and every external position remain left-handed Unity units.
// None of these transforms move the tracked viewer or the physical panel.
function polyCameras(M,S){
    const {v,v2,q,ar,vec,copy,color,add,sub,scale,dot,len,cross,unit,rotate,inv,rad,deg,clamp}=M;
    const matrix=(method,x,...args)=>S.values.call('Matrix4x4',method,x,args);
    const product=(a,b)=>matrix('op_Multiply',null,a,b);
    const inverse=m=>matrix('Inverse',null,m);
    const vec4=(m,a)=>product(m,a);
    const position=(m,a)=>matrix('MultiplyPoint3x4',m,a);
    const from=(...xs)=>S.values.decode('Matrix4x4',xs);
    const defaultRect=[0,0,1,1];
    const toFov=(f,h)=>2*Math.atan(.5*h/f)*deg;
    const toFocal=(f,h)=>.5*h/Math.tan(.5*f*rad);
    function fit(mode,aspect,sensor,shift,reading=false){
        const [w,h]=sensor,[x,y]=shift,k=aspect*h/w;
        if(!aspect||!mode&&!reading)return {w,h,x,y};
        // Vertical keeps sensor height. Horizontal keeps sensor width.
        const width=mode===2||mode===3&&k>1||mode===4&&k<1;
        return width?{w,h:h/k,x,y:y*k}:{w:w*k,h,x:x/k,y};
    }
    function optics(l,reading=false){
        if(!l.physical)return {fov:l.fov,aspect:l.aspect,x:0,y:0};
        const f=fit(l.gateFit??2,l.aspect,l.sensorSize||[36,24],l.lensShift||[0,0],reading);
        return {fov:toFov(l.focalLength??50,f.h),aspect:f.w/f.h,x:f.x,y:f.y};
    }
    function frustum(l,r,b,t,n,f,ortho=false){
        const w=1/(r-l),h=1/(t-b),z=1/(f-n);
        return ortho?from(2*w,0,0,0,0,2*h,0,0,0,0,-2*z,0,-(r+l)*w,-(t+b)*h,-(f+n)*z,1):
            from(2*n*w,0,0,0,0,2*n*h,0,0,(r+l)*w,(t+b)*h,-(f+n)*z,-1,0,0,-2*n*f*z,0);
    }
    function perspective(fov,aspect,near,far,x=0,y=0){
        const h=near*Math.tan(fov*rad*.5),w=h*aspect;
        return frustum((2*x-1)*w,(2*x+1)*w,(2*y-1)*h,(2*y+1)*h,near,far);
    }
    function projection(l){
        if(l.customProjection)return copy(l.customProjection);
        if(l.ortho){
            const x=l.size*l.aspect;
            return frustum(-x,x,-l.size,l.size,l.near,l.far,true);
        }
        const p=optics(l);
        return perspective(p.fov,p.aspect,l.near,l.far,p.x,p.y);
    }
    function view(n,toWorld=false){
        const l=n.projection,w=S.world(n);
        if(l.customView)return toWorld?inverse(l.customView):copy(l.customView);
        const m=matrix('TRS',null,w.p,w.q,v(1,1,-1));
        return toWorld?m:inverse(m);
    }
    // The logical projection and the GPU projection differ in Y direction
    // and depth range. Both are visible to shaders, including on offscreen
    // cameras. Only a pipeline can choose to set the URP-specific inverses.
    function cameraConstants(n,into){
        const info=n.projection,rect=pixels(info),logical=projection(info),basis=view(n);
        const remap=S.targets.gpu(matrix('get_identity',null),into);
        const project=S.targets.gpu(logical,into);
        const invView=inverse(basis),worldToCamera=copy(basis),cameraToWorld=copy(invView);
        for(let i=0;i<4;i++){
            worldToCamera['m2'+i]*=-1;
            cameraToWorld['m'+i+'2']*=-1;
        }
        let {near,far,ortho}=info;
        // An oblique clip plane is not a new scalar near/far range.
        if(info.customProjection&&!logical.m20&&!logical.m21){
            const {zNear,zFar}=matrixCall('get_decomposeProjection',logical,[]);
            if(Number.isFinite(zNear)&&Number.isFinite(zFar)&&zNear&&zFar){near=zNear;far=zFar}
            ortho=logical.m33!==0;
        }
        const invFar=far?1/far:0,ratio=near?far/near:0;
        const depth=remap.m22<0?ratio-1:1-ratio,bias=remap.m22<0?1:ratio;
        const p=motion(n).p;
        const vectors={
            _WorldSpaceCameraPos:q(p.x,p.y,p.z,0),
            _ScreenParams:q(rect.width,rect.height,1+1/rect.width,1+1/rect.height),
            _ProjectionParams:q(remap.m11,near,far,invFar),
            _ZBufferParams:q(depth,bias,depth*invFar,bias*invFar),
            unity_OrthoParams:q(info.size*info.aspect,info.size,0,+!!ortho)
        };
        const matrices={
            unity_MatrixV:basis,unity_MatrixInvV:invView,unity_MatrixVP:product(project,basis),
            glstate_matrix_projection:project,unity_CameraProjection:logical,unity_CameraInvProjection:inverse(logical),
            unity_WorldToCamera:worldToCamera,unity_CameraToWorld:cameraToWorld
        };
        return {vectors,matrices,remap};
    }
    function motion(n){
        const m=n.projection.customView;
        if(!m){
            const w=S.world(n);
            return n.pixel?.owns?{...w,p:snap(w.p,n.pixel.units)}:w;
        }
        const back=inverse(m);
        const right=v(back.m00,back.m10,back.m20),up=v(back.m01,back.m11,back.m21),ahead=v(-back.m02,-back.m12,-back.m22);
        // A proper rotation cannot express reflection. Preserve the missing
        // orientation bit for the final texture extraction.
        return {p:position(back,v()),q:M.look(ahead,up),flip:dot(cross(up,ahead),right)<0};
    }
    function output(info,pose){
        const l=optics(info),p=info.customProjection,custom=!!(p&&p.m00&&p.m11);
        const ortho=custom?!!p.m33:!!info.ortho;
        const cx=custom?(ortho?-p.m03:p.m02):2*l.x,cy=custom?(ortho?-p.m13:p.m12):2*l.y;
        const flipX=!!pose.flip!==(custom&&p.m00<0),flipY=custom&&p.m11<0;
        const sx=1+Math.abs(cx),sy=1+Math.abs(cy);
        const aspect=(custom?Math.abs(p.m11/p.m00):l.aspect)*sx/sy;
        const size=ortho?(custom?Math.abs(2/p.m11):2*info.size)*sy:0;
        const fov=ortho?0:2*Math.atan((custom?Math.abs(1/p.m11):Math.tan(l.fov*rad*.5))*sy);
        const u=(flipX?-1:1)/sx,t=(flipY?-1:1)/sy;
        if(!(aspect>0&&Number.isFinite(aspect+size+fov+cx+cy)))throw S.exception('Invalid camera projection');
        return {ortho,aspect,size,fov,sx,sy,u,t,x:.5+.5*cx*u,y:.5+.5*cy*t,
            adjusted:flipX||flipY||Math.abs(cx)+Math.abs(cy)>1e-6};
    }
    function clipPlanes(info,pose){
        if(!info.customCull&&!info.customProjection)return null;
        const transform=info.customView||inverse(matrix('TRS',null,pose.p,pose.q,v(1,1,-1)));
        return geometry('CalculateFrustumPlanes',[info.customCull||product(projection(info),transform)]);
    }
    function oblique(m,plane){
        // Opposite corner in clip space. Its homogeneous w is significant
        // for both perspective and orthographic clipping.
        const c=vec4(inverse(m),q(Math.sign(plane.x),Math.sign(plane.y),1,1));
        const k=2/(plane.x*c.x+plane.y*c.y+plane.z*c.z+plane.w*c.w);
        m.m20=plane.x*k-m.m30;m.m21=plane.y*k-m.m31;
        m.m22=plane.z*k-m.m32;m.m23=plane.w*k-m.m33;
        return m;
    }
    function matrixCall(name,x,args){
        const [a,b,c]=args;
        switch(name){
            case 'Perspective':return perspective(...args);
            case 'Ortho':return frustum(...args,true);
            case 'Frustum':return typeof a==='number'?frustum(...args):frustum(a.left,a.right,a.bottom,a.top,a.zNear,a.zFar);
            case 'LookAt':return matrix('TRS',null,a,M.look(sub(b,a),c),v(1,1,1));
            case 'TransformPlane':{
                const p=vec4(matrix('Transpose',null,inverse(x)),q(...ar(a.normal),a.distance));
                const t=v(p.x,p.y,p.z),k=len(t);
                // The managed Plane constructor normalizes its direction only.
                return {$type:'Plane',normal:k?scale(t,1/k):t,distance:p.w};
            }
            case 'get_decomposeProjection':{
                const orthogonal=x.m33!==0,near=orthogonal?(x.m23+1)/x.m22:x.m23/(x.m22-1),
                    far=orthogonal?(x.m23-1)/x.m22:x.m23/(x.m22+1);
                const h=orthogonal?1:near,cx=orthogonal?-x.m03:x.m02,cy=orthogonal?-x.m13:x.m12;
                return {$type:'FrustumPlanes',$struct:true,left:(cx-1)*h/x.m00,right:(cx+1)*h/x.m00,
                    bottom:(cy-1)*h/x.m11,top:(cy+1)*h/x.m11,zNear:near,zFar:far};
            }
        }
        throw Error('Projection method '+name);
    }
    function geometry(name,args){
        const [a,b]=args;
        switch(name){
            case 'CalculateFrustumPlanes':{
                const n=a.$node,m=n?product(projection(n.projection),view(n)):a;
                if(b!==undefined&&b?.length!==6)throw S.exception('Need six frustum planes');
                const out=b||Array(6);
                for(let i=0;i<6;i++){
                    const k='m'+(i>>1),sign=i%2?-1:1;
                    const axis=v(m.m30+sign*m[k+0],m.m31+sign*m[k+1],m.m32+sign*m[k+2]),d=len(axis);
                    // Plane fields are Singles. Keep ref reads and loads through
                    // a copied Plane identical under Single.Equals.
                    const u=d?scale(axis,1/d):axis;
                    out[i]={$type:'Plane',normal:v(Math.fround(u.x),Math.fround(u.y),Math.fround(u.z)),
                        distance:d?Math.fround((m.m33+sign*m[k+3])/d):0};
                }
                if(!b)return out;
                return;
            }
            case 'TestPlanesAABB':{
                const h=b.extents;
                for(const p of a){
                    const u=p.normal;
                    if(dot(u,b.center)+p.distance+Math.abs(u.x)*h.x+Math.abs(u.y)*h.y+Math.abs(u.z)*h.z<0)return 0;
                }
                return 1;
            }
            case 'CalculateBounds':{
                if(!a?.length)throw S.exception('Bounds require at least one vertex');
                const box=S.values.call('Bounds','.ctor',null,[position(b,a[0]),v()]);
                for(let i=1;i<a.length;i++)S.values.call('Bounds','Encapsulate',box,[position(b,a[i])]);
                return box;
            }
            case 'TryCreatePlaneFromPolygon':{
                let sum=v(),center=v();
                for(let i=0;i<a.length;i++){
                    const p=a[i];center=add(center,p);
                    sum=add(sum,cross(p,a[(i+1)%a.length]));
                }
                const ok=a.length>=3&&len(sum)>1e-8,normal=ok?unit(sum):v(0,a.length<3?1:0);
                S.write(b,{$type:'Plane',normal,distance:ok?-dot(normal,center)/a.length:0});
                return +ok;
            }
        }
        throw Error('GeometryUtility.'+name);
    }
    function dimensions(l){
        const tex=l.target&&S.doc.textureInfo?.[l.target];
        const w=tex?.width||S.screen.width,h=tex?.height||w/(S.doc.aspect||1.5);
        return {w,h};
    }
    function pixels(l){
        const {w,h}=dimensions(l),[x,y,a,b]=l.rect||defaultRect;
        return {x:x*w,y:y*h,width:a*w,height:b*h};
    }
    function raster(r){
        const x=Math.round(Math.fround(r.x)),y=Math.round(Math.fround(r.y));
        return {x,y,width:Math.round(Math.fround(r.x+r.width))-x,height:Math.round(Math.fround(r.y+r.height))-y};
    }
    function adjust(l){
        if(!l.fixedAspect){
            const r=pixels(l);
            if(r.height>0&&r.width>0)l.aspect=r.width/r.height;
        }
    }
    function corners(l,r,z,points){
        if(!points||points.length<4)throw S.exception('Need four corner vectors');
        const m=inverse(projection(l));
        for(let i=0;i<4;i++){
            // Unity samples the inverse projection at clip depth 0.95,
            // then scales each local ray to the requested positive z.
            const p=vec4(m,q((r.x+(i>=2?r.width:0))*2-1,(r.y+(i===1||i===2?r.height:0))*2-1,.95,1));
            points[i]=v(-p.x*z/p.z,-p.y*z/p.z,z);
        }
    }
    function clipXY(l,x,y,z){
        const m=l.customProjection;
        if(!m){
            if(l.ortho)return v(x*l.size*l.aspect,y*l.size,-z);
            const p=optics(l),h=z*Math.tan(p.fov*rad/2);
            return v((x+2*p.x)*h*p.aspect,(y+2*p.y)*h,-z);
        }
        // Solve the two perspective-divide equations at a fixed view
        // depth. An oblique near plane alters row 2, not this intersection.
        const a=m.m00-x*m.m30,b=m.m01-x*m.m31,c=m.m10-y*m.m30,d=m.m11-y*m.m31;
        const u=x*(m.m33-m.m32*z)+m.m02*z-m.m03,w=y*(m.m33-m.m32*z)+m.m12*z-m.m13;
        const det=a*d-b*c;
        return det?v((d*u-b*w)/det,(a*w-c*u)/det,-z):v();
    }
    // Orthographic size is zero in the scene header for a perspective
    // game. Intersect the actual projection at the UI plane instead of
    // treating that header field as a pixel scale. Screen overlays keep
    // the full display coordinates when a camera occupies a subrectangle.
    function screenPlane(n,z,whole=true){
        const l=n?.projection,doc=S.doc;
        if(!l){
            const h=2*(doc.ortho||z*Math.tan((doc.fov||60)*rad*.5));
            const orientation=vec(doc.rotation);
            return {p:add(vec(doc.origin),rotate(orientation,v(0,0,z))),q:orientation,width:h*doc.aspect,height:h};
        }
        const pose=motion(n),rect=whole&&l.rect;
        const [x,y,w,h]=rect&&rect[2]>0&&rect[3]>0?rect:defaultRect;
        const a=(1-2*x)/w-1,b=(1-2*y)/h-1;
        const c=clipXY(l,a,b,z);
        const right=clipXY(l,a+1/w,b,z),top=clipXY(l,a,b+1/h,z);
        return {p:add(pose.p,rotate(pose.q,v(c.x,c.y,z))),q:copy(pose.q),
            width:2*Math.abs(right.x-c.x),height:2*Math.abs(top.y-c.y)};
    }
    function matchesBasis(l,w){
        const k=l.rayBasis;
        if(!k||l.ortho||l.physical||l.customProjection||l.customView)return false;
        const same=(a,b)=>Math.fround(a)===Math.fround(b),p=w.p,q=w.q;
        return same(p.x,k[0])&&same(p.y,k[1])&&same(p.z,k[2])&&
            Math.abs(q.x*k[3]+q.y*k[4]+q.z*k[5]+q.w*k[6])>.9999999&&
            same(l.fov,k[7])&&same(l.aspect,k[8])&&same(l.near,k[9])&&same(l.far,k[10]);
    }
    function coordinates(n,name,a){
        const l=n.projection,r=pixels(l),screen=name.includes('Screen');
        if(name==='ScreenToViewportPoint')return v((a.x-r.x)/r.width,(a.y-r.y)/r.height,a.z);
        if(name==='ViewportToScreenPoint')return v(r.x+a.x*r.width,r.y+a.y*r.height,a.z);
        // Pixel conversions use the rounded width and height of the
        // raster. ViewportToScreenPoint operates on the fractional rect.
        const w=S.world(n),box=l.target||l.rect?raster(r):r,{width,height}=box;
        if(width<=0||height<=0)return name.endsWith('Ray')?{origin:v(),direction:v()}:v();
        if(name.startsWith('WorldTo')){
            const p=l.customView?position(l.customView,a):rotate(inv(w.q),sub(a,w.p));
            const z=l.customView?-p.z:p.z;
            let x,y;
            if(l.customProjection){
                const c=vec4(l.customProjection,q(p.x,p.y,-z,1));
                if(!c.w)return v();
                x=(1+c.x/c.w)/2;y=(1+c.y/c.w)/2;
            }else{
                const f=optics(l),k=2*(l.ortho?l.size:Math.tan(f.fov*rad/2)*z);
                if(!k)return v();
                x=.5-f.x+p.x/(f.aspect*k);y=.5-f.y+p.y/k;
            }
            const pixelX=box.x+width*x,pixelY=box.y+height*y;
            return screen?v(pixelX,pixelY,z):v((pixelX-r.x)/r.width,(pixelY-r.y)/r.height,z);
        }
        const x=2*((screen?a.x:r.x+a.x*r.width)-box.x)/width-1;
        const y=2*((screen?a.y:r.y+a.y*r.height)-box.y)/height-1;
        if(matchesBasis(l,w)){
            const k=l.rayBasis,dx=k[11]+x*k[13]+y*k[15],dy=k[12]+x*k[14]+y*k[16];
            const forward=rotate(w.q,v(dx,dy,1));
            if(name.endsWith('Ray'))return {origin:add(w.p,scale(forward,l.near)),direction:unit(forward)};
            return add(w.p,scale(forward,a.z));
        }
        const back=l.customView?inverse(l.customView):null;
        const world=p=>back?position(back,p):add(w.p,rotate(w.q,v(p.x,p.y,-p.z)));
        if(name.endsWith('Ray')){
            const z=l.near,origin=world(clipXY(l,x,y,z));
            const target=world(clipXY(l,x,y,z+1));
            return {origin,direction:unit(sub(target,origin))};
        }
        return world(clipXY(l,x,y,a.z));
    }
    let current=null;
    const available=n=>!!n?.components.Camera?.$enabled&&S.active(n)&&!n.prefab&&!n.dead;
    // Preserve scene order for equal depths. Camera creation, destruction
    // and changes in root order invalidate membership. Every read still
    // checks enablement, depth, tags and the current target.
    let instances=null;
    function invalidate(){instances=null}
    function all(){return instances||(instances=S.nodes.filter(n=>n.projection&&!n.dead))}
    const enabled=()=>all().filter(available).sort((a,b)=>(a.projection.depth||0)-(b.projection.depth||0));
    function screenCamera(n){
        const l=n?.projection,r=l?.rect;
        return !!l&&!l.target&&!l.targetDisplay&&n.universal?.renderType!==1&&available(n)&&
            (!r||r[2]>0&&r[3]>0&&r[0]+r[2]>0&&r[1]+r[3]>0&&r[0]<1&&r[1]<1);
    }
    const windowed=l=>!!l.rect&&l.rect.some((v,i)=>v!==defaultRect[i]);
    function displays(){
        return all().filter(screenCamera).sort((a,b)=>(a.projection.depth||0)-(b.projection.depth||0));
    }
    const inside=(x,start,size)=>x>=start&&(x<start+size||x===1&&start+size>=1);
    function cameraAt(x,y){
        let best=null;
        for(const n of all()){
            if(!screenCamera(n))continue;
            const l=n.projection,r=l.rect;
            // Half-open boundaries choose one window at a shared edge.
            if(r&&(!inside(x,r[0],r[2])||!inside(y,r[1],r[3])))continue;
            if(!best||(l.depth||0)>=(best.projection.depth||0))best=n;
        }
        return best;
    }
    function screenRay(x,y,primaryOnly=false){
        const primary=S.map[S.doc.camera];
        const target=primaryOnly?primary:cameraAt(x,y);
        const n=target||(separateOverlay()?primary:null);
        if(!n?.projection)return null;
        const l=n.projection,[a,b,w,h]=l.rect||defaultRect;
        if(!(w>0&&h>0))return null;
        const ray=coordinates(n,'ViewportPointToRay',v((x-a)/w,(y-b)/h,0));
        if(S.doc.panelViews)ray.panelViewport=M.v2(x,y);
        if(!target)ray.overlayOnly=true;
        ray.eventMask=target?(l.mask??-1)&(l.eventMask??-1):0;
        const view=l.customView;
        const forward=view?v(-view.m20,-view.m21,-view.m22):rotate(S.world(n).q,v(0,0,1));
        const cosine=Math.abs(dot(ray.direction,forward));
        ray.maxDistance=cosine?(l.far-l.near)/cosine:Infinity;
        return ray;
    }
    function isOverlay(n){
        for(let p=n;p;p=S.map[p.parent]){
            if(p.raw.overlaySurface)return true;
            if(p.raw.screenCanvas)return !p.ui?.screenCamera;
        }
        return false;
    }
    function separateOverlay(){
        if(!S.doc.display||!hasOverlay())return false;
        let views=0;
        for(const n of all())if(screenCamera(n)&&(windowed(n.projection)||++views>1))return true;
        return false;
    }
    function hasOverlay(){
        if(S.imgui)return true;
        if(S.toolkit)for(const p of S.toolkit.panels)if(!p.document.space&&!p.output&&p.shown)return true;
        for(const n of S.screens)if(!n.ui?.screenCamera&&S.active(n))return true;
        return false;
    }
    // Change clip-space coordinates to undo the viewport transform for a
    // full-screen HUD. No rescaling of the authored camera or its matrices.
    function hud(n){
        const l=n.projection;
        let p=l.customProjection;
        if(windowed(l)){
            p=projection(l);
            const [x,y,w,h]=l.rect;
            for(let j=0;j<4;j++){
                p['m0'+j]=w*p['m0'+j]+(2*x+w-1)*p['m3'+j];
                p['m1'+j]=h*p['m1'+j]+(2*y+h-1)*p['m3'+j];
            }
        }
        return {n,pose:motion(n),featureCopy:true,info:{...l,rect:null,target:null,post:null,clearFlags:3,
            featureCopy:true,hud:true,mask:-1,customProjection:p,layerCullDistances:null,customCull:null}};
    }
    function screenViews(){
        const bases=displays(),list=[];
        const multi=bases.length>1||bases.some(n=>windowed(n.projection));
        for(const n of bases){
            const l=n.projection,layers=overlays(n,l);
            list.push({n,info:l,window:windowed(l)?l.rect:null,layers,base:true});
        }
        const primary=S.map[S.doc.camera];
        if(multi&&bases.length&&hasOverlay())list.push(hud(bases.includes(primary)?primary:bases[0]));
        return list;
    }
    function main(){
        const primary=S.map[S.doc.camera];
        if(available(primary)&&primary.tag==='MainCamera')return primary.components.Camera;
        const tagged=all().find(n=>n.tag==='MainCamera'&&available(n));
        return (tagged||available(primary)&&primary)?.components?.Camera||null;
    }
    const fields={orthographic:'ortho',orthographicSize:'size',fieldOfView:'fov',nearClipPlane:'near',
        farClipPlane:'far',backgroundColor:'clear',targetTexture:'target',cullingMask:'mask',
        transparencySortMode:'sortMode',transparencySortAxis:'sortAxis',usePhysicalProperties:'physical'};
    const defaults={cameraType:1,forceIntoRenderTexture:false,targetDisplay:0,depth:0,allowHDR:true,allowMSAA:true,allowDynamicResolution:false,
        opaqueSortMode:0,renderingPath:-1,eventMask:-1,useOcclusionCulling:true,layerCullSpherical:false,
        stereoTargetEye:3,stereoSeparation:.022,stereoConvergence:10,stereoEnabled:false,depthTextureMode:0,
        clearStencilAfterLightingPass:false,sceneViewFilterMode:0,
        sortMode:0,sortAxis:[0,0,1],focalLength:50,sensorSize:[36,24],lensShift:[0,0],gateFit:2,
        focusDistance:10,iso:200,shutterSpeed:.005,aperture:16,bladeCount:5,curvature:[2,11],barrelClipping:.25,anamorphism:0,
        useJitteredProjectionMatrixForTransparentRendering:true,physical:false};
    const sorting={mode:S.doc.host?.quality?.sortMode,axis:S.doc.host?.quality?.sortAxis};
    function authored(l){
        const out={...l};
        for(const key of Object.keys(out)){
            const val=out[key];
            if(Array.isArray(val))out[key]=val.slice();
            else if(val?.$type==='Matrix4x4')out[key]=copy(val);
        }
        return out;
    }
    // URP Pixel Perfect Camera. Keep the rounded camera pose local to the
    // render invocation. Reading or animating Transform.position stays exact.
    const gridType='Rendering.Universal.PixelPerfectCamera';
    function snap(a,units){
        if(!units)return copy(a);
        const step=n=>Math.fround(M.scalar('Round',[Math.fround(n/units)])*units);
        return v(step(a.x),step(a.y),step(a.z));
    }
    function attachGrid(n,raw){
        if(n.pixel)return n.pixel;
        const p=n.pixel=S.attach(n,gridType);
        (S.pixelCameras||(S.pixelCameras=new Set())).add(n);
        p.$enabled=raw?.enabled!==false;
        p.assetsPPU=raw?.assetsPPU??100;
        p.refResolutionX=raw?.refResolutionX??320;p.refResolutionY=raw?.refResolutionY??180;
        p.cropFrame=raw?.cropFrame??0;p.gridSnapping=raw?.gridSnapping??0;
        p.zoom=1;p.units=0;p.orthographicSize=0;p.requiresUpscalePass=false;
        return p;
    }
    function grid(n){
        const p=n.pixel,l=n.projection;
        if(!p||!l)return;
        if(n.dead||p.$dead){S.pixelCameras.delete(n);n.pixel=null;return}
        if(!p.$enabled||!S.active(n)){
            if(p.owns){l.rect=null;adjust(l);p.owns=false;p.cine=0}
            return;
        }
        const {w,h:real}=dimensions(l),h=Math.round(real),x=p.refResolutionX,y=p.refResolutionY;
        if(w<=0||h<=0)return;
        const z=p.zoom=Math.max(1,Math.floor(Math.min(w/x,h/y)));
        const up=p.gridSnapping===2,crop=p.cropFrame,ppu=p.assetsPPU;
        const off=up&&z>1;
        const bw=crop===1||crop>=3?x*z:off?Math.max(2,Math.floor(w/(z*2))*2)*z:w;
        const bh=crop>=2?y*z:off?Math.max(2,Math.floor(h/(z*2))*2)*z:h;
        p.orthographicSize=Math.fround(bh/(2*z*ppu));
        p.units=Math.fround(1/(ppu*(p.gridSnapping===0?(p.cine||z):1)));
        p.requiresUpscalePass=crop===4&&z>1;
        const scale=crop===4?Math.min(w/bw,h/bh):1;
        const cw=bw*scale/w,ch=bh*scale/h;
        l.rect=[.5*(1-cw),.5*(1-ch),cw,ch];p.owns=true;
        if(!p.cine)l.size=p.orthographicSize;
        adjust(l);
    }
    // Snap the sprite pivot in world space, then return an offset for
    // its render child. Physics, nested children and C# transforms stay exact.
    function spriteOffset(n,camera){
        const p=camera?.pixel;
        const spacing=p?.owns&&p.gridSnapping===1?p.units:camera?.pixelSnapSpacing??S.pixelSnapSpacing;
        if(!(spacing>0)||!Number.isFinite(spacing))return null;
        const w=S.unityWorld(n).p;
        const point=snap(w,spacing);
        const delta=v(point.x-w.x,point.y-w.y,0);
        return S.unityProject(n,delta,true,true);
    }
    function gridCall(n,name,a){
        const p=n.pixel,field=name.slice(4);
        let crop=p.cropFrame;
        const x=crop===1||crop>=3,y=crop>=2;
        switch(name){
            case 'RoundToPixel':return snap(a,p.units);
            case 'CorrectCinemachineOrthoSize':{
                const up=p.gridSnapping===2,span=up?p.orthographicSize:p.orthographicSize*p.zoom;
                p.cine=Math.max(1,M.scalar('Round',[Math.fround(span/a)])||1);
                if(!p.gridSnapping)p.units=Math.fround(1/(p.cine*p.assetsPPU));
                return Math.fround(span/p.cine);
            }
            case 'get_pixelRatio':return p.cine?(p.gridSnapping===2?p.cine*p.zoom:p.cine):p.zoom;
            case 'get_requiresUpscalePass':return +p.requiresUpscalePass;
            case 'get_upscaleRT':return +(p.gridSnapping===2);
            case 'get_pixelSnapping':return +(p.gridSnapping===1);
            case 'get_cropFrameX':return +x;
            case 'get_cropFrameY':return +y;
            case 'get_stretchFill':return +(crop===4);
            case 'set_upscaleRT':p.gridSnapping=a?2:0;return;
            case 'set_pixelSnapping':p.gridSnapping=a?1:0;return;
            case 'set_cropFrameX':if(!!a!==x)p.cropFrame=(a?1:0)+(y?2:0);return;
            case 'set_cropFrameY':if(!!a!==y)p.cropFrame=(a?2:0)+(x?1:0);return;
            case 'set_stretchFill':if(x&&y)p.cropFrame=a?4:3;return;
            case 'OnBeforeSerialize':case 'OnAfterDeserialize':return;
        }
        if(name.startsWith('get_'))return p[field];
        p[field]=field==='gridSnapping'||field==='cropFrame'?a:Math.max(1,a);
    }
    const universal='Rendering.Universal.UniversalAdditionalCameraData',pipelineSettings=S.doc.urp||{};
    function additional(n){
        if(!n?.components.Camera)throw S.exception('Expected a camera');
        if(n.universal)return n.universal;
        const extra=n.universal=S.attach(n,universal),data=n.raw?.universal;
        extra.$enabled=data?.enabled!==false;
        extra.rendererIndex=data?.rendererIndex??-1;
        extra.renderType=data?.overlay?1:0;
        extra.clearDepth=data?.clearDepth!==false;
        extra.stack=[];
        extra.volumeTrigger=extra.volumeStack=null;
        extra.volumeLayerMask=data?.volumeLayerMask??1;
        extra.mode=data?.mode??2;
        extra.requiresDepthOption=data?.requiresDepthOption??2;
        extra.requiresColorOption=data?.requiresColorOption??2;
        extra.renderShadows=data?.renderShadows??1;
        extra.renderPostProcessing=data?.renderPostProcessing??0;
        extra.antialiasing=data?.antialiasing??0;
        extra.antialiasingQuality=data?.antialiasingQuality??2;
        extra.allowXRRendering=data?.allowXRRendering??1;
        extra.allowHDROutput=data?.allowHDROutput??1;
        extra.stopNaN=data?.stopNaN??0;extra.dithering=data?.dithering??0;
        extra.resetHistory=0;
        return extra;
    }
    function snapshot(n,raw){
        raw.camera=true;
        const q=raw.projection=authored(n.projection);
        if(n.pixel){
            const p=n.pixel;
            raw.pixelCamera={enabled:!!p.$enabled,assetsPPU:p.assetsPPU,refResolutionX:p.refResolutionX,
                refResolutionY:p.refResolutionY,cropFrame:p.cropFrame,gridSnapping:p.gridSnapping};
        }
        q.enabled=!!n.components.Camera.$enabled;
        delete q.post;
        const c=n.universal;
        if(!c)return;
        // Only serialized camera settings travel into an instance. Stack
        // contents and transient frame flags are owned by each new camera.
        const row=raw.universal={enabled:!!c.$enabled,overlay:!!c.renderType,clearDepth:!!c.clearDepth,
            stack:c.stack.map(x=>x?.$node?.id).filter(Boolean),trigger:c.volumeTrigger?.$node?.id};
        for(const key of ['rendererIndex','volumeLayerMask','mode','requiresDepthOption','requiresColorOption',
            'renderShadows','renderPostProcessing','antialiasing','antialiasingQuality',
            'allowXRRendering','allowHDROutput','stopNaN','dithering'])row[key]=c[key];
    }
    function hydrate(n,remap){
        const trigger=n.raw.universal?.trigger;
        if(trigger)n.universal.volumeTrigger=S.map[remap?.[trigger]||trigger]?.components.Transform||null;
        for(const id of n.raw.universal?.stack||[]){
            const cam=S.map[remap?.[id]||id]?.components.Camera;
            if(cam)n.universal.stack.push(cam);
        }
    }
    function automatic(x){
        return (x?.mode==null||x.mode===2?(pipelineSettings.volumeFrameworkUpdateMode??0):x.mode)!==1;
    }
    function extension(name,n,args){
        const a=args[0];
        if(name==='GetUniversalAdditionalCameraData')return additional(a?.$node);
        if(name==='GetVolumeFrameworkUpdateMode')return additional(a?.$node).mode;
        if(name==='SetVolumeFrameworkUpdateMode'){
            const data=additional(a?.$node),before=automatic(data);
            data.mode=args[1];
            if(before&&!automatic(data))S.post.manual(a.$node,data);
            return;
        }
        if(name==='UpdateVolumeStack'||name==='DestroyVolumeStack'){
            const data=args.length>1?args[1]:additional(a?.$node);
            if(!data)throw S.exception('Missing camera volume data');
            if(name==='DestroyVolumeStack')S.post.assign(data,null);
            else if(!automatic(data))S.post.manual(a.$node,data);
            return;
        }
        const x=additional(n);
        switch(name){
            case 'SetRenderer':
                x.rendererIndex=a;
                n.ao=null;
                return;
            case 'get_scriptableRenderer':return S.features.renderer(n);
            case 'get_cameraStack':return x.renderType?null:x.stack;
            case 'get_clearDepth':return +x.clearDepth;
            case 'get_requiresDepthTexture':return x.requiresDepthOption===2?+(!!pipelineSettings.supportsCameraDepthTexture):+(x.requiresDepthOption===1);
            case 'get_requiresColorTexture':return x.requiresColorOption===2?+(!!pipelineSettings.supportsCameraOpaqueTexture):+(x.requiresColorOption===1);
            case 'set_requiresDepthTexture':x.requiresDepthOption=+!!a;return;
            case 'set_requiresColorTexture':x.requiresColorOption=+!!a;return;
            case 'set_volumeStack':return S.post.assign(x,a);
            case 'get_requiresVolumeFrameworkUpdate':return +automatic(x);
            case 'set_resetHistory':if(a)x.resetHistory=1;return;
        }
        const key=name.slice(4);
        if(Object.prototype.hasOwnProperty.call(x,key)&&key[0]!=='$'){
            if(name.startsWith('get_'))return x[key];
            if(name.startsWith('set_')){x[key]=a;return}
        }
        throw S.exception('Unsupported additional camera option '+name);
    }
    function overlays(n,base=n.projection){
        const data=n.universal;
        if(!data||data.renderType||!data.stack.length)return null;
        const views=[];
        for(const camera of data.stack){
            const node=camera?.$node;
            if(node===n||!available(node)||node.universal?.renderType!==1)continue;
            const info={...node.projection,clearFlags:node.universal.clearDepth?3:4,
                target:base.target,aspect:base.aspect,rect:base.rect,overlay:true};
            views.push({n:node,info,pose:motion(node)});
        }
        return views;
    }
    // Current URP indexes a two-dimensional R2 sequence by frame.
    // The increments are the reciprocals of the plastic constant and its
    // square, in 32-bit fixed point. Wrap before converting to float.
    function r2(frame,step){
        return Math.fround((Math.imul(frame+1,step)>>>0)/4294967296);
    }
    function obscurance(n){
        const choice=S.features?.settings?.(n.universal?.rendererIndex);
        const ao=choice?choice.obscurance:n.raw.obscurance;
        if(!ao){n.ao=null;return}
        let x=0,y=0;
        if(ao.blue){
            if(ao.r2){
                x=r2(S.time.frameCount,3242174889);
                y=r2(S.time.frameCount,2447445413);
            }else{
                // Preserve legacy camera ordering, including explicit renders.
                x=S.call('Random','get_value',null,[]);
                y=S.call('Random','get_value',null,[]);
            }
        }
        n.ao={...ao,x,y};
    }
    function prepareViews(){
        for(const n of enabled())if(n.universal?.renderType!==1){
            if(S.doc.aoSamples)obscurance(n);
            if(S.post)S.post.camera(n);
            for(const layer of overlays(n)||[]){
                if(S.doc.aoSamples)obscurance(layer.n);
                if(S.post)S.post.camera(layer.n);
            }
        }
    }
    function init(n,l){
        invalidate();
        if(n.raw?.universal)additional(n);
        if(n.raw?.pixelCamera)attachGrid(n,n.raw.pixelCamera);
        n.projection=Object.assign({aspect:S.doc.aspect||1.5,fov:S.doc.fov||40,ortho:!!S.doc.ortho,size:S.doc.ortho||5,
            near:.3,far:1000,mask:-1,clear:[0,0,0,0],gateFit:S.host?.graphics?.defaultGateFitMode??S.doc.host?.quality?.graphics?.defaultGateFitMode??2},authored(l||{}));
    }
    // CopyFrom copies the camera pose, even between unrelated GameObjects.
    // Reset is narrower than replacing a component. It leaves the enabled
    // state, Transform, layer distances and stereo calibration alone.
    function reset(n,l){
        const saved={};
        for(const key of ['layerCullDistances','layerCullSpherical','useOcclusionCulling',
            'stereoSeparation','stereoConvergence','depthTextureMode','graphicsSortMode',
            'graphicsSortAxis','rendererSorting','scene','cameraType','clearStencilAfterLightingPass'])if(key in l)saved[key]=l[key];
        for(const key of Object.keys(l))delete l[key];
        Object.assign(l,{fov:60,size:5,ortho:false,near:.3,far:1000,clear:[49/255,77/255,121/255,0],
            clearFlags:1,mask:-1,depth:0,gateFit:S.host?.graphics?.defaultGateFitMode??2},saved);
        set(n,l,'target',null);
    }
    function includesScene(l,n){
        const scene=l?.scene;
        return !scene?.handle||!scene.loaded||scene===S.scenes?.of(n.sourceRenderer||n);
    }
    const history=new WeakMap();
    function viewProjection(n){
        const gpu=S.targets.gpu(projection(n.projection),!!n.projection.target);
        return product(gpu,view(n));
    }
    // An enabled camera starts a new motion history at its current pose.
    // Disabling preserves the most recent screen/target projection even
    // when a script keeps using the component for manual renders.
    function activate(n,enabled){
        let record=history.get(n);
        if(!!record?.enabled===enabled)return;
        if(!enabled){record.enabled=false;return}
        record={enabled:true,position:copy(S.world(n).p),previous:viewProjection(n)};
        history.set(n,record);
    }
    function commit(n,automatic){
        const now=S.time.frameCount,record=history.get(n)||{};
        if(record.frame!==now){
            record.prior=record.position;
            record.frame=now;
        }
        record.position=copy(S.world(n).p);
        const dt=S.time.deltaTime;
        record.velocity=record.prior&&dt>0?scale(sub(record.position,record.prior),1/dt):v();
        // Camera.Render advances velocity, but only automatic rendering
        // publishes the GPU view-projection consumed by the next update.
        if(automatic)record.previous=viewProjection(n);
        history.set(n,record);
    }
    function set(n,l,k,a){
        switch(k){
            case 'rect':l.rect=[a.x,a.y,a.width,a.height];adjust(l);break;
            case 'pixelRect':{
                const {w,h}=dimensions(l);
                l.rect=[a.x/w,a.y/h,a.width/w,a.height/h];adjust(l);break;
            }
            case 'aspect':l.aspect=a;l.fixedAspect=true;break;
            case 'target':l.buffers=false;l.target=a?.id||null;adjust(l);break;
            case 'clear':case 'lensShift':l[k]=ar(a);break;
            case 'sortMode':l.sortMode=a;l.sortReset=false;break;
            case 'sortAxis':l.sortAxis=ar(unit(a));l.sortReset=false;break;
            case 'scene':l.scene=a?.handle?a:null;break;
            case 'focusDistance':l[k]=Math.max(.1,a);break;
            case 'iso':l[k]=Math.max(1,a);break;
            case 'shutterSpeed':l[k]=Math.max(0,a);break;
            case 'bladeCount':l[k]=clamp(a,3,11);break;
            case 'aperture':l[k]=clamp(a,.7,32);break;
            case 'curvature':l[k]=[Math.max(.7,a.x),Math.min(32,a.y)];break;
            case 'barrelClipping':l[k]=clamp(a);break;
            case 'anamorphism':l[k]=clamp(a,-1,1);break;
            case 'clearFlags':l.clearFlags=a;l.color=a===2;break;
            case 'layerCullDistances':
                if(a?.length!==32)throw S.exception('Specify one culling distance per layer');
                l[k]=a.slice();break;
            case 'worldToCameraMatrix':l.customView=copy(a);break;
            case 'projectionMatrix':l.physical=false;l.customProjection=copy(a);break;
            case 'nonJitteredProjectionMatrix':l.nonJittered=copy(a);break;
            case 'cullingMatrix':l.customCull=copy(a);break;
            case 'sensorSize':case 'physical':case 'focalLength':
                if(k==='sensorSize')l.sensorSize=ar(a);
                else if(k==='focalLength')l.focalLength=Math.max(.001,a);
                else {l.physical=!!a;l.customProjection=null;if(l.physical)l.ortho=false}
                if(l.physical)l.fov=toFov(l.focalLength??50,l.sensorSize?.[1]??24);
                break;
            case 'fov':
                l.fov=clamp(a,1,179);
                if(l.physical)l.focalLength=toFocal(l.fov,l.sensorSize?.[1]??24);
                break;
            case 'ortho':
                if(!!a!==!!l.ortho){l.ortho=!!a;l.physical=false;l.customProjection=null}
                break;
            default:l[k]=a;
        }
        if(n.id===S.doc.camera){
            const doc=S.doc;
            doc.ortho=l.ortho?l.size:0;doc.fov=l.fov;
            if(S.toolkit)for(const panel of S.toolkit.panels)panel.dirty=true;
        }
    }
    function get(n,l,k){
        switch(k){
            case 'scene':return l.scene?.loaded?l.scene:S.scenes.invalid();
            case 'isProcessingRenderRequest':return +(!!n.processingRequest);
            case 'velocity':return copy(history.get(n)?.velocity||v());
            case 'previousViewProjectionMatrix':{
                const previous=history.get(n)?.previous;
                return previous?copy(previous):matrix('get_zero',null);
            }
            case 'worldToCameraMatrix':return view(n);
            case 'cameraToWorldMatrix':return view(n,true);
            case 'nonJitteredProjectionMatrix':return l.nonJittered?copy(l.nonJittered):projection(l);
            case 'projectionMatrix':return projection(l);
            case 'cullingMatrix':return l.customCull?copy(l.customCull):product(projection(l),view(n));
            case 'clear':return color(...l.clear);
            case 'clearFlags':return l.clearFlags??(l.color?2:1);
            case 'layerCullDistances':return l.layerCullDistances?.slice()||Array(32).fill(0);
            case 'curvature':case 'sortAxis':case 'lensShift':case 'sensorSize':return vec(l[k]||defaults[k]);
            case 'rect':{
                const [x,y,width,height]=l.rect||defaultRect;
                return {x,y,width,height};
            }
            case 'pixelRect':return pixels(l);
            case 'scaledPixelWidth':case 'scaledPixelHeight':{
                const rect=raster(pixels(l)),size=k==='scaledPixelWidth'?rect.width:rect.height;
                const ratio=S.doc.display&&!l.target&&S.host?S.host.scale():1;
                const dynamic=l.allowDynamicResolution&&(l.target?S.visual.texture(l.target)?.useDynamicScale:true);
                return Math.max(1,Math.round(size*ratio*(dynamic?(k==='scaledPixelWidth'?scales.width:scales.height):1)));
            }
            case 'pixelWidth':return raster(pixels(l)).width;
            case 'pixelHeight':return raster(pixels(l)).height;
            case 'target':return l.buffers?null:S.visual.texture(l.target);
            default:{
                const x=l[k]??defaults[k];
                return typeof x==='boolean'?+x:x;
            }
        }
    }
    // A Unity target camera and the physical Lens viewer are distinct.
    // Unity uses an inactive XR profile for the former. A stereo override
    // belongs to that camera, never to either eye of the physical viewer.
    const eyes=new WeakMap();
    const scales={width:1,height:1};
    function stereo(n,name,a,b){
        if(!eyes.has(n))eyes.set(n,{projection:[],view:[],nonJittered:[]});
        const pair=eyes.get(n);
        const values=name.includes('View')?pair.view:name.includes('NonJittered')?pair.nonJittered:pair.projection;
        const read=i=>values[i]?copy(values[i]):matrix('get_identity',null);
        if(name.startsWith('Reset')){
            // Unity resets the overrides to the device on the next XR
            // update. With no XR display, the cached values stay readable.
            if(n.projection.stereoEnabled)values.length=0;
            return;
        }
        if(name.endsWith('Matrices')){
            if(name.startsWith('Get'))return [read(0),read(1)];
            values[0]=copy(a);values[1]=copy(b);return;
        }
        if(a!==0&&a!==1)throw S.exception('Invalid stereo eye','System.ArgumentException');
        if(name==='CopyStereoDeviceProjectionMatrixToNonJittered'){
            pair.nonJittered[a]=pair.projection[a]?copy(pair.projection[a]):matrix('get_identity',null);return;
        }
        if(name.startsWith('Get'))return read(a);
        values[a]=copy(b);
    }
    function scaleCall(name,a,b){
        if(name==='get_widthScaleFactor')return scales.width;
        if(name==='get_heightScaleFactor')return scales.height;
        if(!(a>0&&b>0))throw S.exception('Invalid resolution scale','System.ArgumentException');
        scales.width=Math.min(a,1);scales.height=Math.min(b,1);
    }
    function xr(name,value){
        const profile=S.doc.xrDisplay;
        if(!profile)throw S.exception('No virtual XR display profile','System.NotSupportedException');
        if(name==='get_eyeTextureDesc')return Object.assign(S.targets.describe({}),profile.eyeTextureDesc);
        if(name==='get_supportedDevices')return ['None'];
        if(name==='LoadDeviceByName')throw S.exception('The virtual camera cannot load XR devices','System.NotSupportedException');
        // The Lens compositor owns its swapchain. With no Unity
        // display provider installed XRSettings setters have no target.
        if(name.startsWith('set_'))return;
        if(name==='get_appliedRenderViewportScale')return profile.appliedRenderViewportScale??profile.renderViewportScale;
        if(!Object.prototype.hasOwnProperty.call(profile,name.slice(4)))throw Error('Unknown XR display query '+name);
        return profile[name.slice(4)];
    }
    function call(name,n,args){
        const [a,b,c,d,e,f,g]=args;
        switch(name){
            case 'get_main':return main();
            case 'get_actualRenderingPath':return n.projection.renderingPath>=0?n.projection.renderingPath:n.projection.actualRenderingPath??1;
            case 'get_stereoActiveEye':return 2;
            // A game camera has no Unity XR stereo display or Scene View.
            // Probe captures use a dedicated cubemap pass, not this Camera.
            case 'get_areVRStereoViewMatricesWithinSingleCullTolerance':return 0;
            case 'get_reflectionProbeRendered':return null;
            case 'SubmitRenderRequest':return S.targets.request('Rendering.RenderPipeline',name,n.components.Camera,a);
            case 'SetTargetBuffers':{
                if(Array.isArray(a)&&a.length!==1)
                    throw S.exception('Lens cameras support one color attachment','System.NotSupportedException');
                const color=Array.isArray(a)?a[0]:a;
                if(color?.$type!=='RenderBuffer'||color.depth||b?.$type!=='RenderBuffer'||!b.depth)
                    throw S.exception('Use a color buffer and a depth buffer','System.ArgumentException');
                if(b.texture!==color.texture)
                    throw S.exception('Use the same Lens color and depth surface','System.NotSupportedException');
                const tex=color.texture;
                if(tex)S.targets.create(tex);
                set(n,n.projection,'target',tex);n.projection.buffers=true;
                return;
            }
            case 'GetStereoNonJitteredProjectionMatrix':case 'CopyStereoDeviceProjectionMatrixToNonJittered':
            case 'GetStereoViewMatrix':case 'SetStereoViewMatrix':case 'GetStereoProjectionMatrix':case 'SetStereoProjectionMatrix':
            case 'ResetStereoProjectionMatrices':case 'ResetStereoViewMatrices':
            case 'SetStereoViewMatrices':case 'SetStereoProjectionMatrices':case 'GetStereoViewMatrices':case 'GetStereoProjectionMatrices':
                return stereo(n,name,a,b);
            case 'get_current':return current;
            case 'TryGetCullingParameters':return S.features.parameters(n,args[args.length-1]);
            case 'SetupCurrent':current=a;return;
            case 'get_allCameras':return enabled().map(n=>n.components.Camera);
            case 'get_allCamerasCount':return enabled().length;
            case 'GetAllCameras':{
                const all=enabled();
                if(!a||a.length<all.length)throw S.exception('Camera buffer is too short');
                all.forEach((x,i)=>{a[i]=x.components.Camera});
                return all.length;
            }
            case 'FocalLengthToFieldOfView':return toFov(a,b);
            case 'FieldOfViewToFocalLength':return toFocal(a,b);
            case 'HorizontalToVerticalFieldOfView':return Math.atan(Math.tan(a*.5*rad)/b)*2*deg;
            case 'VerticalToHorizontalFieldOfView':return Math.atan(Math.tan(a*.5*rad)*b)*2*deg;
            case 'CalculateProjectionMatrixFromPhysicalProperties':{
                const m=fit(g?.mode||0,g?.aspect||0,ar(c),ar(d));
                S.write(a,perspective(toFov(b,m.h),m.w/m.h,e,f,m.x,m.y));return;
            }
        }
        const l=n.projection;
        switch(name){
            case 'CopyFrom':{
                const source=authored(a.$node.projection),pivot=S.world(a.$node);
                S.move(n,pivot.p);S.turn(n,pivot.q);S.setLocalScale(n,a.$node.s);
                for(const k of Object.keys(l))delete l[k];
                Object.assign(l,source);set(n,l,'target',S.visual.texture(l.target));
                l.buffers=source.buffers;return;
            }
            case 'CalculateObliqueMatrix':return oblique(projection(l),a);
            case 'CalculateFrustumCorners':return corners(l,a,b,d);
            case 'GetGateFittedFieldOfView':return optics(l,true).fov;
            case 'GetGateFittedLensShift':{const p=optics(l,true);return v2(p.x,p.y)}
            case 'Reset':return reset(n,l);
            case 'ResetTransparencySortSettings':l.sortReset=true;return;
            case 'ResetFieldOfView':return set(n,l,'fov',60);
            case 'ResetAspect':l.fixedAspect=false;adjust(l);return;
            case 'ResetWorldToCameraMatrix':l.customView=null;return;
            case 'ResetProjectionMatrix':l.physical=false;l.customProjection=null;return;
            case 'ResetCullingMatrix':l.customCull=null;return;
            case 'ViewportPointToRay':case 'ScreenPointToRay':case 'WorldToScreenPoint':case 'WorldToViewportPoint':
            case 'ViewportToScreenPoint':case 'ScreenToViewportPoint':case 'ScreenToWorldPoint':case 'ViewportToWorldPoint':
                return coordinates(n,name,a);
        }
        const key=name.slice(4),prop=fields[key]||key;
        if(name.startsWith('get_'))return get(n,l,prop);
        if(name.startsWith('set_'))return set(n,l,prop,a);
        throw Error('Camera.'+name);
    }
    function gate(name,target,args){
        const x=S.get(target);
        if(name==='.ctor'){
            const t={$type:'Camera+GateFitParameters',$struct:true,mode:args[0]||0,aspect:args[1]||0};
            if(target?.$ref)S.write(target,t);
            else if(x)Object.assign(x,t);
            return t;
        }
        if(name.startsWith('get_'))return x[name.slice(4)]||0;
        x[name.slice(4)]=args[0];
    }
    return {sorting,includesScene,activate,commit,grid,attachGrid,gridCall,spriteOffset,call,init,all,adjust,invalidate,enabled,xr,scaleCall,scales,obscurance,prepareViews,extension,additional,automatic,hydrate,snapshot,overlays,geometry,gate,matrixCall,motion,optics,cameraConstants,projection,output,clipPlanes,view,main,pixels,screenPlane,screenCamera,cameraAt,screenRay,screenViews,isOverlay,separateOverlay};
}
