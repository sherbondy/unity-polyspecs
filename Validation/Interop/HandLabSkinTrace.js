// Local diagnostic only. Replay two independent hand poses through the same
// landmark solver, joint drivers and rendered scene graph used by Hand Lab.
// No real hand images, camera frames, network or physical device required.
function polyExtension(){}
(function(){
    let frame=0,world,finished=false,previous=[],checks=0,maxError=0;
    const sides=[{slot:1,s:-1,label:"Left"},{slot:2,s:1,label:"Right"}];
    function check(value,label){
        if(value)return;
        finished=true;throw Error("[PolySpecs] FAIL Hand Lab "+label);
    }
    function setup(){
        const nodes=polyConfig.data.nodes;
        const origin=nodes.find(n=>n.name==="Hand Lab");
        world=global.PolySpecs.object(origin.id).getParent().getTransform();
        for(const side of sides){
            const rig=nodes.find(n=>n.handEvents&&n.handEvents.side===side.slot&&n.skeleton);
            const obj=global.PolySpecs.object(rig.handMesh.renderer.$id);
            side.mesh=obj.getComponent("Component.RenderMeshVisual");
            side.joints=rig.skeleton.joints.map(pair=>global.PolySpecs.object(pair[1]));
            check(side.mesh&&!side.mesh.enabled,"Rest visibility "+side.label);
        }
    }
    const M=polyMath(),solve=polyHandPose(M);
    function motion(side){
        const slot=side.slot,s=-side.s,dx=side.s*.078;
        const t=frame<52?Math.sin(Math.PI*(frame-8)/44)**2:(slot===2?1:0);
        const y=-.097,z=.355;
        const units=100/polyConfig.data.scale;
        const p=[],base=M.euler(-90+9*t,side.s*(6+12*t),-side.s*3);
        const position=(x,h,d)=>M.add(M.v(dx,y,z),M.rotate(base,M.v(s*x,h,d)));
        p[0]=position(0,0,0);
        p[2]=position(.028,-.013,.032);
        p[3]=position(.052-.019*t,-.025-.022*t,.054);
        p[4]=position(.071-.063*t,-.027-.033*t,.082-.010*t);
        p[5]=position(.085-.100*t,-.026-.025*t,.103-.026*t);
        const spread=[9,1,-6,-15];
        for(let j=0;j<4;j++){
            const i=7+j*5;
            p[i]=position([.026,.006,-.014,-.033][j],-.006*Math.abs(j-1),[.093,.095,.089,.078][j]);
            const lengths=[[.039,.025,.022],[.043,.027,.023],[.041,.024,.022],[.034,.020,.018]][j];
            for(let k=0;k<3;k++){
                const bend=[5+72*t,9+152*t,10+210*t][k];
                const r=M.product(base,M.euler(bend,s*spread[j]*(1-.8*t),0));
                p[i+k+1]=M.add(p[i+k],M.rotate(r,M.v(0,0,lengths[k])));
            }
        }
        const active=!(frame>=29&&frame<=32&&slot===1);
        for(let j=0;j<p.length;j++)if(p[j])p[j]=M.add(M.scale(p[j],units),M.v(0,0,polyConfig.data.origin[2]));
        const retarget=solve(slot,p,side.last);
        side.last=active?retarget.rotations:null;
        const data=retarget.joints;
        global.PolySpecs.submit(active?{slot,x:.5,y:.5,held:false,mode:1,mask:retarget.mask,estimated:retarget.estimated,joints:data,
            ray:[dx,y,z,0,0,1],point:[dx,y,z],rotation:[0,0,0,1]}:{slot,cancel:true});
        return active?data:null;
    }
    script.createEvent("UpdateEvent").bind(function(){
        if(finished||!global.PolySpecs||++frame<8)return;
        if(frame===8)setup();
        else for(const side of sides){
            const want=previous[side.slot];
            check(side.mesh.enabled===!!want,"Mesh visibility "+frame+" "+side.label);
            if(!want)continue;
            for(let j=0;j<26;j++){
                const p=new vec3(want[j*7],want[j*7+1],-want[j*7+2]);
                const actual=side.joints[j].getTransform().getWorldPosition();
                const error=world.getWorldTransform().multiplyPoint(p).sub(actual).length;
                maxError=Math.max(maxError,error);checks++;
                check(error<.02,side.label+" "+j+" error "+error+" cm");
            }
        }
        if(frame===53){
            finished=true;
            print("[PolySpecs] Hand Lab verified "+checks+" joint positions, glove loss + return, max "+maxError.toFixed(5)+" cm PASS");
            return;
        }
        for(const side of sides)previous[side.slot]=motion(side);
    });
})();
