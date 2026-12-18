// Simulator-only controller. All driving and reset commands enter through
// real XRI ray and finger hits. No scene transforms or game state are written.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let reversed=false,arrived=0,stopped=-1,release=null,reset=-1,done=false;
    let hover=false,press=false,recovered=false,record=0,end=0,launched=false;
    function fingertip(p,distance){
        const x=p.x,y=p.y,z=p.z-distance,joints=[];
        for(let i=0;i<26;i++)joints.push(x,y,z-1.1,0,0,0,1);
        for(let i=0;i<5;i++)for(let k=0;k<4;k++)joints[7*(5*i+k+2)+2]=z+.2*(k-3);
        return {slot:2,x:.5,y:.5,point:[x,y,z],ray:[0,0,-18,0,1,0],rotation:[0,0,0,1],
            held:false,mode:1,strength:0,joints,mask:67108863,estimated:2};
    }
    return function(s,submit){
        const measure=!!s.doc.host?.intervals;
        const mark=id=>print('[PolySpecs] Rally timing | '+id+' '+s.time.frameCount);
        if(done){
            if(end&&s.time.frameCount===end+24){
                mark('drained');end=0;
                print('[PolySpecs] Rally timing complete PASS');
            }
            return;
        }
        if(s.time.frameCount<4)return;
        const g=s.find('Dusk Rally').scripts.find(c=>c.$type.endsWith('.DuskRally'));
        const pos=c=>s.world(c.$node).p;
        if(s.time.time>24)throw Error('FAIL Dusk Rally timeout station='+g.station+' x='+pos(g.chassis).x+' gear='+g.direction);
        if(reset>=0){
            const path=[2.1,1.5,1.1,.76,.51,.28,.16,.08,.02,-.05,.03,.25,.61,1.2,1.8,2.4];
            const f=g.reset.$node.scripts.find(c=>c.$type.endsWith('.SpecsFocus'));
            hover=hover||f.entry>0;
            press=press||f.compression>0;
            if(reset<path.length)submit(fingertip(pos(g.reset),path[reset]));
            else submit({slot:2,cancel:true});
            if(++reset>path.length+18){
                if(!hover||!press||g.started||g.finished||g.station||g.direction||g.best!==record||
                    Math.abs(pos(g.chassis).x-g.home.x)>.05||!g.lamps[0].$node.active||!g.modeLights[1].$node.active)
                    throw Error('FAIL Dusk Rally poke hover='+hover+' press='+press+' gear='+g.direction+' stops='+g.station);
                done=true;
                if(measure){
                    const steps=s.physics.planar.steps;
                    if(steps.native+steps.script<1)throw Error('FAIL Missing physics steps');
                    print('[PolySpecs] Rally solver | '+steps.native+' '+steps.script);
                    end=s.time.frameCount;
                    mark('reset');
                }
                print('[PolySpecs] Dusk Rally ray overshoot, reverse, 3 stops, poke reset PASS');
            }
            return;
        }
        if(g.station>arrived){
            if(g.station!==arrived+1||!g.stamps[arrived].$node.active||g.direction!==0)
                throw Error('FAIL Dusk Rally skipped stop '+arrived);
            print('[PolySpecs] Dusk Rally parked '+(++arrived)+'/3');
            if(measure)mark(['first','second','third'][arrived-1]);
        }
        if(g.finished){
            if(!reversed||!recovered||arrived!==3||g.best<=0||g.driveLabel.$node.label.text!=='Again')
                throw Error('FAIL Dusk Rally incomplete course');
            record=g.best;reset=0;submit({slot:0,cancel:true});return;
        }
        function aim(c,held){
            const p=pos(c);
            submit({slot:0,x:.5,y:.5,held,ray:[0,0,-18,p.x,p.y,p.z+18]});
        }
        if(release){aim(release,false);release=null;return}
        const dx=pos(g.chassis).x-pos(g.stops[g.station]).x;
        let button;
        if(!g.started&&s.time.time>.35)button=g.drive;
        else if(!reversed&&dx>.9&&g.prompt.$node.label.text==='Reverse to the marker'){
            reversed=true;button=g.reverse;
            if(measure)mark('reverse');
        }else if(reversed&&g.direction===-1&&dx<.1){
            recovered=true;button=g.brake;stopped=0;
        }else if(g.station>0&&g.direction===1&&dx>-.16){
            button=g.brake;stopped=g.station;
        }else if(g.station>0&&!g.direction&&g.station>stopped)button=g.drive;
        if(button){
            if(measure&&!launched){mark('drive');launched=true}
            aim(button,true);release=button;
        }
    };
})();
