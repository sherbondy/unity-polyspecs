// Use Unity's own vertex stream for both sizes of the unmodified graphic.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,previous;
    const check=(ok,name)=>{if(!ok)throw Error('Menu '+name+' at '+frame)};
    function border(n,ref,entries){
        const painted=n.parts[0].picture;
        check(painted&&painted.stride===12&&painted.vertices.length===12*ref.positions.length,'mesh size');
        check(painted.indices.length===ref.indices.length&&ref.indices.every((v,i)=>v===painted.indices[i]),'triangles');
        for(let i=0;i<ref.positions.length;i++){
            const j=i*12;
            check(ref.positions[i].every((p,k)=>p===(k===2?-1:1)*painted.vertices[j+k]),'vertex '+i);
            check(ref.colors[i].every((p,k)=>p===Math.round(painted.vertices[j+8+k]*255)),'color '+i);
        }
        if(entries){
            const part=entries[n.id].visuals[0];
            check(part.visual.enabled&&part.clip?.builder?.getVerticesCount()===16,'Lens mesh');
            check(part.clip.builder.getIndicesCount()===24,'Lens triangles');
        }
        return painted;
    }
    return function(s,submit,entries){
        if(done)return;
        const driver=s.find('Menu').scripts.find(x=>x.$type.endsWith('.MenuDriver'));
        if(!frame&&!driver.first.IsSelected)return;
        frame++;
        const target=driver.frame.$node;
        if(frame===3){
            previous=border(target,menuReference.initial,entries);
            driver.command=1;
        }
        if(frame===5){
            check(driver.queryChecks===8,'screen raycaster results '+driver.queryChecks);
            check(driver.checks===4&&driver.countB===1,'selection and submit');
            check(previous===target.parts[0].picture,'unnecessary mesh rebuild');
            driver.command=2;
        }
        if(frame===8){
            check(previous!==border(target,menuReference.final,entries),'resize');
            driver.command=3;
        }
        if(frame===10){
            check(driver.checks===6&&driver.countA===1,'ignore second submit while pointer is held');
            driver.command=4;
        }
        if(frame===12)check(driver.checks===8,'restore input selection');
        const tap=(start,n,direct)=>{
            const elapsed=frame-start,slot=direct?2:1;
            if(elapsed===9)submit({slot,cancel:true});
            if(elapsed<0||elapsed>=9)return;
            const p=s.world(n).p,x=p.x,y=p.y,down=elapsed>=3&&elapsed<6;
            const z=p.z-(direct?(down?.001:.065):.5);
            const joints=Array(182).fill(0);
            joints[70]=x;joints[71]=y;joints[72]=z;joints[76]=1;
            submit({slot,mode:1,held:!direct&&down,x:.5,y:.5,id:0,strength:0,joints,mask:1024,
                point:[x,y,z],rotation:[0,0,0,1],ray:[x,y,p.z-1,0,0,1]});
        };
        tap(14,driver.first.$node,false);
        tap(26,driver.second.$node,true);
        if(frame===16||frame===28){
            const direct=frame===28,hover=s.ui.slots[direct?2:1].hit;
            check(hover?.n===(direct?driver.second:driver.first).$node,'pointer hover');
        }
        if(frame===25)check(driver.countA===2&&driver.countB===1,'ray');
        if(frame===39){
            check(driver.countA===2&&driver.countB===2,'poke');
            border(target,menuReference.final,entries);
            done=true;print('[PolySpecs] Menu selection, submit, ray, poke and frame geometry PASS');
        }
    };
})();
