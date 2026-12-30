// Pool isolated UI draws separately from scene-camera slots. Intermediate
// passes stay on the GPU. Only the last quad rejoins the parent paint order.
function polyPanelEffects(M,stage,root,camera,child,xyz,rot,renderTexture,surface,white){
    const shots=[],quads=[];
    const identity=[[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
    const unclipped=[[0,0,.5,0],[0,0,.5,0]];
    const black=[0,0,0,0];
    const vec=a=>new vec4(a[0],a[1],a[2],a[3]);
    let cursor=0,count=0,plan=null;
    function frame(panel){
        const w=Math.max(1,panel.pixelWidth||panel.width);
        const h=Math.max(1,panel.pixelHeight||panel.height);
        const ratio=Math.min(1,1024/Math.max(w,h));
        return {width:Math.max(1,Math.round(w*ratio)),height:Math.max(1,Math.round(h*ratio))};
    }
    function acquire(w,h,pose,width,height){
        const index=cursor++;
        let shot=shots[index];
        if(!shot){
            const obj=child(root,'UI filter source');
            const c=obj.createComponent('Component.Camera'),layer=LayerSet.makeUnique();
            c.devicePropertyUsage=Camera.DeviceProperty.None;
            c.type=Camera.Type.Orthographic;c.renderLayer=layer;
            const texture=renderTexture(w,h);
            c.renderTarget=texture;
            const slot=c.colorRenderTargets[0];
            if(slot){slot.clearColorOption=ClearColorOption.CustomColor;slot.clearColor=vec(black)}
            shot=shots[index]={obj,t:obj.getTransform(),c,texture,w,h,layer};
        }
        if(shot.w!==w||shot.h!==h){
            shot.texture.control.resolution=new vec2(w,h);shot.w=w;shot.h=h;
        }
        const {obj,c,t}=shot,depth=Math.max(1,height);
        obj.enabled=c.enabled=true;
        c.renderOrder=camera.renderOrder-2048+index;
        c.near=.001;c.far=3*depth;c.size=height;c.aspect=width/height;
        t.setLocalRotation(rot(pose.q));
        t.setLocalPosition(xyz(M.add(pose.p,M.rotate(pose.q,M.v(0,0,-depth)))));
        return shot;
    }
    // Compress adjacent samples to bilinear pairs. Sum includes both
    // sides and the centre; an opaque, constant interior stays constant.
    function kernel(pass,sigma,horizontal,w,h){
        // Bilinear reconstruction is exact only for adjacent texels.
        // Cover three standard deviations on the pixel grid for small
        // kernels and keep larger kernels inside the same tap budget.
        const radius=Math.min(16,Math.ceil(sigma*3));
        const distance=Math.max(1,sigma*3/16),s=sigma/distance;
        let sum=1;
        const weights=[];
        for(let i=1;i<=16;i++){
            const a=i<=radius&&s>0?Math.exp(-.5*i*i/(s*s)):0;
            weights.push(a);
            sum+=2*a;
        }
        pass.fxAxis=new vec4(horizontal?distance/w:0,horizontal?0:distance/h,0,0);
        for(let i=0;i<4;i++){
            const j=i*4,a=weights[j],b=weights[j+1],c=weights[j+2],d=weights[j+3];
            pass['fxTap'+i]=new vec4(j+1+(a+b?b/(a+b):0),(a+b)/sum,j+3+(c+d?d/(c+d):0),(c+d)/sum);
        }
        return 1/sum;
    }
    function bind(quad,step,input,original,panel,w,h,clip){
        const p=quad.pass;
        const horizontal=!!step.horizontal;
        const radius=step.radius>0?step.radius*(horizontal?w/panel.width:h/panel.height):0;
        if(radius!==quad.radius||horizontal!==quad.horizontal||quad.w!==w||quad.h!==h){
            quad.gain=kernel(p,radius,horizontal,w,h);
            quad.radius=radius;quad.horizontal=horizontal;quad.w=w;quad.h=h;
        }
        const matrix=step.matrix||identity,ink=step.ink||black;
        p.baseTex=input;p.fxSource=original||white;
        p.fxRed=vec(matrix[0]);p.fxGreen=vec(matrix[1]);p.fxBlue=vec(matrix[2]);p.baseColor=vec(matrix[3]);
        p.fxClipX=vec(clip[0]);p.fxClipY=vec(clip[1]);
        p.fxShadow=new vec4(ink[0]*ink[3],ink[1]*ink[3],ink[2]*ink[3],ink[3]);
        const off=step.offset;
        p.fxShift=new vec4(off?-off[0]/panel.width:0,off?off[1]/panel.height:0,quad.gain,+!!off);
    }
    function drawQuad(slot,S){
        const key=slot==null?'panelEffect':'panelFilter'+slot;
        const template=script[key];
        if(!template)throw S.exception('Missing UI filter material '+key);
        // Keep one mesh per simultaneous pass. A change of program only
        // replaces its material. Do not retain source textures in a pool
        // of old material instances when a stylesheet switches themes.
        let q=quads[count++];
        if(!q){
            q=quads[count-1]=surface('UI effect',white,vec(identity[3]),false,template);
            q.obj.setParent(root);
            q.program=key;
        }else if(q.program!==key){
            q.pass.baseTex=white;
            if(q.program==='panelEffect')q.pass.fxSource=white;
            q.mat=template.clone();
            q.pass=q.mat.mainPass;
            q.pass.depthTest=q.pass.depthWrite=false;
            q.visual.mainMaterial=q.mat;
            q.program=key;
            q.radius=undefined;
        }
        return q;
    }
    function custom(quad,step,input,w,h,clip,region){
        const p=quad.pass;
        p.baseTex=input;p.baseColor=vec(identity[3]);
        p.fxTexel=new vec4(1/w,1/h,w,h);
        p.fxRegion=vec(region);
        p.fxClipX=vec(clip[0]);p.fxClipY=vec(clip[1]);
        for(let i=0;i<step.values.length;i++)p['fxBind'+i]=vec(step.values[i]);
    }
    function layers(host,order,base){
        let set=host.shot?.layer||base;
        for(const below of host.backdrops)if(order<below.order)set=set.union(below.shot.layer);
        return set;
    }
    function route(n,set){
        if(!plan)return set;
        const host=plan.group(n);
        return host?layers(host,n.order,set):set;
    }
    function reclaim(){
        for(let i=count;i<quads.length;i++){
            const q=quads[i];
            if(!q.obj.enabled)continue;
            q.obj.enabled=false;q.pass.baseTex=white;
            if(q.program==='panelEffect')q.pass.fxSource=white;
        }
        for(let i=cursor;i<shots.length;i++){
            const shot=shots[i];
            if(!shot.obj.enabled)continue;
            shot.obj.enabled=shot.c.enabled=false;
            shot.texture.control.resolution=new vec2(1,1);
            shot.w=shot.h=1;
        }
    }
    function update(S,defaultLayers){
        cursor=count=0;
        plan=S.toolkit.filters.plan();
        if(!plan){reclaim();return false}
        let calls=0,pixels=0;
        const dimensions=new Map();
        for(const job of plan.jobs){
            const dims=frame(job.panel);
            dimensions.set(job,dims);
            calls+=job.steps.length;
            pixels+=dims.width*dims.height*job.steps.length;
        }
        if(calls>24)throw S.exception('UI effects require '+calls+' passes. Combine adjacent filters or reduce the number of isolated groups (maximum 24).');
        const ratio=Math.min(1,Math.sqrt((8*1024*1024)/pixels));
        // Reserve every destination before assigning layers. Dependencies
        // render first, even when the receiving group has not drawn yet.
        for(const job of plan.jobs){
            const {panel}=job,pose=S.world(panel.draw);
            const dims=dimensions.get(job);
            const w=dims.w=Math.max(1,Math.round(dims.width*ratio));
            const h=dims.h=Math.max(1,Math.round(dims.height*ratio));
            const width=dims.dx=Math.max(.0001,panel.width*Math.abs(pose.s.x));
            const height=dims.dy=Math.max(.0001,panel.height*Math.abs(pose.s.y));
            dims.pose=pose;
            job.shot=acquire(w,h,pose,width,height);
            job.outputs=[];
            for(let i=1;i<job.steps.length;i++)job.outputs.push(acquire(w,h,pose,width,height));
        }
        for(const job of plan.jobs){
            const {panel,e}=job,{w,h,dx,dy,pose}=dimensions.get(job);
            let input=job.shot.texture,original=null,region;
            for(let i=0;i<job.steps.length;i++){
                const step=job.steps[i],target=job.outputs[i];
                const quad=drawQuad(step.custom,S);
                quad.obj.enabled=true;
                quad.obj.layer=target?target.layer:layers(job.to,job.order,defaultLayers(e.node));
                quad.t.setLocalPosition(xyz(pose.p));
                quad.t.setLocalRotation(rot(pose.q));
                quad.t.setLocalScale(new vec3(dx,dy,1));
                quad.visual.setRenderOrder(target?0:job.order+1000000);
                quad.pass.blendMode=target?BlendMode.Disabled:BlendMode.PremultipliedAlphaHardware;
                if(step.horizontal)original=input;
                const clip=!target&&job.behind?S.toolkit.filters.crop(job):unclipped;
                if(step.custom!=null){
                    if(!region)region=S.toolkit.filters.region(job,w,h);
                    custom(quad,step,input,w,h,clip,region);
                }else bind(quad,step,input,step.ink?(original||input):null,panel,w,h,clip);
                if(!step.horizontal)original=null;
                if(target)input=target.texture;
            }
        }
        reclaim();
        return true;
    }
    return {update,route};
}
