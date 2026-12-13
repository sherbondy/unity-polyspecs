// A fresh neutral scene around hash-checked, unmodified Unity input
// behaviours. No assets or code from their projects belong in this proof.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,original=null,checks=0,legacy,modern,label,panels;
    function check(ok,what){
        if(!ok)throw Error('Touch lab frame '+frame+' '+what);
        checks++;
    }
    return (s,send,entries)=>{
        if(frame>82)return;
        const lookup=name=>s.find(name);
        const visible=(pool,k,on)=>check(pool[k].active===on,'marker '+k);
        function pair(x,y,oldId,newId){
            const ax=(x-.5)*4,ay=(y-.5)*2;
            for(const node of [legacy[oldId],modern[0]]){
                check(node.active&&Math.abs(node.p.x-ax)<.0001&&Math.abs(node.p.y-ay)<.0001,'projection');
                const child=s.childNodes(node).find(n=>n.name==='ID');
                check(child.label.text==='ID: '+(node===modern[0]?newId:oldId),'pooled identity');
                if(entries)check(entries[node.id]?.obj.enabled,'enabled view');
            }
            check(label[0].label.text.includes('('+(1280*x).toFixed(2)+', '+(640*y).toFixed(2)+')'),'legacy display');
            check(label[1].label.text.includes('('+(1280*x).toFixed(2)+', '+(640*y).toFixed(2)+')'),'current display');
            check(panels.$enabled,'hidden panel while held');
        }
        if(frame===0){
            original=s.tick;s.tick=()=>original(1/30);
            legacy=s.childNodes(lookup('PoolA'));
            modern=s.childNodes(lookup('PoolB'));
            panels=lookup('Control status').components.Canvas;
            label=[lookup('Previous0'),lookup('Current0')];
            check(legacy.length===10&&modern.length===10,'pool size');
        }
        if(frame===10){
            check(!panels.$enabled,'initial timeout');
            s.pointer(.25,.5,true);
        }else if(frame===11){
            pair(.25,.5,0,1);
            s.contacts.sample(3,.75,.25,true);
        }else if(frame===12){
            pair(.25,.5,0,1);
            visible(legacy,1,true);
            check(lookup('Current1').label.text.includes('Began'),'second raw finger');
            check(lookup('Previous1').label.text.includes('Began'),'second legacy finger');
            // This sample binds a Value action. Only the driver owns the
            // highlight. The raw controls table still lists every finger.
            visible(modern,1,false);
            s.pointer(.375,.75,true);
            s.contacts.sample(3,.875,.25,true);
        }else if(frame===13){
            pair(.375,.75,0,1);
            check(lookup('Current1').label.text.includes('Moved'),'second moved');
            for(const node of [legacy[0],modern[0]]){
                const text=s.childNodes(node).find(n=>n.name==='Pos').label.text;
                check(text==='(480, 480)','F0 vector '+text);
            }
            s.pointer(.375,.75,false);
        }else if(frame===14){
            visible(legacy,0,false);visible(modern,0,false);visible(legacy,1,true);
            s.contacts.end(3);
        }else if(frame===15){
            visible(legacy,1,false);
            check(lookup('Current1').label.text.includes('Canceled'),'canceled');
        }else if(frame===24){
            check(!panels.$enabled,'release timeout');
        }else if(frame>=25&&frame<73){
            const i=Math.floor((frame-25)/3),phase=(frame-25)%3;
            if(phase===0){
                visible(legacy,0,false);visible(modern,0,false);
                s.pointer(.25,.25,true);
            }else if(phase===1){
                pair(.25,.25,0,i+3);
                s.pointer(.75,.75,true);
            }else{
                pair(.75,.75,0,i+3);
                s.pointer(.75,.75,false);
            }
        }else if(frame===82){
            check(!panels.$enabled&&!legacy.some(n=>n.active)&&!modern.some(n=>n.active),'idle');
            s.tick=original;
            print('[PolySpecs] Touch lab checks '+checks);
            print('[PolySpecs] Two Unity input APIs, 18 contacts, marker reuse and canvas timeout PASS');
        }
        frame++;
    };
})();
