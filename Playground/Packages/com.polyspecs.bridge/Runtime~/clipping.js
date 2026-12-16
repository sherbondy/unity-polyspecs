// Convert nested RectMask2D bounds into half-planes in the graphic's space.
// Hit tests and rendering both use the current RectTransforms, after scrolling.
function polyClipping(M,S,local,graphics){
    const {v,rotate,mul,div,sub,inv}=M;
    const at=id=>S.map[id];
    const groups=new Set(),parents=new Map(),clips=new Set();
    const parent=n=>at(n.parent),zero=()=>({x:0,y:0,width:0,height:0});
    const enabled=c=>c&&c.$enabled!==false&&!c.$dead&&!c.$node.dead&&S.active(c.$node);
    const same=(a,b)=>b&&a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;
    const graphic=n=>S.component(n,'UI.Graphic');
    const hook=(x,key)=>S.doc.types?.[x.$type]?.['$'+key];
    function root(n,sorting=false){
        let last;
        for(let t=n;t;t=parent(t))if(t.ui?.canvas&&t.components.Canvas?.$enabled){
            last=t;
            if(sorting&&t.ui.overrideSorting)break;
        }
        return last;
    }
    // RectMask2D works in root canvas space. Project directly along the
    // parent chain to keep the result independent of the XR panel's scale.
    function inCanvas(n,base,p){
        if(!base)return S.project(n,p);
        for(let t=n;t!==base;t=parent(t)){
            p=M.add(t.p,rotate(t.q,mul(t.s,p)));
        }
        return p;
    }
    function area(n,base,axisAligned){
        const [x,y,w,h]=n.rect;
        const corner=(a,b)=>inCanvas(n,base,v(a,b,0));
        const a=corner(x,y),b=corner(x+w,y+h);
        if(!axisAligned)return {x:a.x,y:a.y,width:b.x-a.x,height:b.y-a.y};
        const c=corner(x+w,y),d=corner(x,y+h);
        const left=Math.min(a.x,b.x,c.x,d.x),bottom=Math.min(a.y,b.y,c.y,d.y);
        return {x:left,y:bottom,width:Math.max(a.x,b.x,c.x,d.x)-left,height:Math.max(a.y,b.y,c.y,d.y)-bottom};
    }
    function chain(n,include=false){
        const result=[];
        for(let t=n;t;t=parent(t)){
            const c=t.components['UI.RectMask2D'];
            if((include||t!==n)&&enabled(c))result.push(c);
            if(t.ui?.overrideSorting&&t.components.Canvas?.$enabled)break;
        }
        return result;
    }
    function canvasRect(n){
        const base=root(n);
        return base?area(n,base,false):zero();
    }
    function intersect(masks){
        let lo=-Infinity,hi=Infinity,bottom=-Infinity,top=Infinity;
        for(const c of masks){
            const n=c.$node,r=canvasRect(n),p=n.ui.mask.padding;
            lo=Math.max(lo,r.x+p[0]);hi=Math.min(hi,r.x+r.width-p[2]);
            bottom=Math.max(bottom,r.y+p[1]);top=Math.min(top,r.y+r.height-p[3]);
        }
        return masks.length&&hi>lo&&top>bottom?{x:lo,y:bottom,width:hi-lo,height:top-bottom}:null;
    }
    function overlaps(a,b){
        return a.x+a.width>b.x&&a.x<b.x+b.width&&a.y+a.height>b.y&&a.y<b.y+b.height;
    }
    function updateCull(n,next){
        const u=n.ui;
        if(!!u.cull===next)return;
        u.cull=next;
        S.canvasUpdates?.cull(n,next);
    }
    function route(x,name,args){
        const id=hook(x,name);
        if(Number.isInteger(id))return S.run(id,[x,...args]);
        return effect(name,x,args);
    }
    function effect(name,x,args){
        const [a,b]=args,n=x.$node,u=n.ui;
        switch(name){
            case 'get_gameObject':return S.component(n,'GameObject');
            case 'get_rectTransform':return S.component(n,'Transform');
            case 'RecalculateClipping':return connect(n,true);
            case 'RecalculateMasking':S.ui.masks?.mark();S.canvasUpdates?.dirty(x,'SetMaterialDirty');return;
            case 'SetClipRect':case 'EnableRectClipping':
                u.clipRect=name==='EnableRectClipping'||b?{...a}:null;return;
            case 'DisableRectClipping':u.clipRect=null;return;
            case 'get_hasRectClipping':return +!!u.clipRect;
            case 'get_hasMoved':return +(u.clipPosition!==position(n));
            case 'get_isMask':return +!!u.isMask;
            case 'set_isMask':u.isMask=!!a;return;
            case 'set_isMaskingGraphic':u.isMasking=!!a;return;
            case 'get_isMaskingGraphic':return +!!u.isMasking;
            case 'get_clippingSoftness':return M.v2(u.softX||0,u.softY||0);
            case 'SetClipSoftness':case 'set_clippingSoftness':u.softX=a.x;u.softY=a.y;return;
            case 'Cull':updateCull(n,!b||!overlaps(a,area(n,root(n),true)));return;
        }
        throw Error('Unknown clip operation '+name);
    }
    function position(n){
        const w=S.world(n);
        return [w.p.x,w.p.y,w.p.z,w.q.x,w.q.y,w.q.z,w.q.w,w.s.x,w.s.y,...n.rect].join('|');
    }
    function member(c,x,on){
        if(!x)return;
        const m=c.$node.ui.mask;
        if(on)m.targets.add(x);
        else {
            route(x,'SetClipRect',[zero(),0]);
            m.targets.delete(x);
        }
        m.force=true;
    }
    function connect(n,force=false){
        const x=graphic(n),prior=parents.get(n);
        // Changing maskable dirties the material, but clip membership
        // changes on a hierarchy notification or RecalculateClipping.
        const candidate=n.visible&&enabled(x)?chain(n)[0]:null;
        if(!force&&candidate===n.ui.clipCandidate)return;
        n.ui.clipCandidate=candidate;
        const owner=n.ui.maskable!==false?candidate:null;
        if(prior&&prior!==owner){
            if(!prior.$node.dead)member(prior,x,false);
            parents.delete(n);
            updateCull(n,false);
        }
        if(owner&&(force||prior!==owner)){
            parents.set(n,owner);member(owner,x,true);
        }
    }
    function soften(c){
        const m=c.$node.ui.mask;
        for(const x of Array.from(m.targets))if(!x.$dead&&!x.$node.dead)
            route(x,'SetClipSoftness',[M.v2(...m.softness)]);
    }
    function perform(c){
        const n=c.$node,m=n.ui.mask;
        if(!root(n)||m.processing)return;
        m.processing=true;
        try{
            const intersection=intersect(chain(n,true));
            const rect=intersection||zero(),changed=!same(rect,m.last);
            const force=m.force;
            m.force=false;m.last=rect;
            for(const x of Array.from(m.targets)){
                const t=x.$node;
                if(t.dead||x.$dead){m.targets.delete(x);continue}
                const builtIn=graphic(t)===x;
                if(changed||force)route(x,'SetClipRect',[{...rect},+!!intersection]);
                if(builtIn&&(changed||!force||t.ui.clipPosition!==position(t)))
                    route(x,'Cull',[{...rect},+!!intersection]);
                if(builtIn)t.ui.clipPosition=position(t);
            }
            soften(c);
        }finally{m.processing=false}
    }
    function refresh(){
        if(!groups.size&&!parents.size&&!clips.size)return;
        for(const [n] of parents)if(!S.active(n))connect(n);
        for(const n of graphics)if(n.ui.ray!==undefined)connect(n);
        for(const c of Array.from(groups))if(enabled(c))perform(c);
        for(const c of Array.from(clips))if(enabled(c))route(c,'PerformClipping',[]);
    }
    function dispose(n){
        const c=n.components['UI.RectMask2D'];
        if(c){
            groups.delete(c);
            for(const x of Array.from(n.ui.mask.targets))if(!x.$node.dead){
                member(c,x,false);
                if(parents.get(x.$node)===c){parents.delete(x.$node);updateCull(x.$node,false)}
            }
        }
        parents.delete(n);
        for(const m of groups)for(const x of m.$node.ui.mask.targets)if(x.$node===n)m.$node.ui.mask.targets.delete(x);
        for(const x of clips)if(x.$node===n)clips.delete(x);
    }
    function notify(mask,stencil){
        if(stencil)S.ui.masks?.mark();
        const name=stencil?'RecalculateMasking':'RecalculateClipping';
        const visit=t=>{
            if(!S.active(t))return;
            const g=graphic(t);
            if(g&&t.ui?.ray!==undefined)route(g,name,[]);
            for(const x of t.scripts||[])if(x!==g&&Number.isInteger(hook(x,name)))route(x,name,[]);
            for(const child of S.childNodes(t))visit(child);
        };
        for(const t of S.childNodes(mask.$node))visit(t);
    }
    function api(type,name,x,args){
        const n=x?.$node,m=n?.ui?.mask,[a,b]=args;
        if(type==='UI.IClippable'||type==='UI.IMaskable')return route(x,name,args);
        if(type==='CanvasRenderer'||type==='UI.MaskableGraphic')return effect(name,x,args);
        if(type==='UI.ClipperRegistry'){
            if(name==='get_instance')return registry;
            if(name==='Cull')return refresh();
            if(a?.$type==='UI.RectMask2D'){
                if(name==='Register')groups.add(a);else groups.delete(a);
            }else if(name==='Register')clips.add(a);else clips.delete(a);
            return;
        }
        if(name==='FindCullAndClipWorldRect'){
            const rect=intersect(a);
            S.write(b,+!!rect);return rect||zero();
        }
        if(type==='UI.MaskUtilities'){
            switch(name){
                case 'Notify2DMaskStateChanged':return notify(a,false);
                case 'NotifyStencilStateChanged':return notify(a,true);
                case 'GetRectMaskForClippable':return chain(a.$node)[0]||null;
                case 'GetRectMasksForClip':b.length=0;b.push(...chain(a.$node,true).reverse());return;
                case 'FindRootSortOverrideCanvas':return root(a.$node,true)?.components.Transform||null;
                case 'IsDescendantOrSelf':
                    if(a)for(let t=b?.$node;t;t=parent(t))if(t===a.$node)return 1;
                    return 0;
                case 'GetStencilDepth':{
                    let count=0;
                    if(a===b)return 0;
                    for(let t=parent(a.$node);t;t=parent(t)){
                        if(enabled(t.components['UI.Mask'])&&enabled(graphic(t)))count++;
                        if(t===b?.$node)break;
                    }
                    return count;
                }
            }
        }
        switch(name){
            case 'get_padding':return M.q(...m.padding);
            case 'set_padding':m.padding=[a.x,a.y,a.z,a.w];notify(x,false);return;
            case 'get_softness':return M.v2(...m.softness);
            case 'set_softness':m.softness=[Math.max(0,a.x),Math.max(0,a.y)];notify(x,false);return;
            case 'get_canvasRect':return canvasRect(n);
            case 'get_rectTransform':return n.components.Transform;
            case 'IsRaycastLocationValid':
                if(!enabled(x))return 1;
                return S.canvasSpace.call('RectTransformUtility','RectangleContainsScreenPoint',null,
                    [n.components.Transform,a,b,m.rectOnly?null:M.q(...m.padding)]);
            case 'PerformClipping':
                if(type==='UI.IClipper'&&x.$type!=='UI.RectMask2D')return route(x,name,[]);
                for(const item of graphics)if(item.ui.ray!==undefined)connect(item);
                return perform(x);
            case 'UpdateClipSoftness':return soften(x);
            case 'AddClippable':return member(x,a,true);
            case 'RemoveClippable':return member(x,a,false);
            case 'get_graphic':return graphic(n);
            case 'MaskEnabled':return +(!!enabled(x)&&!!graphic(n));
            case 'get_showMaskGraphic':return +!!m.show;
            case 'set_showMaskGraphic':m.show=!!a;S.ui.masks?.mark();return;
            case 'GetModifiedMaterial':
                S.ui.masks?.mark();return a;
        }
        throw Error('Unknown mask operation '+type+'.'+name);
    }
    const registry={$type:'UI.ClipperRegistry'};
    function attach(n,u,existing){
        const mask=u.mask={...u.mask};
        const c=mask.component=existing||S.attach(n,mask.rectOnly?'UI.Mask':'UI.RectMask2D');
        c.$enabled=mask.enabled!==false;
        mask.padding=mask.padding||[0,0,0,0];
        mask.softness=mask.softness||[0,0];
        if(mask.rectOnly){
            u.isMask=u.isMasking=c.$enabled;
        }else{
            mask.targets=new Set();
            groups.add(c);
        }
    }
    function bounds(n){
        const p=n.ui.mask.padding,r=n.rect;
        return [r[0]+p[0],r[1]+p[1],r[0]+r[2]-p[2],r[1]+r[3]-p[3]];
    }
    function contains(n,point){
        if(n.ui.maskable===false||n.ui.overrideSorting)return true;
        for(let t=at(n.parent);t;t=at(t.parent)){
            if(t.ui?.overrideSorting&&!t.ui.mask?.component.$enabled)break;
            if(!t.ui?.mask?.component.$enabled)continue;
            const p=local(t,point),b=bounds(t);
            if(p.x<b[0]||p.y<b[1]||p.x>b[2]||p.y>b[3])return false;
            if(t.ui.overrideSorting)break;
        }
        return true;
    }
    function display(n){
        const u=n.ui,r=n.rect;
        u.planes=null;
        if(u.mask?.component.$enabled&&!u.mask.bit&&u.mask.show===false)return false;
        if(u.maskable===false&&!u.clipRect)return true;
        let w,axisX,axisY,planes=null;
        const dx=u.draw?.[0]??1,dy=u.draw?.[1]??1,ox=u.draw?.[2]||0,oy=u.draw?.[3]||0;
        // CanvasRenderer clip rects are in the outer canvas coordinate
        // system. Transform a unit basis once, including reflections and
        // rotations, then test and clip in the graphic's own space.
        if(u.clipRect&&n.parts){
            const canvas=root(n),r0=u.clipRect;
            const p=inCanvas(n,canvas,v()),a=sub(inCanvas(n,canvas,v(1,0)),p),b=sub(inCanvas(n,canvas,v(0,1)),p);
            const edges=[r0.x,r0.y,r0.x+r0.width,r0.y+r0.height];
            if(r0.width<=0||r0.height<=0)return false;
            for(let j=0;j<4;j++){
                const k=j%2?'y':'x',sign=j<2?1:-1,soft=Math.max(0,(j%2?u.softY:u.softX)||0);
                const x=sign*a[k],y=sign*b[k],z=sign*(p[k]-edges[j]);
                const start=x*r[0]+y*r[1]+z,w=x*r[2],h=y*r[3];
                if(start+Math.max(0,w)+Math.max(0,h)<=.00001)return false;
                if(start+Math.min(0,w)+Math.min(0,h)>=soft-.0001)continue;
                if(!planes)planes=[];
                if(soft){
                    if(!planes.feather)planes.feather=[];
                    planes.feather[planes.length/3]=soft;
                }
                planes.push(x*dx,y*dy,z+x*ox+y*oy);
            }
        }
        // UI refresh resolves the nearest active ancestor mask once for
        // all siblings. Pointer queries still follow the live hierarchy.
        for(let t=n.clipAncestor;t;t=t.clipAncestor){
            if(!t.ui.mask.rectOnly&&n.parts&&(u.clipRect||parents.has(n)))continue;
            // Keep the cheap reject for offscreen RectMask2D rows. Plane
            // clipping also supports mesh readback on partially visible rows.
            // Stencil handles curved image shapes and partial glyphs.
            if(t.ui.mask.bit&&(n.label?S.adapter.maskedText!==false:t.ui.mask.rectOnly))continue;
            if(!w){
                w=S.world(n);
                axisX=rotate(w.q,v(w.s.x,0,0));axisY=rotate(w.q,v(0,w.s.y,0));
            }
            const space=S.world(t),q=inv(space.q);
            if(Math.abs(space.s.x*space.s.y)<1e-18)return false;
            const convert=a=>div(rotate(q,a),space.s);
            const p=convert(sub(w.p,space.p)),a=convert(axisX),b=convert(axisY),limits=bounds(t);
            if(limits[0]>=limits[2]||limits[1]>=limits[3])return false;
            for(let j=0;j<4;j++){
                const k=j%2?'y':'x',sign=j<2?1:-1;
                const x=sign*a[k],y=sign*b[k],z=sign*(p[k]-limits[j]);
                const base=x*r[0]+y*r[1]+z,spanX=x*r[2],spanY=y*r[3];
                if(base+Math.max(0,spanX)+Math.max(0,spanY)<=.00001)return false;
                if(base+Math.min(0,spanX)+Math.min(0,spanY)>=-.0001)continue;
                // Native Lens text is a single visual. Cull the line before its
                // glyphs escape the viewport, leaving its alignment unchanged.
                if(n.label){
                    const inset=Math.max(0,(r[3]-n.label.size)/2);
                    if(base+Math.min(0,spanX)+Math.min(0,spanY)+Math.abs(y)*inset<-.0001)return false;
                }
                if(n.parts){
                    if(!planes)planes=[];
                    planes.push(x*dx,y*dy,z+x*ox+y*oy);
                }
            }
        }
        u.planes=planes;return true;
    }
    return {attach,contains,display,refresh,dispose,api,connect,notify};
}

// Sutherland-Hodgman clipping per source triangle preserves sliced borders,
// packed sprite UVs and the original winding. Never mutate a shared mesh.
function polyClipMesh(mesh,planes,volume=false){
    const step=volume?4:3,feather=!volume&&planes.feather;
    const input=mesh.stride||8,stride=feather?Math.max(12,input):input;
    const vertices=[],indices=[];
    function read(i){
        const a=mesh.vertices.slice(i*input,i*input+input);
        if(input>=stride)return a;
        return [...a,1,1,1,1];
    }
    // Split once at the outer edge. A second cut at the inner edge
    // preserves an opaque interior even on two-triangle image quads.
    function slice(polygon,j,offset=0,outside=false){
        const a=planes[j],b=planes[j+1],z=volume?planes[j+2]:0,c=planes[j+step-1]-offset;
        const next=[];
        let last=polygon[polygon.length-1],d=a*last[0]+b*last[1]+z*last[2]+c;
        for(const point of polygon){
            const h=a*point[0]+b*point[1]+z*point[2]+c;
            if((d>0&&h<0)||(d<0&&h>0)){
                const f=d/(d-h),p=[];
                for(let i=0;i<stride;i++)p.push(last[i]+(point[i]-last[i])*f);
                next.push(p);
            }
            if(outside?h<=0:h>=0)next.push(point);
            d=h;last=point;
        }
        return next;
    }
    function emit(polygon){
        const index=vertices.length/stride;
        if(index+polygon.length>65535)return false;
        for(const p of polygon){
            const start=vertices.length;
            vertices.push(...p);
            if(feather)for(let i=0;i<feather.length;i++)if(feather[i]>0){
                const d=p[0]*planes[i*3]+p[1]*planes[i*3+1]+planes[i*3+2];
                vertices[start+11]*=Math.max(0,Math.min(1,d/feather[i]));
            }
        }
        for(let i=2;i<polygon.length;i++)indices.push(index,index+i-1,index+i);
        return true;
    }
    for(let t=0;t<mesh.indices.length;t+=3){
        let polygon=[read(mesh.indices[t]),read(mesh.indices[t+1]),read(mesh.indices[t+2])];
        for(let j=0;polygon.length>=3&&j<planes.length;j+=step)polygon=slice(polygon,j);
        if(polygon.length<3)continue;
        if(!feather){if(!emit(polygon))return null;continue}
        let parts=[polygon];
        for(let i=0;i<feather.length;i++){
            const width=feather[i];if(!width)continue;
            const next=[];
            for(const p of parts){
                const inside=slice(p,i*3,width);
                if(inside.length>=3)next.push(inside);
                if(inside.length===p.length&&inside.every((v,k)=>v===p[k]))continue;
                const outside=slice(p,i*3,width,true);
                if(outside.length>=3)next.push(outside);
            }
            parts=next;
        }
        for(const p of parts)if(!emit(p))return null;
    }
    if(!indices.length)return null;
    return stride===8?{vertices,indices}:{vertices,indices,stride};
}
