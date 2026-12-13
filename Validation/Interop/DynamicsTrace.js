// The private project has the upstream behaviours, fixtures and prefabs.
// Walk the compiled scene catalog using the same API as a C# SceneManager
// call. Require actual rigidbody state and exercise live IMGUI controls.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let index=0,frame=0,total=0,done=false,gui,initial,controls=0;
    function check(ok,reason){if(!ok)throw Error('Physics scene '+index+' at '+frame+' '+reason)}
    return (s,submit)=>{
        if(done)return;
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
                const count=s.nodes.filter(n=>!n.dead&&n.drawMesh?.mesh?.vertexCount>0).length;
                check(count===2,'missing procedural meshes');
            }
        }
        if(frame++<60)return;
        total+=60;frame=0;gui=null;
        if(++index===list.length){
            done=true;
            print('[PolySpecs] '+index+' scenes | '+total+' frames | '+controls+' controls | physics catalog PASS');
            return;
        }
        s.call('SceneManagement.SceneManager','LoadScene',null,[list[index].index,0]);
    };
})();
