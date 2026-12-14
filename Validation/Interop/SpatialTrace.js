// Render the original Spatial UI controls. Supply a simulated level surface
// and two world rays. All menu, drag, spawn and reset state comes from C#.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,room,menu,bar,exit,add,machine,origin,rest;
    const verify=(value,message)=>{if(!value)throw Error('Spatial UI '+frame+' '+message)};
    return function(s,submit){
        if(done||++frame<6)return;
        const find=t=>{
            for(const n of s.nodes)if(!n.dead&&s.active(n)){
                const script=n.scripts.find(c=>c.$type===t||c.$type==='PICO.SpatialDemo.'+t);
                if(script)return script;
            }
        };
        const at=c=>s.world(c.$node).p;
        const clones=()=>s.nodes.filter(n=>!n.dead&&n.name.endsWith('(Clone)'));
        const send=(slot,target,held,drag=false)=>{
            const p=target.$node?at(target):target;
            const eye=s.world(s.map[s.doc.camera]).p;
            const x=p.x-eye.x,y=p.y-eye.y,z=p.z-eye.z;
            const scale=Math.sqrt(x*x+y*y+z*z);
            // Use the two physical slots independently. Equal viewport values
            // force the adapter to resolve by source, not by sorted touch index.
            submit({slot,mode:1,x:drag ? .58 : .5,y:.5,held,strength:+held,ray:[eye.x,eye.y,eye.z,x/scale,y/scale,z/scale]});
        };
        const show=()=>s.active(menu.selctorItemContainer.$node);
        if(frame===6){
            machine=find('UIManager');room=find('SpatialRoomPlacement');
            menu=machine.selectElement;bar=machine.sliderElement;
            add=find('AddButton');exit=find('ButtonVisual');
            verify(!room.placed&&bar.currentCount===2&&menu.currentIndex===0&&!show(),'initial state');
            origin=at(room.room);rest=origin.y;
            verify(s.doc.xr.surfaces&&s.doc.scale===4.5&&Math.abs(rest-5)<.001,'room scale');
            s.spatial.surface([.8,1.85,1.1,1,0,0]);
            send(1,{x:-4,y:10,z:0},true);
        }else if(frame===8){
            verify(!room.placed,'reject wall');send(1,{x:-4,y:10,z:0},false);
        }else if(frame===11){
            s.spatial.surface([.8,1.85,1.1,0,1,0]);
            send(1,{x:-4,y:10,z:0},true);
        }else if(frame===13){
            const current=at(room.room);
            verify(room.placed&&Math.abs(current.x-.8)<.001&&Math.abs(current.z-1.1)<.001&&
                Math.abs(current.y-room.height-1.85)<.001,'placed base');
            send(1,{x:-4,y:10,z:0},false);
        }else if(frame===16)send(2,menu,true);
        else if(frame===18){verify(show(),'open menu');send(2,menu,false)}
        else if(frame===21){send(2,bar,true);send(1,menu.optionList[2],true)}
        else if(frame===23){
            verify(menu.currentIndex===2&&menu.displayText.$node.label.text==='Cylinder','select cylinder');
            send(1,menu.optionList[2],false);
            const p=at(bar);
            send(2,{x:p.x+1.4,y:p.y,z:p.z},true,true);
        }else if(frame===26)send(2,bar,false,true);
        else if(frame===29){
            verify(bar.currentCount===3&&bar.amount.$node.label.text==='3','snapped slider');
            send(1,add,true);
        }else if(frame===31){
            verify(clones().length===3&&clones().every(n=>n.name==='Cylinder(Clone)'&&
                n.parent===machine.target.$node.id&&n.body),'three rigid bodies');
            send(1,add,false);
        }else if(frame===34)send(2,menu.optionList[1],true);
        else if(frame===36){verify(menu.currentIndex===1,'second option');send(2,menu.optionList[1],false)}
        else if(frame===39)send(2,add,true);
        else if(frame===41){
            verify(clones().length===6&&clones().filter(n=>n.name==='Cube(Clone)').length===3,'second set');
            send(2,add,false);
        }else if(frame===44)send(1,exit,true);
        else if(frame===46)send(1,exit,false);
        else if(frame>48){
            const fresh=find('UIManager'),next=find('SpatialRoomPlacement');
            if(fresh&&fresh!==machine&&next&&fresh.sliderElement.$started&&frame>=65){
                verify(!next.placed&&Math.abs(at(next.room).y-rest)<.001&&clones().length===0,'fresh room');
                verify(fresh.sliderElement.currentCount===2&&fresh.selectElement.currentIndex===0,'reset controls');
                print('[PolySpecs] Spatial UI | level placement, two hands, select, drag, six shapes and Home reset PASS');
                done=true;
            }else verify(frame<600,'Home did not reset the scene');
        }
    };
})();
