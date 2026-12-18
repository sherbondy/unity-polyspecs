// The private project has the upstream behaviours, fixtures and prefabs.
// Walk the compiled scene catalog using the same API as a C# SceneManager
// call. Require actual rigidbody state and exercise live IMGUI controls.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let index=0,frame=0,total=0,done=false,gui,initial,controls=0,end=0;
    const marks='abcdefgh';
    let last=null,native=0,script=0;
    function check(ok,reason){if(!ok)throw Error('Physics scene '+index+' at '+frame+' '+reason)}
    return (s,submit)=>{
        const measure=!!s.doc.host?.intervals;
        const mark=key=>print('[PolySpecs] Physics timing | '+key+' '+s.time.frameCount);
        if(done){
            if(measure&&end&&s.time.frameCount-end>=24){
                mark('drained');
                print('[PolySpecs] Physics timing complete PASS');
                end=0;
            }
            return;
        }
        const list=s.doc.scenes,entry=list[index];
        check(s.doc.name===entry.name&&s.scenes.loaded.length===1,'scene ownership');
        if(frame>=2){
            for(const n of s.physical)if(!n.dead&&n.body?.d2&&s.active(n)){
                const w=s.world(n),b=n.body;
                check(Number.isFinite(w.p.x+w.p.y+w.q.w+b.velocity.x+b.velocity.y+b.angular.z),'non-finite response');
            }
            if(frame===2){
                gui=s.nodes.find(n=>!n.dead&&n.control?.immediate);
                if(gui){initial=gui.control.value;controls++}
            }
            if(gui&&frame>=4&&frame<=12){
                const profile=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth);
                const x=gui.p.x/1280*profile.width,y=gui.p.y/1280*profile.width;
                submit({slot:2,x:.5,y:.5,held:frame>=6&&frame<10,ray:[x,y,0,0,0,1]});
                if(frame===12)check(gui.control.value!==initial,'control did not change');
            }
            if(frame===13)submit({slot:2,cancel:true});
            if(frame===25&&entry.name==='Collider2D_CreateMeshDelaunay'){
                // Text and UI can also own procedural meshes. Follow the
                // two source components to the filters they actually drive.
                const pair=[];
                for(const n of s.nodes)if(!n.dead&&s.active(n))for(const c of n.scripts){
                    if(c.$type!=='Collider2D_CreateMeshDelaunay')continue;
                    const mesh=c.m_Mesh,index=+!!c.UseDelaunayMesh;
                    check(!pair[index]&&mesh&&mesh.vertexCount===(index?65:63)&&mesh.parts.length===1&&
                        c.m_MeshFilter?.$node?.drawMesh?.mesh===mesh,'missing collider mesh or filter binding');
                    const indices=mesh.parts[0].indices;
                    check(indices.length===(index?189:183)&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<mesh.vertexCount),
                        'bad triangle indices');
                    let area=0;
                    for(let i=0;i<indices.length;i+=3){
                        const a=mesh.vertices[indices[i]],b=mesh.vertices[indices[i+1]],v=mesh.vertices[indices[i+2]];
                        const signed=(b.x-a.x)*(v.y-a.y)-(b.y-a.y)*(v.x-a.x);
                        check(signed<0,'incorrect triangle winding');
                        area-=signed*.5;
                    }
                    check(Number.isFinite(area)&&Math.abs(area-16.0556716)<.0001,'incorrect collider surface');
                    pair[index]={indices,area};
                }
                check(pair[0]&&pair[1]&&Math.abs(pair[0].area-pair[1].area)<.0001,'collider area changed');
                check(pair[0].indices.some((x,i)=>x!==pair[1].indices[i]),'triangulation unchanged');
            }
        }
        if(frame++<60)return;
        if(measure){
            const counts=s.physics.planar?.steps;
            check(counts,'no Physics2D counters');
            if(last!==counts){native=script=0;last=counts}
            const direct=counts.native-native,managed=counts.script-script;
            check(direct>=0&&managed>=0,'invalid solver counts');
            print('[PolySpecs] Physics steps | '+marks[index]+' '+direct+' '+managed);
            native=counts.native;script=counts.script;
            mark(marks[index]);
        }
        total+=60;frame=0;gui=null;
        if(++index===list.length){
            done=true;end=s.time.frameCount;
            print('[PolySpecs] '+index+' scenes | '+total+' frames | '+controls+' controls | physics catalog PASS');
            return;
        }
        s.call('SceneManagement.SceneManager','LoadScene',null,[list[index].index,0]);
    };
})();
