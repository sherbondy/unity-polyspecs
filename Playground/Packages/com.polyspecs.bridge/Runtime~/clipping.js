// Convert nested RectMask2D bounds into half-planes in the graphic's space.
// Hit tests and rendering both use the current RectTransforms, after scrolling.
function polyClipping(M,S,local){
    const {v,rotate,mul,div,sub,inv}=M;
    const at=id=>S.map[id];
    function attach(n,u){
        const mask=u.mask={...u.mask};
        const c=mask.component=S.attach(n,mask.rectOnly?'UI.Mask':'UI.RectMask2D');
        c.$enabled=mask.enabled!==false;
        mask.padding=mask.padding||[0,0,0,0];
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
        if(u.maskable===false)return true;
        let w,axisX,axisY,planes=null;
        const dx=u.draw?.[0]??1,dy=u.draw?.[1]??1,ox=u.draw?.[2]||0,oy=u.draw?.[3]||0;
        // UI refresh resolves the nearest active ancestor mask once for
        // all siblings. Pointer queries still follow the live hierarchy.
        for(let t=n.clipAncestor;t;t=t.clipAncestor){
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
    return {attach,contains,display};
}

// Sutherland-Hodgman clipping per source triangle preserves sliced borders,
// packed sprite UVs and the original winding. Never mutate a shared mesh.
function polyClipMesh(mesh,planes,volume=false){
    const step=volume?4:3;
    const stride=mesh.stride||8;
    const vertices=[],indices=[],read=i=>mesh.vertices.slice(i*stride,i*stride+stride);
    for(let t=0;t<mesh.indices.length;t+=3){
        let polygon=[read(mesh.indices[t]),read(mesh.indices[t+1]),read(mesh.indices[t+2])];
        for(let j=0;polygon.length>=3&&j<planes.length;j+=step){
            const a=planes[j],b=planes[j+1],z=volume?planes[j+2]:0,c=planes[j+step-1],next=[];
            let last=polygon[polygon.length-1],d=a*last[0]+b*last[1]+z*last[2]+c;
            for(const point of polygon){
                const h=a*point[0]+b*point[1]+z*point[2]+c;
                if((d>0&&h<0)||(d<0&&h>0)){
                    const f=d/(d-h),p=[];
                    for(let i=0;i<stride;i++)p.push(last[i]+(point[i]-last[i])*f);
                    next.push(p);
                }
                if(h>=0)next.push(point);
                d=h;last=point;
            }
            polygon=next;
        }
        if(polygon.length<3)continue;
        const index=vertices.length/stride;
        if(index+polygon.length>65535)return null;
        for(const point of polygon)vertices.push(...point);
        for(let i=2;i<polygon.length;i++)indices.push(index,index+i-1,index+i);
    }
    if(!indices.length)return null;
    return stride===8?{vertices,indices}:{vertices,indices,stride};
}
