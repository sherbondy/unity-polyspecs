// Simulator only. Identify each panel by ancestry. Act through rendered
// coordinates instead of consulting the game state or calling C# handlers.
function polyExtension(){}
(function(){
    let frame=0,finished=false,west,east,a,b;
    function find(panel,name){
        for(let i=1;i<90;i++){
            const node=global.PolySpecs.object(i);
            if(!node||node.name!==name)continue;
            for(let t=node.getParent();t;t=t.getParent())if(t.name===panel)return node;
        }
        throw Error("Missing "+panel+"/"+name);
    }
    function check(condition,message){
        if(condition)return;
        finished=true;throw Error("[PolySpecs] FAIL world-space panels "+message);
    }
    function input(node,held,tip){
        const matrix=global.PolySpecs.object(1).getParent().getTransform().getInvertedWorldTransform();
        const pos=matrix.multiplyPoint(node.getTransform().getWorldPosition());
        const o=polyConfig.data.origin,r=[pos.x-o[0],pos.y-o[1],-pos.z-o[2]];
        const data={slot:2,x:.5,y:.5,held,ray:o.concat(r)};
        if(tip!=null){
            data.joints=[];
            for(let i=0;i<26;i++)data.joints.push(pos.x,pos.y,-pos.z-tip,0,0,0,1);
            data.mask=1<<10;
        }
        global.PolySpecs.submit(data);
    }
    script.createEvent('UpdateEvent').bind(function(){
        if(finished||!global.PolySpecs)return;
        frame++;
        if(frame===5){
            west=find("West","Cast");east=find("East","Cast");
            a=find('West','Status').getChild(1).getComponent('Component.Text');
            b=find('East','Status').getChild(1).getComponent('Component.Text');
            check(a.text==="Tide pool"&&b.text==="Tide pool","initial titles");
            input(west,true);
        }
        if(frame===8)input(west,false);
        if(frame===12){
            check(a.text==="Dive 1"&&b.text==="Tide pool","west ray");
            input(east,false,.021);
        }
        if(frame===16)input(east,false,.003);
        if(frame===20)input(east,false,.024);
        if(frame===25){
            check(a.text==="Dive 1"&&b.text==="Dive 1","east fingertip");
            finished=true;global.PolySpecs.submit({slot:2,cancel:true});
            print('[PolySpecs] World-space panels ray and poke PASS');
        }
    });
})();
