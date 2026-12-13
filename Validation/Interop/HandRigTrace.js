// Optional simulator input for a local installation of the XR Hands samples.
// Compare native scene objects with the known sensor points in Unity space.
// No frames or meshes from a third-party sample are packaged with this test.
function polyExtension(){}
(function(){
    let frame=0,world,finished=false,previous=[],checks=0,maxError=0;
    const sides=[{slot:1,s:-1,label:"Left",prefix:"L_"},{slot:2,s:1,label:"Right",prefix:"R_"}];
    function check(value,label){
        if(value)return;
        finished=true;throw Error("[PolySpecs] FAIL XR Hands "+label);
    }
    function setup(){
        const byName=Object.create(null);
        const nodes=polyConfig.data.nodes;
        const last=nodes.reduce((id,n)=>Math.max(id,n.id),0);
        const origin=nodes.find(n=>n.name==="XR Origin");
        check(origin,"Missing XR Origin");
        world=global.PolySpecs.object(origin.id).getParent().getTransform();
        for(let i=last+1;i<=Math.min(16384,last+512);i++){
            const o=global.PolySpecs.object(i);
            if(o)(byName[o.name]||(byName[o.name]=[])).push(o);
        }
        function find(name,parent){
            const o=(byName[name]||[]).find(q=>!parent||q.getParent()===parent);
            check(o,"Missing "+name);return o;
        }
        for(const side of sides){
            const container=find(side.label+"Hand(Clone)");
            side.mesh=find(side.label+"Hand",container).getComponent("Component.RenderMeshVisual");
            side.tip=find(side.prefix+"IndexTip");
            side.anchor=find("IndexTip",find(side.label+"HandDebugDrawJoints"));
            side.ribbon=side.anchor.getComponent("Component.RenderMeshVisual");
            check(side.mesh&&side.ribbon,"Expected real mesh and line renderers");
            check(!side.mesh.enabled&&!side.ribbon.enabled,"Visible before acquisition");
        }
    }
    const M=polyMath(),solve=polyHandPose(M);
    function motion(side){
        const slot=side.slot,s=-side.s,dx=side.s*.082;
        const t=frame<52?Math.sin(Math.PI*(frame-8)/44)**2:(slot===2?1:0);
        const y=1.2-.081,z=.435;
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
        const retarget=solve(slot,p,side.last);
        side.last=active?retarget.rotations:null;
        const data=retarget.joints;
        global.PolySpecs.submit(active?{slot,x:.5,y:.5,held:false,mode:1,mask:retarget.mask,estimated:retarget.estimated,joints:data,
            ray:[dx,y,z,0,0,1],point:[dx,y,z],rotation:[0,0,0,1]}:{slot,cancel:true});
        return active?new vec3(data[70],data[71],-data[72]):null;
    }
    script.createEvent("UpdateEvent").bind(function(){
        if(finished||!global.PolySpecs||++frame<8)return;
        if(frame===8)setup();
        else for(const side of sides){
            const want=previous[side.slot];
            check(side.mesh.enabled===!!want,"mesh tracking state "+frame+" "+side.label);
            check(side.ribbon.enabled===!!want,"joint visibility "+frame+" "+side.label);
            if(!want)continue;
            for(const target of [side.tip,side.anchor]){
                const actual=target.getTransform().getWorldPosition();
                const error=world.getWorldTransform().multiplyPoint(want).sub(actual).length;
                maxError=Math.max(maxError,error);checks++;
                check(error<.02,side.label+" joint error "+error+" cm");
            }
        }
        if(frame===53){
            finished=true;
            print("[PolySpecs] XR Hands verified "+checks+" joint positions, mesh and line loss + return, max "+maxError.toFixed(5)+" cm PASS");
            return;
        }
        for(const side of sides)previous[side.slot]=motion(side);
    });
})();
