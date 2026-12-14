function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,peak=0,count=0;
    return function(s){
        ++tick;
        if(tick<8||tick>80)return;
        const p=s.find('Probe').scripts[0];
        const tool=s.find('Rock').scripts.find(x=>x.$type==='MeshTool');
        const i=Math.floor((tick-8)/7);
        if(tick===80){
            if(count!==750)throw Error('Missing deformation measurements');
            print('[PolySpecs] Summit | source tags, display, wheel, '+count+' mesh coordinates, peak '+peak+' PASS');
            return;
        }
        if(p.checks!==9||p.tagCount!==2||p.meshCount!==2)
            throw Error('Summit checks '+p.checks+' tags '+p.tagCount+' objects '+p.meshCount);
        if(i>=summitReference.length)return;
        const step=(tick-8)%7,row=summitReference[i],sign=row.sign;
        if(step===0){
            tool.m_Method=+(i>=5);
            s.screen.setMouse({click:sign===1,secondaryClick:sign===-1,scroll:[.5,sign]});
        }else if(step===1){
            s.screen.setMouse({});
            if(!p.changed||p.wheel.x!==.5||p.wheel.y!==sign||Math.abs(p.scalar-sign*.1)>.0001)
                throw Error('Summit input or mesh issue '+p.changed+' '+p.wheel.y+' '+p.scalar);
            const model=p.rock.shape.cooked;
            if(!model)throw Error('Expected a runtime collision mesh');
            for(let j=0;j<row.points.length;j++)for(let axis=0;axis<3;axis++){
                const key='xyz'[axis],d=Math.abs(model.points[j][key]-row.points[j][axis]);
                if(!(d<.0001))throw Error('Plate '+i+' vertex '+j+key+' got '+model.points[j][key]+' expected '+row.points[j][axis]);
                peak=Math.max(peak,d);count++;
            }
        }else if(p.wheel.y||p.scalar)throw Error('Stuck wheel delta');
    };
})();
