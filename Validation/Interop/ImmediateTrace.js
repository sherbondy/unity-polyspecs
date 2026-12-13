// A real Lens host maps stage centimetres to the orthographic panel before
// any input enters the Unity runtime. Deliberately aim the ray away on poke.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return (s,submit)=>{
        if(++frame<4||frame>42)return;
        const probe=s.find('Control deck').scripts[0];
        const point=(x,y,held=false,tip=null)=>{
            const px=(x/1280-.5)*32,py=(.5-y/720)*18;
            const input={slot:2,held,ray:[px,py,0,0,0,1]};
            if(tip!==null){
                input.ray=[0,0,0,0,0,1];
                input.joints=Array(182).fill(0);input.mask=1<<10;
                input.joints.splice(70,7,px,py,50-tip,0,0,0,1);
            }
            submit(input);
        };
        if(frame<10)point(810,250,frame>5&&frame<9);
        else if(frame<17)point(470,250,false,frame<12?2.6:frame<15?.2:2.5);
        else if(frame<24)point(frame<20?370:785,342,frame<23);
        else if(frame<32)point(998,frame<28?230:457,false,frame<25?2.5:frame<30?.1:2.6);
        else if(frame<38)point(837,436,frame<36);
        else submit({slot:2,cancel:true});
        if(frame===42){
            if(probe.taps!==1||!probe.show||probe.selection!==2||Math.abs(probe.level-.75)>.01||
                Math.abs(probe.vertical+.5)>.02||probe.changes<5||probe.last.width!==420)
                throw Error('Immediate replay mismatch '+[probe.taps,probe.show,probe.level,probe.vertical,probe.selection,probe.changes,probe.last?.width]);
            print('[PolySpecs] IMGUI panel ray and poke PASS');
        }
    };
})();
