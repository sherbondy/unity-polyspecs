// Exercise the original Unity Cinemachine SplitScreenCar scene exclusively
// through its game panel. Read controls and poses without writing gameplay state.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,phase=0,time=0,frames=0,s,submit,board,help,red,blue,done=false,checks=0;
    const values=[],pacing=[];
    let previous=null;
    function check(pass,what){
        if(!pass)throw Error('Drive '+frame+'/'+phase+' '+what);
        checks++;
    }
    function aim(slot,x,y,held){
        submit({slot,held,strength:+held,ray:[0,0,0,(x-.5)*board.width,(y-.5)*board.height,board.distance]});
    }
    function rail(slot,key,held){
        const k=s.panel.buttons.find(b=>b.key===key);
        if(!k)throw Error('Unreachable '+key);
        aim(slot,.5+k.x/board.width,k.y/board.height,held);
    }
    function wheel(car,name){
        return s.call('WheelCollider','get_'+name,car.driver.FrontLeftWheelCollider,[]);
    }
    function watch(name,i){
        const n=s.find(name),driver=n.scripts.find(t=>t.$type.endsWith('.SimpleCarController'));
        const v=s.find('MainCameraPlayer'+i);
        const brain=v.scripts.find(t=>t.$type.endsWith('.CinemachineBrain'));
        return {n,driver,v,brain,start:s.world(n).p,eye:s.world(v).p};
    }
    function follow(car){
        const a=car.brain.m_BlendManager?.m_CurrentLiveCameras?.CamB;
        check(a?.Target?.TrackingTarget?.$node===car.n,'follow '+car.n.name);
        check(a.OutputChannel===car.brain.ChannelMask,'channel');
        const [x,y,w,h]=car.v.projection.rect;
        check(x===0&&w===1&&h===.5&&y===(car===red ? .5 : 0),'display');
    }
    function sample(car){
        const p=s.world(car.n).p,d=car.driver;
        const row=[p.x-car.start.x,p.z-car.start.z,d.MoveX.Value,d.MoveZ.Value,d.Brake.Value,wheel(car,'motorTorque'),
            wheel(car,'brakeTorque'),wheel(car,'steerAngle'),wheel(car,'rpm'),+!!wheel(car,'isGrounded')];
        check(row.every(Number.isFinite),'finite state');
        values.push(...row);
        return row;
    }
    function advance(){frames=0;time=0;phase++}
    function timeStep(){
        if(typeof getRealTimeNanos==='function'){
            const now=Number(getRealTimeNanos());
            if(previous!==null)pacing.push((now-previous)/1e6);
            previous=now;
        }
        time+=s.time.unscaledDeltaTime;
        frames++;
    }
    return function(state,send){
        if(done)return;
        s=state;submit=send;
        if(++frame>800||s.exceptionCount)throw Error('Drive interrupted on '+frame);
        if(frame<5)return;
        if(frame===5){
            board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth,s.doc.screenPoke);
            help=s.find('HelpUI').scripts.find(t=>t.$type.endsWith('.SamplesHelpUI'));
            check(help.m_HelpBox.node.visible,'open');
        }
        if(frame>=6&&frame<=10){
            const n=s.map[s.doc.camera],button=help.m_CloseButton.node;
            const p=s.call('Camera','WorldToViewportPoint',n.components.Camera,[s.world(button).p]);
            const [x,y,w,h]=n.projection.rect;
            aim(2,x+p.x*w,y+p.y*h,frame===8||frame===9);
        }
        if(frame<28)return;
        timeStep();
        if(!phase){
            check(!help.m_HelpBox.node.visible,'dismissed');
            red=watch('RedCar',1);blue=watch('BlueCar',2);
            follow(red);follow(blue);
            check(wheel(red,'isGrounded')&&wheel(blue,'isGrounded'),'contact');
            aim(1,.3,.4,true);aim(2,.74,.32,false);
            advance();
        }else if(phase===1){
            aim(1,.3,.6,true);aim(2,.74,.32,true);
            if(time>=.64&&frames>=9){
                for(const car of [red,blue]){
                    const r=sample(car);
                    check(r[1]>.5&&r[3]>.85&&r[5]>1600&&r[8]>20&&r[9],'power '+car.n.name);
                    check(!r[4]&&!r[6],'free rolling');
                }
                advance();
            }
        }else if(phase===2){
            aim(1,.4,.6,true);aim(2,.74-.3*time,.32,true);
            if(time>=.5&&frames>=7){
                const a=sample(red),b=sample(blue);
                check(a[2]>.5&&b[2]<-.5&&a[7]>20&&b[7]<-20,'steering');
                check(a[0]>.4&&b[0]<-.4,'opposite turns');
                for(const car of [red,blue]){
                    follow(car);
                    const uv=s.call('Camera','WorldToViewportPoint',car.v.components.Camera,[s.world(car.n).p]);
                    check(uv.z>0&&uv.x>0&&uv.y>0&&uv.x<1&&uv.y<1,'in view '+car.n.name);
                }
                advance();
            }
        }else if(phase===3){
            aim(1,.4,.6,false);aim(2,.6,.32,false);
            if(time>=.23&&frames>=5){
                check(!wheel(red,'motorTorque')&&!wheel(blue,'motorTorque'),'release');advance();
            }
        }else if(phase===4){
            rail(1,'space',true);
            if(time>=.25&&frames>=5){
                check(sample(red)[6]>4700&&!sample(blue)[6],'red brake only');advance();
            }
        }else if(phase===5){
            rail(1,'space',false);rail(2,'mouse1',true);
            if(time>=.29&&frames>=6){
                check(!sample(red)[6]&&sample(blue)[6]>4700,'blue brake only');advance();
            }
        }else{
            rail(2,'mouse1',false);
            if(time>=.26&&frames>=6&&frame>=67){
                check(!wheel(red,'brakeTorque')&&!wheel(blue,'brakeTorque'),'release brakes');
                check(!s.panel.buttons.some(b=>b.owners)&&!s.panel.stick,'release captures');
                for(const car of [red,blue]){
                    const p=s.world(car.v).p;
                    check(Math.hypot(p.x-car.eye.x,p.z-car.eye.z)>.7,'camera moved '+car.n.name);
                }
                s.apiUsage.emit(value=>print('[PolySpecs] '+value));
                print('[PolySpecs] Drive data '+JSON.stringify(values));
                print('[PolySpecs] Drive intervals '+JSON.stringify(pacing.map(t=>Math.round(t*1000))));
                print('[PolySpecs] Drive | '+checks+' checks, '+values.length+' measurements, independent car controls PASS');
                done=true;
            }
        }
    };
})();
