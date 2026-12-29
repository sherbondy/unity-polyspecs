// A RenderSpriteInstanced call is one ordered submission. Leave the
// original commands and their IDs intact for cameras, masks and scripts.
// The simple unlit path can upload all instances to one Lens mesh.
function polySpriteRun(draws,start,doc,read){
    const first=draws[start],run=first.spriteRun;
    if(!run||run.first!==first||run.count<1||start+run.count>draws.length)return null;
    const part=first.parts[0],asset=doc.meshes[part.mesh];
    if(!asset||asset.color32||asset.runtime?.color32||!part.texture)return null;
    for(let i=start;i<start+run.count;i++){
        const n=draws[i],item=n.parts?.[0],m=n.spriteMatrix;
        if(n.spriteRun!==run||!m||!item||n.parts.length!==1||
            n.layer!==first.layer||n.sortLayer!==first.sortLayer||n.order!==first.order||
            n.renderingLayerMask!==first.renderingLayerMask||n.drawOrder!==first.drawOrder||
            n.sprite!==first.sprite||n.sprite?.incomplete||n.shaderUser||n.onlyCamera||
            n.maskInteraction||n.block||n.stencilRead||n.stencilWrite||n.graphDraw||n.stateBlock||
            !n.visible||n.forceRenderingOff||n.culled||n.flipX||n.flipY||n.paint?.view?.shader||n.paint?.view?.readsBackdrop||
            item.mesh!==part.mesh||item.texture!==part.texture||item.uv||item.passDisabled||item.lit||
            m.m30!==0||m.m31!==0||m.m32!==0||m.m33!==1)return null;
    }
    // Read once per submission. Dynamic sprites may replace the geometry
    // or atlas between frames even when the mesh key stays the same.
    const data=read(doc,part.mesh,null,true),src=data.vertices,ix=data.indices;
    const count=src.length/8;
    if(!count||!ix.length||count*run.count>65535)return null;
    const vertices=[],indices=[];
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let i=0;i<run.count;i++){
        const n=draws[start+i],m=n.spriteMatrix,p=n.parts[0],c=p.displayColor||p.color;
        // Vertices arrive in Lens space. Reflect Z on both sides of
        // Unity's column-vector transform. Using the original matrix
        // preserves shear and signed scale under nonuniform parents.
        const nx=m.m10*m.m21-m.m20*m.m11,ny=m.m20*m.m01-m.m00*m.m21,nz=m.m00*m.m11-m.m10*m.m01;
        const length=Math.sqrt(nx*nx+ny*ny+nz*nz);
        const sign=nx*m.m02+ny*m.m12+nz*m.m22<0?-1:1;
        const scale=length?sign/length:0;
        for(let j=0;j<src.length;j+=8){
            const a=src[j],b=src[j+1],d=-src[j+2];
            const x=m.m00*a+m.m01*b+m.m02*d+m.m03;
            const y=m.m10*a+m.m11*b+m.m12*d+m.m13;
            const z=m.m20*a+m.m21*b+m.m22*d+m.m23;
            x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z);
            x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z);
            vertices.push(x,y,-z,-nx*scale,-ny*scale,nz*scale,src[j+6],src[j+7],c.r,c.g,c.b,c.a);
        }
        for(let k=0;k<ix.length;k++)indices.push(ix[k]+i*count);
    }
    if(!Number.isFinite(x0+y0+z0+x1+y1+z1))return null;
    return {id:first.id,active:true,parent:0,raw:{},visible:true,kind:'SpriteBatch',name:first.name,
        spriteCount:run.count,layer:first.layer,order:first.order,sortLayer:first.sortLayer,
        renderingLayerMask:first.renderingLayerMask,drawOrder:first.drawOrder,
        p:{x:0,y:0,z:0},q:{x:0,y:0,z:0,w:1},s:{x:1,y:1,z:1},
        parts:[{picture:{vertices,indices,stride:12},texture:part.texture,color:{r:1,g:1,b:1,a:1},transparent:true}],
        bounds:{center:[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],size:[x1-x0,y1-y0,z1-z0]}};
}
