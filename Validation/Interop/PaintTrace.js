// Exercise real exported custom VisualElements. Observe the payload sent to
// the MeshBuilder, including invalidation and removal during the callback's life.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,previous=null,checked=0;
    function requireState(ok,message){if(!ok)throw Error('Panel paint '+checked+' '+message)}
    function picture(e){
        const nodes=e.paint?.nodes;
        requireState(nodes?.length===1&&nodes[0].active&&!nodes[0].ui.ray,'paint layer '+e.name);
        const b=nodes[0].parts[0].picture;
        requireState(b.stride===12&&b.indices.length%3===0,'triangle list');
        return b;
    }
    return function(s,submit,entries){
        if(done)return;
        const d=s.find('Panel').scripts[0];
        if(!d.phase)return;
        const f=d.phase,g=d.graph,e=d.shape;
        requireState(f===++checked,'phase sequence');
        requireState(d.resolved===2,'direct and indexed data contexts');
        requireState(g.$type==='Bagel.PerfGraph'&&g.ignore&&g.style.$owner===g,'custom element');
        const count=f<6?120:Math.min(120,f-6);
        requireState(g.m_Count===count&&g.bounds.width===840&&g.bounds.height===184,'graph dimensions or samples');
        const b=picture(g);
        requireState(b.vertices.length/12===count*4+8&&b.indices.length===count*6+12,'bars and guides');
        let mask=0;
        for(let i=0;i<count;i++){
            const v=b.vertices,k=i*48,ms=Math.round(Math.abs(v[k+1]-v[k+13])*50/184);
            requireState(ms>=9&&ms<=43&&Math.abs(v[k+24]-v[k]-5.6)<.002,'bar shape');
            mask|=v[k+8]<.5?1:v[k+9]>.7?2:4;
        }
        if(count===120)requireState(mask===7,'three bar colors');
        if(f>=34&&f<40)requireState(!e.paint?.nodes.length,'unsubscribe');
        else if(f>=46&&f<50)requireState(!e.panel&&!e.node&&!e.paint,'detach');
        else{
            const mesh=picture(e);
            requireState(mesh.indices.length>600&&d.lastWidth===(f>=20&&f<56?810:840),'path geometry');
            if(previous&&![20,28,40,50,56].includes(f))requireState(previous===mesh,'unexpected repaint');
            previous=mesh;
        }
        if(f===149&&entries){
            // Probe the real projected panel corners. The CPU geometry
            // comparison alone cannot catch an oversized room-space quad.
            let root=entries[g.paint.nodes[0].id].obj;
            while(root&&root.name!=='Unity world')root=root.getParent();
            requireState(root,'game camera root');
            const stage=root.getParent(),camera=script.getSceneObject().getComponent('Component.Camera');
            let count=0;
            for(let i=0;i<stage.getChildrenCount();i++){
                const child=stage.getChild(i);
                if(child.name!=='Game view')continue;
                const matrix=child.getTransform().getWorldTransform();
                for(const x of [-.5,.5])for(const y of [-.5,.5]){
                    const uv=camera.worldSpaceToScreenSpace(matrix.multiplyPoint(new vec3(x,y,0)));
                    requireState(uv.x>0&&uv.x<1&&uv.y>0&&uv.y<1,'panel clipped');
                    count++;
                }
            }
            requireState(count===4,'projected corners');
            print('[PolySpecs] UI Toolkit | all four projected corners in view PASS');
        }
        if(f===150){
            requireState(d.paints===6&&d.cursor===246,'callback count or graph wrap');
            print('[PolySpecs] UI Toolkit | 120 bars, 4 shapes, 6 paints, 150 frames PASS');
            done=true;
        }
    };
})();
