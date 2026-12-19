// Supply stage-space rays and genuine index-tip projection samples. Never
// change the game model, score, pointer state or UI elements in the trace.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let step=0,age=0,done=false,west,east;
    function check(ok,message){if(!ok)throw Error('Sky Dial '+step+' '+message)}
    return function(s,submit){
        if(done||s.time.frameCount<6)return;
        const game=s.find('Sky Dial').scripts[0],model=game.flight;
        const left=game['<Left>k__BackingField'],right=game['<Right>k__BackingField'];
        const width=Math.min(60,52*s.doc.aspect)*Math.min(1,s.doc.screenDistance/112);
        const height=width/s.doc.aspect,z=s.doc.screenDistance;
        const target=(index,x,y,held,depth)=>{
            const a=(x/960-.5)*width,b=(.5-y/600)*height;
            const packet={slot:index,x:.5,y:.5,mode:1,held,strength:+held,ray:[0,0,0,a,b,z]};
            if(depth!==undefined){
                packet.ray=[0,0,0,1,0,0];
                packet.mask=1<<10;
                packet.joints=new Array(182).fill(0);
                packet.joints[70]=a;packet.joints[71]=b;packet.joints[72]=z-depth;packet.joints[76]=1;
            }
            submit(packet);
        };
        const aim=(index,degrees,held=true,depth)=>{
            const angle=degrees*Math.PI/180;
            target(index,(index===1?244:716)+123*Math.cos(angle),282+123*Math.sin(angle),held,depth);
        };
        const drop=index=>submit({slot:index,cancel:true});
        const near=(a,b)=>Math.abs(a-b)<.1;
        const wait=n=>{
            check(model.links<=n,'unexpected second score');
            return model.links<n;
        };
        check(++age<=330,'waiting for score '+model.links);
        switch(step){
            case 0:
                check(!s.doc.screenWidth&&left.paint.nodes[0].parts[0].picture.indices.length>950,'generated dial');
                aim(1,28,false);aim(2,152,false);break;
            case 1:
                check(left.hover===1&&right.hover===1,'two hover targets');
                aim(1,28);aim(2,152);break;
            case 2:
                west=left.owner;east=right.owner;
                // Capture is keyed by the UI Toolkit event ID. Hand slots 1
                // and 2 can coexist with touches that have those panel IDs.
                check(west>=23&&east>=23&&west!==east,'independent tracked pointers');
                check(s.toolkit.input.capture(west)===left&&s.toolkit.input.capture(east)===right,'capture owners');
                target(1,728,282,true);target(2,230,282,true);break;
            case 3:
                check(near(left.angle,0)&&near(right.angle,180),'drag through opposite dial');
                check(left.owner===west&&right.owner===east,'retained capture');
                drop(1);aim(2,313);break;
            case 4:
                check(left.owner<0&&left.canceled===1&&!s.toolkit.input.capture(west)&&right.owner===east&&s.toolkit.input.capture(east)===right,'single hand loss');
                aim(2,313,false);aim(1,230);break;
            case 5:
                check(left.owner===west&&right.owner<0,'return and release');
                aim(1,230,false);break;
            case 6:
                if(wait(1))return;
                check(left.owner<0&&right.owner<0,'both released');
                aim(1,230,false,2.6);aim(2,313,false,2.6);break;
            case 7:aim(1,230,false,.1);aim(2,313,false,.1);break;
            case 8:
                check(left.owner===west&&right.owner===east,'two direct pokes');
                aim(1,35,false,.1);aim(2,147,false,.1);break;
            case 9:
                check(near(left.angle,35)&&near(right.angle,147),'poke positions');
                aim(1,35,false,2.6);aim(2,147,false,2.6);break;
            case 10:
                if(wait(2))return;
                drop(1);drop(2);break;
            case 11:aim(1,295);break;
            case 12:aim(1,295,false);break;
            case 13:
                check(near(left.angle,295)&&left.owner<0&&right.owner<0,'one handed west');
                target(1,716+123*Math.cos(204*Math.PI/180),282+123*Math.sin(204*Math.PI/180),true);break;
            case 14:
                check(right.owner===west,'one handed east');
                target(1,716+123*Math.cos(204*Math.PI/180),282+123*Math.sin(204*Math.PI/180),false);break;
            case 15:
                if(wait(3))return;
                if(game.message.text!=='All three links complete')return;
                check(left.locked&&right.locked,'finished links');
                check(game.stage.children.some(e=>e.kind==='ProgressBar'&&e.value===3),'bound progress');
                drop(1);target(2,844,44,false,2.7);break;
            case 16:
                check(game.resetHover===1,'reset hover');
                target(2,844,44,false,.2);break;
            case 17:
                check(game.resetHeld&&model.links===3,'press feedback before activation');
                target(2,844,44,false,2.7);break;
            case 18:
                check(game['<Restarts>k__BackingField']===1&&!game.resetHeld&&model.links===0,'single restart');
                drop(2);break;
            case 19:
                // A fast simulation can reach reset before the common readiness marker.
                if(s.time.frameCount<62)return;
                check(!game.resetHover&&!left.hover&&!right.hover,'hover exit');
                print('[PolySpecs] Sky Dial | capture, one hand loss, simultaneous pokes, three links and restart PASS');
                done=true;return;
        }
        step++;
        age=0;
    };
})();
