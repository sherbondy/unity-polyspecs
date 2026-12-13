// Lens-only stencil operations. Readers use the intersection of all
// parent bits. A pair of colorless draws encloses each writer's subtree.
// The two passes share the source graphic's mesh, transform and texture.
function polyCanvasStencil(child,texture){
    function state(item,read,write=0,clear=false){
        const pass=item.pass;
        if(item.stencilPass===pass&&item.read===read&&item.write===write)return;
        const value=pass.stencilState;
        value.enabled=!!(read||write);
        value.readMask=read;value.writeMask=write;
        value.referenceValue=read|(clear?0:write);
        value.stencilCompareFunction=read?StencilFunction.Equal:StencilFunction.Always;
        value.depthStencilPassOperation=write?StencilOperation.Replace:StencilOperation.Keep;
        pass.stencilState=value;
        item.stencilPass=pass;item.read=read;item.write=write;
    }
    function marker(parent,close){
        const visual=child(parent,close?'End mask':'Begin mask').createComponent('Component.RenderMeshVisual');
        const mat=script.stencil.clone(),pass=mat.mainPass;
        pass.colorMask=new vec4b(false,false,false,false);
        pass.depthWrite=false;pass.depthTest=false;
        pass.blendMode=BlendMode.Normal;
        visual.mainMaterial=mat;
        return {visual,mat,pass,close};
    }
    function viewport(gate,n){
        const r=n.rect,p=n.ui.mask.padding;
        const x=r[0]+p[0],y=r[1]+p[1],right=r[0]+r[2]-p[2],top=r[1]+r[3]-p[3];
        if(x>=right||y>=top)return null;
        const last=gate.corners;
        if(last&&last[0]===x&&last[1]===y&&last[2]===right&&last[3]===top)return gate.mesh;
        gate.corners=[x,y,right,top];
        const b=gate.builder||(gate.builder=new MeshBuilder([
            {name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}]));
        b.topology=MeshTopology.Triangles;b.indexType=MeshIndexType.UInt16;
        const vertex=(a,c)=>[a,c,0,0,0,1,0,0];
        if(!b.getVerticesCount()){
            b.appendVerticesInterleaved([...vertex(x,y),...vertex(x,top),...vertex(right,top),...vertex(right,y)]);
            b.appendIndices([0,1,2,0,2,3]);
        }else{
            b.setVertexInterleaved(0,vertex(x,y));b.setVertexInterleaved(1,vertex(x,top));
            b.setVertexInterleaved(2,vertex(right,top));b.setVertexInterleaved(3,vertex(right,y));
        }
        b.updateMesh();return gate.mesh=b.getMesh();
    }
    function update(e,n,doc,textures){
        const u=n.ui,mask=u.mask,bits=u.maskable===false?0:u.stencil||0;
        if(e.text&&script.maskedText){
            if(bits){
                if(!e.glyphs){
                    const mat=script.maskedText.clone(),pass=mat.mainPass;
                    pass.blendMode=BlendMode.PremultipliedAlphaAuto;
                    pass.depthWrite=false;pass.depthTest=e.text.depthTest;
                    e.glyphs={mat,pass};
                    e.text.customMaterial=mat;
                }
                state(e.glyphs,bits);
            }else if(e.glyphs?.read){
                // Keep the text's shader instance. Switching back to the
                // default material can drop its glyph buffer for a frame.
                state(e.glyphs,0);
            }
        }
        for(const part of e.visuals)if(part.pass&&(bits||part.stencilPass))state(part,bits);
        let gate=e.gate;
        if(!mask?.bit){
            if(gate)for(const m of gate.passes)m.visual.enabled=false;
            return;
        }
        const source=mask.rectOnly?e.visuals[0]:null;
        if(!gate){
            const parent=source?source.visual.getSceneObject():e.obj;
            gate=e.gate={passes:[marker(parent,false),marker(parent,true)]};
        }
        const image=source?n.parts[0]:null;
        const id=image?.texture||null;
        const mesh=source?source.visual.mesh:viewport(gate,n);
        const opacity=image?(image.displayColor||image.color).a:1;
        const draw=!!mesh&&(!source||source.drawable)&&opacity>=.001&&(!id||!!textures[id]?.asset);
        for(const m of gate.passes){
            m.visual.enabled=draw;
            if(!draw)continue;
            if(m.mesh!==mesh)m.visual.mesh=m.mesh=mesh;
            if(m.tex!==id){m.tex=id;texture(doc,id,m)}
            if(m.opacity!==opacity){
                m.pass.baseColor=new vec4(1,1,1,.001/opacity);
                m.opacity=opacity;
            }
            const order=m.close?mask.close:mask.open;
            if(m.order!==order)m.visual.setRenderOrder(m.order=order);
            state(m,mask.parentBits,mask.bit,m.close);
        }
    }
    return {update};
}
