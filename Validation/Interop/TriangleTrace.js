function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const triangle=s.find('Triangle'),line=s.find('Outline');
        const mesh=triangle.drawMesh.mesh;
        if(mesh.vertices.length!==3||s.call('Mesh','get_triangles',mesh,[]).join(',')!=='0,1,2')
            throw Error('Triangle indices');
        const points=[[-.24,-.18],[0,.22],[.24,-.18]];
        if(s.lines.call(line,'get_positionCount',[])!==4)throw Error('Line count');
        for(let i=0;i<4;i++){
            const p=s.lines.call(line,'GetPosition',[i]),v=mesh.vertices[i%3],[x,y]=points[i%3];
            if(!Number.isFinite(p.x+p.y+v.x+v.y)||Math.abs(p.x-x)+Math.abs(p.y-y)+Math.abs(v.x-x)+Math.abs(v.y-y)>.00001)
                throw Error('Vertex '+i);
        }
        done=true;
        print('[PolySpecs] Guide triangle uses three vertices and four outline points PASS');
    };
})();
