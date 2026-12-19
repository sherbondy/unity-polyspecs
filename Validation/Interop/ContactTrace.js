// Replay through the same two hand rays as the displayed game panel.
// Read application state only. All menu, drawing and gameplay changes
// come from the sample's own listeners, input maps and scene transitions.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const labels=['Menu','Drawing','Rolling','Swiping','Tapping'];
    const counts=[],values=[],timing=[];
    let seq=0,stage=0,fromMenu=true,wait=0,s,submit,board,finished=false,time;
    let start,goal,first,object,tip,chosen,initial,original,measured=0;
    function check(value,what){
        if(!value)throw Error('Touch Samples '+labels[stage]+' '+seq+' '+what);

    }
    function verify(value,what){check(value,what);counts.push(what);values.push(+!!value)}
    function all(kind){
        const list=[];
        for(const n of s.nodes)if(!n.dead&&!n.prefab&&s.active(n)){
            for(const c of n.scripts)if(c.$type.endsWith('.'+kind))list.push(c);
        }
        return list;
    }
    function one(kind){return all(kind)[0]}
    function camera(){return s.map[s.doc.camera].components.Camera}
    function project(p){return s.call('Camera','WorldToViewportPoint',camera(),[p])}
    function pos(c){return project(s.world(c.$node).p)}
    function center(c){
        const n=c.$node,r=n.rect;
        return project(s.project(n,{x:r[0]+r[2]/2,y:r[1]+r[3]/2,z:0}));
    }
    function aim(p,held=false,slot=2){
        submit({slot,held,strength:+held,ray:[0,0,0,(p.x-.5)*board.width,(p.y-.5)*board.height,board.distance]});
    }
    function button(c,t){
        if(t===0)tip=center(c);
        if(t===0||t===2||t===4)aim(tip,t===2);
    }
    function readScreen(texture){
        if(!s.adapter.readTexture)return null;
        const data=s.targets.data(texture);
        check(data.length===texture.width*texture.height*4,'render size');
        return data.slice();
    }
    function ink(texture){
        const data=readScreen(texture);
        if(!data)return;
        let changed=0,marked=0;
        for(let i=0;i<data.length;i+=4){
            let different=false;
            for(let k=0;k<4;k++)if(Math.abs(data[i+k]-original[i+k])>=32)different=true;
            if(!different)continue;
            changed++;
            const x=(i/4%texture.width)/texture.width;
            const y=Math.floor(i/(4*texture.width))/texture.height;
            const expected=.38+(x-.29)*.144/.28;
            if(x>=.27&&x<=.59&&Math.min(Math.abs(y-expected),Math.abs(1-y-expected))<.04)marked++;
        }
        print('[PolySpecs] Touch stroke pixels '+changed+' '+marked);
        check(changed>=38&&marked>.9*changed,'completed line on the target');
    }
    function drawing(t){
        const c=one('DrawingController'),p=one('PointerInputManager'),r=one('DrawingRenderer');
        const a=p.m_Controls.m_pointer_point;
        if(t===8){
            first=r.background2;
            original=readScreen(first);
            aim({x:.29,y:.38});
        }
        if(t>=10&&t<=18){
            const i=t-10;
            aim({x:.29+i*.035,y:.38+i*.018},i!==8);
        }
        if(t===11){
            chosen=a.value.InputId;
            verify(p.m_Dragging&&c.activeLines.map.size===1,'press');
            verify(chosen>0&&a.activeControl.device==='touchscreen','finger identity');
        }
        if(t===18){
            const lines=Array.from(s.visible).filter(n=>n.line);
            verify(lines.length===1&&lines[0].line.points.length===8,'one continuous line');
            verify(a.value.InputId===chosen&&!!a.value.Contact,'same contact');
        }
        if(t===19){
            verify(!p.m_Dragging&&c.activeLines.map.size===0,'release');
            verify(first!==r.background2,'capture swap');
            check(s.targets.draws.some(n=>n.line?.points.length===9),'frozen line');
        }
        if(t===27)ink(r.background2);
        if(t===52)verify(!Array.from(s.visible).some(n=>n.line),'brush retired');
        return t>=76;
    }
    function rolling(t){
        const b=one('Ball'),p=s.world(b.$node).p;
        const input=b.inputManager;
        if(t===6){
            initial=p;first=false;
            const pad=s.panel.buttons.find(x=>x.stick);
            check(!!pad,'movement pad');
            start={x:.5+pad.x/board.width,y:.5+pad.y/board.height};
            aim(start,false,1);
        }
        if(t===7)aim(start,true,1);
        if(t===8)aim({x:start.x,y:start.y+3/board.height},true,1);
        if(t===35){
            verify(input['<AnalogueValue>k__BackingField'].y>.95,'forward input');
            verify(p.z>initial.z+.15,'moving forward');
            verify(!!b.grounded,'ground contact');
            aim({x:.75,y:.4});
        }
        if(t===36)aim({x:.75,y:.4},true);
        if(t===46){
            verify(!!input['<PrimaryButtonValue>k__BackingField'],'jump input');
            verify(p.y>initial.y+.13,'launch');
            aim({x:.75,y:.4});
            aim(start,false,1);
        }
        if(t===53){
            verify(!input['<PrimaryButtonValue>k__BackingField'],'jump release');
            verify(input['<AnalogueValue>k__BackingField'].y===0,'stick release');
        }
        if(t>=70&&b.grounded&&p.z>initial.z+1&&p.y<initial.y+.15)first=true;
        if(t===120)verify(first,'landing on the descending track');
        return t>=124;
    }
    function swiping(t){
        const c=one('SwipingController');
        if(!object){
            if(t<20)return false;
            object=all('Trash').find(x=>{const p=pos(x);return p.y>=.46&&p.y<.54&&p.x>.27&&p.x<.73});
            if(!object){
                if(t>300)throw Error('No falling object');
                return false;
            }
            first=t;start=pos(object);
            goal=pos(all('Bin').find(x=>x.trashType===object.trashType));
            initial=one('ScoringController').score||0;
        }
        const i=t-first;
        if(i>=0&&i<=9)aim({x:start.x+(goal.x-start.x)*i/14,y:start.y+(goal.y-start.y)*i/14},i!==9);
        if(i===1)verify(c.swipeMapping.map.size===1,'contact selected the falling object');
        if(i===10){
            verify(c.swipeMapping.map.size===0,'swipe release');
            verify(!!object['<HasFlung>k__BackingField'],'launch');
        }
        if(i===32){
            verify(object.$node.dead,'object consumed');
            verify(one('ScoringController').score===initial+1,'correct bin');
        }
        return i>=36;
    }
    function tapping(t){
        if(!object){
            object=one('TapTarget');
            if(!object){if(t>300)throw Error('No timing target');return false}
            tip=pos(object);
            first=t+Math.round((object.hitTime-s.time.unscaledTime)*60)-4;
            initial=one('ScoringController').score||0;
            check(first-t>4,'timing window');
        }
        if(t===first||t===first+1||t===first+4)aim(tip,t===first+1);
        if(t===first+9){
            verify(one('ScoringController').score>initial,'on-time score');
            verify(!one('PointerInputManager').m_Dragging,'tap released');
        }
        return t>=first+12;
    }
    function report(){
        const bytes=new Uint8Array(values.length*4),v=new DataView(bytes.buffer);
        for(let i=0;i<values.length;i++)v.setFloat32(i*4,values[i],true);
        print('[PolySpecs] Contact data 0 '+Base64.encode(bytes));
        if(s.adapter.readTexture)s.apiUsage.emit(line=>print('[PolySpecs] '+line));
        print('[PolySpecs] Contact | '+counts.length+' checks, '+values.length+' measurements PASS');
        finished=true;
    }
    let previous=null;
    function sample(){
        if(typeof getRealTimeNanos!=='function')return;
        const now=Number(getRealTimeNanos());
        if(previous!==null){
            if(!(now>previous))throw Error('Touch sample clock did not advance');
            timing.push((now-previous)/1e6);
        }
        previous=now;
    }
    function pace(){
        previous=null;
        if(!timing.length)return;
        const sorted=timing.slice().sort((a,b)=>a-b);
        print('[PolySpecs] Touch cadence '+labels[stage]+' '+timing.length+' '+timing.reduce((a,b)=>a+b,0).toFixed(3)+' '+sorted[Math.ceil(.95*sorted.length)-1].toFixed(3));
        timing.length=0;
    }
    return function(world,send){
        const interval={frameDelta:1/60};
        if(finished||world.loadingScene)return interval;
        s=world;submit=send;
        if(!board)board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth,s.doc.screenPoke);
        if(++measured>1600)throw Error('Touch Samples stopped '+stage+' '+seq);
        if(wait>0){wait--;return interval}
        if(fromMenu){
            const entries=all('LevelSelectItem');
            const begin=stage===0?70:10;
            if(seq===8)verify(entries.length===4,'menu choices');
            if(stage===0&&seq>=9&&seq<begin)sample();
            if(seq===begin)pace();
            if(seq>=begin&&stage<4)button(entries[stage],seq-begin);
            if(seq===begin+4){
                if(stage===4){report();return interval}
                stage++;fromMenu=false;
                seq=0;wait=8;object=null;
            }else seq++;
        }else{
            const back=one('SceneLoadButton');
            if(seq===0){
                check(!!back,'back control');
                const p=center(back);
                verify(p.x>0&&p.x<.1&&p.y>.9&&p.y<1,'upper-left anchor');
                values.push(p.x*board.width/board.height,p.y);
            }
            if(seq>=4)sample();
            const complete=[null,drawing,rolling,swiping,tapping][stage](seq++);
            if(complete){
                pace();button(back,0);aim(tip,true);aim(tip,false);
                fromMenu=true;wait=9;seq=0;
            }
        }
        return interval;
    };
})();
