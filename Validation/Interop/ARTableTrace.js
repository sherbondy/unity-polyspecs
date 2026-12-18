// Deterministic horizontal tabletop. This private test substitutes the
// plane sensor only. Input, hit testing, mesh generation, callbacks and
// placement run in the exported game. The anchor service stays native.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let started=false,done=false,kind,plane,selection,measured=0,checks=0;
    const v2=(x,y)=>({x,y}),v=(x,y,z)=>({x,y,z});
    const placements=[];
    let viewer=0;
    const block=n=>n.name.startsWith('Tile-')&&!n.prefab&&n.active&&!n.dead;
    const fields=Object.freeze(['single','multiple','anchors','events']);
    const fail=why=>{throw Error('Plane replay '+kind+' '+why)};
    function check(ok,why){if(!ok)fail(why);checks++}
    function table(revision){
        const radius=revision===1?1.2:1.38;
        return {id:41,alignment:100,revision,classifications:256,center:v2(0,0),size:v2(radius*2,2.4),
            pose:{position:v(0,-.35,1.32),rotation:{x:0,y:0,z:0,w:1}},
            boundary:[v2(-radius,-1.2),v2(-radius,1.2),v2(radius,1.2),v2(radius,-1.2)]};
    }
    return (s,submit)=>{
        if(done)return;
        const f=s.time.frameCount;
        if(!started){
            const named=s.nodes.find(n=>n.prefab&&n.name.startsWith('Tile-'));
            kind=named?.name.slice(5);
            check(fields.includes(kind),'scene');
            const provider=s.adapter.environment?.planes;
            check(!!provider,'plane provider');
            // Build the fixture only in this validation extension. The
            // pointer and both hands use the same measured world pose.
            provider.scan=()=>plane?[plane]:[];
            provider.cast=()=>null;
            started=true;
            print('[PolySpecs] Plane replay source | controlled table | '+kind);
        }
        if(f===10)plane=table(1);
        if(f===38)plane=table(2);
        if(f>14&&f<137){
            const active=s.nodes.find(n=>n.name.startsWith('Surface-')&&!n.prefab&&!n.dead);
            check(active&&s.active(active),'missing tracked object '+f);
            const filter=s.component(active,'MeshFilter');
            const mesh=s.call('MeshFilter','get_sharedMesh',filter,[]);
            check(mesh&&s.call('Mesh','get_vertexCount',mesh,[])===4,'geometry '+f);
            check(s.call('Mesh','get_uv2',mesh,[]).length===4,'secondary UV '+f);
            check(s.call('Mesh','get_triangles',mesh,[]).length===6,'indices '+f);
            const width=Math.max(...mesh.vertices.map(p=>Math.abs(p.x)));
            check(Math.abs(width-(f>38?1.38:1.2))<.001,'width '+width);
            if(s.adapter.viewer){
                const eye=s.adapter.viewer().eye,p=s.unityWorld(s.map[s.doc.camera]).p;
                if(Math.hypot(p.x-eye.x,p.y-eye.y,p.z-eye.z)>.0001)fail('viewer origin');
                viewer++;
            }
            measured++;
        }
        // A touch through the camera, then a left-hand and a right-hand
        // press. Separate projected screen coordinates from hand rays.
        const turns=[{slot:0,x:.5},{slot:1,x:.39},{slot:2,x:.61}];
        for(let i=0;i<turns.length;i++){
            const t=turns[i],elapsed=f-(23+i*36);
            if(elapsed<0||elapsed>23)continue;
            const direction=(t.slot===1?-1:t.slot===2?1:0);
            const held=elapsed>=5&&elapsed<=7;
            if(elapsed<=11)submit({slot:t.slot,x:t.x,y:.29,held,mode:t.slot?1:0,
                strength:+held,ray:[.31*direction,.1,.16,0,-.45,1.12]});
            if(elapsed===12)submit({slot:t.slot,cancel:true});
            if(elapsed===20){
                const tiles=s.nodes.filter(block);
                check(tiles.length===((kind==='multiple'||kind==='anchors')?i+1:1),'tile count '+i+' '+tiles.length);
                const p=s.unityWorld(tiles[tiles.length-1]).p;
                if(kind==='events'||kind==='anchors'){
                    if(direction)check(Math.abs(p.x-direction*.31)<.025,'raw ray '+i+' '+p.x);
                    check(Math.abs(p.y-(kind==='events'?-.325:-.35))<.03,'surface height '+p.y);
                }else{
                    check(direction?direction*p.x>.03:Math.abs(p.x)<.03,'viewport '+i+' '+p.x);
                    check(Math.abs(p.y+.35)<.003,'screen height '+p.y);
                }
                const mm=Math.round;
                check(p.z>.12&&p.z<2.53,'inside depth '+i+' '+p.z);
                if(!direction)check(Math.abs(p.x)<.03,'screen center '+p.x);
                else if(kind==='events'||kind==='anchors')check(Math.abs(p.z-1.28)<.025,'ray depth '+p.z);
                placements.push([f,tiles.length,mm(p.x*1000),mm(p.y*1000),mm(p.z*1000)]);
                selection=tiles[0];
            }
        }
        if(f===137)plane=null;
        if(f===149){
            check(!s.nodes.some(n=>n.name.startsWith('Surface-')&&!n.prefab&&!n.dead),'lost plane');
            if(kind==='events')check(selection.dead,'child removal');
            else check(!selection.dead,'independent placement');
            let readback=null;
            if(kind==='single'){
                const observer=s.nodes.find(n=>n.name==='XR Origin').scripts.find(c=>c.$type==='SurfaceReadback');
                readback=['first','resized','gone','hits','tracked','removed','error'].map(k=>observer[k]);
                check(String(readback)==='1,1,1,2,1,1,0','provider '+readback);
            }
            check(s.exceptionCount===0,'managed exception');
            const intervals=s.host.flushIntervals();
            print('[PolySpecs] Surfaces report '+JSON.stringify({kind,frame:f,intervals,viewer,checks,measured,placements,readback,
                source:'controlled table',faults:s.exceptionCount,finished:1}));
            print('[PolySpecs] Surfaces concluded');
            done=true;
        }
    };
})();
