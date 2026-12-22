// Drive each transition through two screen clicks on the original UI Toolkit
// controls. The reference player uses these controls' value setters.
// Count ten complete simulation updates. Start runs before the first step.
// Dropdown clicks commit after the step, as do changes in Unity LateUpdate.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const rows=[
        ["Arch","Shapes","Arch"],
        ["Bounce House","Shapes","BounceHouse"],
        ["Bounciness","Shapes","Bounciness"],
        ["Card House","Shapes","CardHouse"],
        ["Chain Shape","Shapes","ChainShape"],
        ["Chain Shape Deform","Shapes","ChainShapeDeform"],
        ["Contact Manifold","Shapes","ContactManifold"],
        ["Conveyor Belt","Shapes","ConveyorBelt"],
        ["Custom Filter","Shapes","CustomFilter"],
        ["Explode","Shapes","Explode"],
        ["Friction","Shapes","Friction"],
        ["Modify Geometry","Shapes","ModifyGeometry"],
        ["Rolling Resistance","Shapes","RollingResistance"],
        ["Shape Distance","Shapes","ShapeDistance"],
        ["Shape Stack","Shapes","ShapeStack"],
        ["Stuck Inside","Shapes","StuckInside"],
        ["Wind","Shapes","Wind"],
        ["Ball And Chain","Joints","BallAndChain"],
        ["Desk Lamp","Joints","DeskLamp"],
        ["Distance Joint","Joints","DistanceJoint"],
        ["Doohickey","Joints","Doohickey"],
        ["Driving","Joints","Driving"],
        ["Ignore Joint","Joints","IgnoreJoint"],
        ["Many Prismatics","Joints","ManyPrismatics"],
        ["Pinball","Joints","Pinball"],
        ["Scale Ragdoll","Joints","ScaleRagdoll"],
        ["Scissor Lift","Joints","ScissorLift"],
        ["Slider Joint","Joints","SliderJoint"],
        ["Soft Body","Joints","SoftBody"],
        ["User Joint","Joints","UserJoint"],
        ["Wheel Joint","Joints","WheelJoint"],
        ["Fragmenting","Advanced","Fragmenting"],
        ["Geometry Islands","Advanced","GeometryIslands"],
        ["Sprite Destruction","Advanced","SpriteDestruction"],
        ["Empty","Custom","EmptyExample"],
        ["Mesh Deformation","Experiments","MeshDeformation"]
    ];
    const step={frameDelta:1/60},intervals=[],arrivals=[];
    let index=0,frame=0,wait=0,previous,manager,selection,done=false;
    function tap(s,el,phase){
        const b=el.bounds;
        if(!(b.width>0&&b.height>0))throw Error('Sandbox control has no layout');
        const x=(b.x+b.width/2)/el.panel.width,y=1-(b.y+b.height/2)/el.panel.height;
        if(!(x>0&&x<1&&y>0&&y<1))throw Error('Sandbox control outside viewport');
        s.pointer(x,y,phase===1);
    }
    function select(s){
        const action=selection;
        const i=action.next++;
        if(i===3){
            const option=s.nodes.find(n=>s.active(n)&&n.element?.dropdownSelect&&n.element.text===action.label);
            if(!option)throw Error('No choice for '+action.label);
            action.row=option.element;
        }
        if(i<6){tap(s,i<3?action.menu:action.row,i%3);return false}
        if(action.menu.value!==action.label)throw Error('Selection failed for '+action.label);
        selection=null;
        return true;
    }
    function read(s){
        const b=s.core2D,world=b.PhysicsGlobal_GetDefaultWorld(),c=b.PhysicsWorld_GetCounters(world);
        const bodies=b.PhysicsWorld_GetBodies(world,2).m_Buffer.values;
        const count=Math.min(8,bodies.length),sampled=[];
        for(let i=0;i<count;i++){
            const id=bodies[count===1?0:Math.floor((bodies.length-1)*i/(count-1))];
            const p=b.PhysicsBody_GetPosition(id),d=b.PhysicsBody_GetRotation(id).direction;
            sampled.push(p.x,p.y,d.x,d.y);
        }
        let active=0,old=0;
        for(const node of s.nodes){
            if(!node||node.dead||!s.active(node))continue;
            for(const obj of node.scripts||[]){
                if(obj.$type===rows[index][2])active++;
                else if(rows.some(r=>r[2]===obj.$type))old++;
            }
        }
        return [index,rows[index][2],c.m_BodyCount,c.m_ShapeCount,c.m_JointCount,c.m_ContactCount,active,old,...sampled];
    }
    return function(s){
        if(done||s.loadingScene||s.waitingForRender)return step;
        if(!manager){
            manager=s.nodes.flatMap(n=>n.scripts||[]).find(x=>x.$type==='SandboxManager');
            if(!manager)throw Error('Missing Sandbox manager');
        }
        const now=Number(getRealTimeNanos());
        if(previous!=null)intervals.push(Math.round((now-previous)/1000));
        previous=now;
        if(selection&&!select(s))return step;
        const [label,group,scene]=rows[index],active=manager.m_SceneManifest['<LoadedSceneName>k__BackingField'];
        if(active!==label){
            if(manager.m_SceneCategories?.value===group&&!selection&&manager.m_Scenes.value!==label){
                selection={menu:manager.m_Scenes,label,next:0};select(s);return step;
            }
            if(++wait>120||frame)throw Error('Waiting for '+scene+' in '+active);
            return step;
        }
        if(frame++ < (index===0?9:10))return step;
        if(manager.m_Scenes.value!==label||manager.m_SceneCategories.value!==group||s.exceptionCount)
            throw Error('Sandbox selection incomplete at '+scene);
        print('[PolySpecs] Sandbox visit '+JSON.stringify(read(s)));
        arrivals.push(intervals.length);
        wait=frame=0;
        if(++index===rows.length){
            done=true;
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Sandbox arrivals '+JSON.stringify(arrivals));
            for(let i=0;i<intervals.length;i+=64)
                print('[PolySpecs] Sandbox intervals '+i+' '+JSON.stringify(intervals.slice(i,i+64)));
            print('[PolySpecs] Sandbox | '+index+' selections sampled PASS');
        }else{
            const [next,group]=rows[index];
            const categories=manager.m_SceneCategories,examples=manager.m_Scenes;
            selection=categories.value!==group?{menu:categories,label:group,next:0}:{menu:examples,label:next,next:0};
            select(s);
        }
        return step;
    };
})();
