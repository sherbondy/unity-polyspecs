// Local simulator probe. Exercise a slider with a ray and a button through
// the tracked index finger path. Only inspect Lens objects and rendered text.
function polyExtension(){}
(function(){
    let frame=0,finished=false,start,cast,depth,slider,reset,status;
    function find(name){
        for(let i=1;i<34;i++){
            const node=global.PolySpecs.object(i);
            if(node&&node.name===name)return node;
        }
        throw Error("Missing "+name);
    }
    function check(condition,message){
        if(condition)return;
        finished=true;throw Error("[PolySpecs] FAIL UI Toolkit "+message);
    }
    function input(node,offset=0,held=false,tip=null){
        const matrix=global.PolySpecs.object(1).getParent().getTransform().getInvertedWorldTransform();
        const world=node.getTransform().getWorldTransform().multiplyPoint(new vec3(offset,0,0));
        const pos=matrix.multiplyPoint(world);
        const o=polyConfig.data.origin,r=[pos.x-o[0],pos.y-o[1],-pos.z-o[2]];
        const data={slot:2,x:.5,y:.5,held,ray:o.concat(r)};
        if(tip!==null){
            const landmarks=[];
            for(let i=0;i<26;i++)landmarks.push(pos.x,pos.y,-pos.z-tip,0,0,0,1);
            data.joints=landmarks;data.mask=1<<10;
        }
        global.PolySpecs.submit(data);
    }
    script.createEvent('UpdateEvent').bind(function(){
        if(finished||!global.PolySpecs)return;
        frame++;
        if(frame===4){
            cast=find('Cast');depth=find('Depth');reset=find('Reset');
            slider=find('Handle').getTransform();start=slider.getLocalPosition().x;
            status=find('Status').getChild(1).getComponent('Component.Text');
            check(status.text==='Tide pool','Initial title');
        }
        if(frame===6)input(depth,159,true);
        if(frame===8)input(depth,159,false);
        if(frame===11){
            check(slider.getLocalPosition().x>start+200,'Slider drag');
            input(cast,0,false,.021);
        }
        if(frame===14)input(cast,0,false,.004);
        if(frame===17)input(cast,0,false,.021);
        if(frame===22){
            check(status.text==='Dive 1'&&find('Report').enabled,'Direct poke and hidden child');
            input(reset,0,true);
        }
        if(frame===25)input(reset,0,false);
        if(frame===29){
            check(status.text==='Tide pool'&&!find('Report').enabled,'Ray reset');
            check(Math.abs(slider.getLocalPosition().x-start)<.01,'SetValueWithoutNotify');
            finished=true;global.PolySpecs.submit({slot:2,cancel:true});
            print('[PolySpecs] Toolkit slider, poke, reveal and ray reset PASS');
        }
    });
})();
