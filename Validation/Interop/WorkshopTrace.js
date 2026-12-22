// Drive each transition through two screen clicks on the original UI Toolkit
// controls. The reference player uses these controls' value setters.
// Observe the tenth frame in the destination, including the activation frame.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const rows=[
        ["Arch","Shapes","Arch"],
        ["Bounce House","Shapes","BounceHouse"],
        ["Bounciness","Shapes","Bounciness"],
        ["Chain Shape","Shapes","ChainShape"],
        ["Conveyor Belt","Shapes","ConveyorBelt"],
        ["Custom Filter","Shapes","CustomFilter"],
        ["Double Domino","Shapes","DoubleDomino"],
        ["Friction","Shapes","Friction"],
        ["Modify Geometry","Shapes","ModifyGeometry"],
        ["Rolling Resistance","Shapes","RollingResistance"],
        ["Shape Distance","Shapes","ShapeDistance"],
        ["Shape Stack","Shapes","ShapeStack"],
        ["Stuck Inside","Shapes","StuckInside"],
        ["Ball And Chain","Joints","BallAndChain"],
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
        ["Strandbeest","Joints","Strandbeest"],
        ["Top Down Friction","Joints","TopDownFriction"],
        ["User Joint","Joints","UserJoint"],
        ["Wheel Joint","Joints","WheelJoint"],
        ["Fragmenting","Advanced","Fragmenting"],
        ["Geometry Islands","Advanced","GeometryIslands"],
        ["Slicing","Advanced","Slicing"],
        ["Sprite Destruction","Advanced","SpriteDestruction"],
        ["Empty","Custom","Empty"],
        ["Mesh Deformation","Experiments","MeshDeformation"]
    ];
    const step={frameDelta:1/60},intervals=[],arrivals=[];
    let index=0,frame=0,wait=0,previous,manager,selection,done=false;
    function tap(s,el,phase){
        const b=el.bounds;
        if(!(b.width>0&&b.height>0))throw Error('Workshop control has no layout');
        const x=(b.x+b.width/2)/el.panel.width,y=1-(b.y+b.height/2)/el.panel.height;
        if(!(x>0&&x<1&&y>0&&y<1))throw Error('Workshop control outside viewport');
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
        const b=s.core2D,world=b.PhysicsGlobal_GetDefaultWorld();
        const dest=s.scenes.destination(),c=b.PhysicsWorld_GetCounters(world);
        let roots=0,created=0,leaked=0,hub=0;
        for(const n of s.nodes){
            if(!n||n.parent||n.dead||n.generated||n.prefab)continue;
            const copy=n.name.endsWith('(Clone)');
            if(n.destination===dest){roots++;if(copy)created++}
            if(n.destination?.entry?.name==='Workshop'){hub++;if(copy)leaked++}
        }
        return [index,dest.entry.name,c.m_BodyCount,c.m_ShapeCount,c.m_JointCount,c.m_ContactCount,roots,created,leaked,hub];
    }
    return function(s){
        if(done||s.loadingScene||s.waitingForRender)return step;
        if(!manager){
            manager=s.nodes.flatMap(n=>n.scripts||[]).find(x=>x.$type==='WorkshopManager');
            if(!manager)throw Error('Missing Workshop manager');
        }
        const now=Number(getRealTimeNanos());
        if(previous!=null)intervals.push(Math.round((now-previous)/1000));
        previous=now;
        if(selection&&!select(s))return step;
        const [label,,scene]=rows[index],active=s.scenes.destination().entry.name;
        if(active!==scene){
            if(++wait>120||frame)throw Error('Waiting for '+scene+' in '+active);
            return step;
        }
        if(++frame!==10)return step;
        if(manager.m_Switching||manager.m_LoadedExampleName!==label||s.exceptionCount)
            throw Error('Workshop selection incomplete at '+scene);
        print('[PolySpecs] Workshop visit '+JSON.stringify(read(s)));
        arrivals.push(intervals.length);
        wait=frame=0;
        if(++index===rows.length){
            done=true;
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Workshop arrivals '+JSON.stringify(arrivals));
            for(let i=0;i<intervals.length;i+=64)
                print('[PolySpecs] Workshop intervals '+i+' '+JSON.stringify(intervals.slice(i,i+64)));
            print('[PolySpecs] Workshop | '+index+' selections sampled PASS');
        }else{
            const [next,group]=rows[index];
            const categories=manager.m_SceneCategories,examples=manager.m_Scenes;
            selection=categories.value!==group?{menu:categories,label:group,next:0}:{menu:examples,label:next,next:0};
            select(s);
        }
        return step;
    };
})();
