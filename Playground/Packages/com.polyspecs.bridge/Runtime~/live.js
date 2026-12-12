// Live preview consumes typed scene data. No script source or method tables cross the wire.
function polyLive(config,mount,log,send) {
    const internet=require('LensStudio:InternetModule'),M=polyMath();
    let socket,secure=null,joined=false,closed=false,retry=0,elapsed=0,delay=1,state=null,pending=null,epoch=0,sequence=0;
    const badge=global.scene.createSceneObject('Play to Lens');
    badge.setParent(script.getSceneObject());badge.getTransform().setLocalPosition(new vec3(0,0,-85));
    const text=badge.createComponent('Component.Text');text.size=68;text.textFill.color=new vec4(.45,1,.84,1);
    text.horizontalAlignment=HorizontalAlignment.Center;text.verticalAlignment=VerticalAlignment.Center;
    function status(msg){badge.enabled=!!msg;if(msg){text.text='PolySpecs   /   '+msg;log('Live '+msg)}}
    function transmit(o){
        if(!joined||!socket||socket.readyState!==1)return;
        o.v=1;
        const body=JSON.stringify(o);
        socket.send(secure?secure.encrypt(body):body);
    }
    function join(){
        joined=true;
        transmit(secure?{t:'join',role:'lens'}:{t:'join',role:'lens',key:config.key});
    }
    function resync(){pending=null;state=null;status('Resyncing');transmit({t:'resync'})}
    function apply(message){
        if(message.v!==1)throw Error('Protocol mismatch');
        if(message.t==='waiting'||message.t==='idle'){state=null;pending=null;status('Waiting for Unity');return}
        if(message.t==='ready'){status('Receiving scene');return}
        if(message.t==='message'){send(message.topic,message.value);return}
        if(message.t==='chunk'){
            if(message.i===0)pending={epoch:message.e,n:message.n,parts:[],bytes:0};
            if(!pending||message.i!==pending.parts.length||pending.epoch!==message.e||message.n!==pending.n||pending.n>1024||typeof message.data!=='string')return resync();
            pending.bytes+=message.data.length;
            if(pending.bytes>32*1024*1024)throw Error('Preview snapshot too large');
            pending.parts.push(message.data);
            if(pending.parts.length===pending.n){
                const doc=JSON.parse(pending.parts.join(''));
                if(doc.types||doc.init||doc.symbols||!Array.isArray(doc.nodes)||doc.nodes.some(n=>n.scripts||n.clip))throw Error('Unexpected executable scene data');
                epoch=pending.epoch;sequence=0;pending=null;
                state=mount(doc,[]);status('');
            }
            return;
        }
        if(message.t!=='frame'||!state||pending)return;
        if(message.e!==epoch||message.s!==sequence+1)return resync();
        sequence=message.s;
        for(const row of message.changes){
            const node=state.map[row[0]];
            if(!node)return resync();
            node.p=M.vec(row[1]);node.q=M.vec(row[2]);node.s=M.vec(row[3]);node.active=!!row[4];node.visible=!!row[5];
            if(row[6]!=null&&node.label){node.label.text=row[6];node.label.color=M.color(...row[7])}
            if(row[8]&&row[8].length&&node.parts)for(let j=0;j<node.parts.length;j++)
                node.parts[j].color=M.color(...row[8][Math.min(j,row[8].length-1)]);
            if(row[9]&&node.light){node.light.color=M.color(...row[9]);node.light.intensity=row[10];node.light.enabled=!!row[11]}
            node.flipX=!!row[12];node.flipY=!!row[13];
            if(row[14]&&node.parts){
                state.visual.sprite(node,row[14][0]);node.order=row[14][1];
            }
            if(row[15]&&node.ui){
                const r=row[15];
                node.rect=r.slice(0,4);node.ui.fill=r[4];
                if(node.ui.group){node.ui.group.alpha=r[5];node.components.CanvasGroup.$enabled=true}
                if(node.ui.canvas)node.components.Canvas.$enabled=r[6];
            }
            if(row[16]&&node.parts&&node.parts[0])node.parts[0].uv=row[16];
        }
        if(state.ui)state.ui.refresh();
        state.adapter.sync(state);
    }
    function offline(ws){
        if(ws!==socket||closed)return;
        socket=null;pending=null;state=null;secure=null;joined=false;retry=delay;delay=Math.min(12,delay*2);
        status('Reconnecting');
    }
    function connect(){
        status('Connecting');
        try{
            secure=config.lan?polyLan.channel(config.key,true,{
                random:n=>crypto.getRandomValues(new Uint8Array(n)),
                encode:bytes=>Base64.encode(bytes),
                decode:text=>Base64.decode(text)
            }):null;
            const ws=internet.createWebSocket(config.endpoint);socket=ws;
            ws.onopen=()=>{
                if(ws!==socket)return;
                delay=1;
                if(secure)status('Pairing on Wi-Fi');
                else join();
            };
            ws.onmessage=event=>{
                if(ws!==socket)return;
                try{
                    if(secure&&!secure.ready){
                        secure.accept(event.data);
                        ws.send(secure.hello);
                        join();
                        return;
                    }
                    apply(JSON.parse(secure?secure.decrypt(event.data):event.data));
                }catch(e){log('Live frame rejected '+e);ws.close();offline(ws)}
            };
            ws.onerror=()=>{try{ws.close()}catch(_){}offline(ws)};
            ws.onclose=()=>offline(ws);
        }catch(e){log('Connection failed '+e);offline(socket)}
    }
    connect();
    let previous=false,point=null;
    const frames=[null,null,null],held=[false,false,false];
    return {
        pointer(x,y,held,id){
            point={t:'input',x,y,held,id};
            if(previous!==held){transmit(point);point=null;previous=held}
        },
        spatial(data){
            const slot=data.slot;
            data.t='spatial';
            if(data.mask===0)data.joints=[];
            if(data.cancel||held[slot]!==data.held){transmit(data);frames[slot]=null;held[slot]=!!data.held}
            else frames[slot]=data;
        },
        surface(hit){transmit({t:'surface',hit})},
        message(topic,value){transmit({t:'message',topic,value})},
        tick(dt){
            elapsed+=dt;
            if(!socket&&!closed&&(retry-=dt)<=0)connect();
            if(elapsed>=1/30){
                if(point){transmit(point);point=null}
                for(let i=0;i<3;i++)if(frames[i]){transmit(frames[i]);frames[i]=null}
                elapsed=0;
            }
        },
        close(){closed=true;if(socket)socket.close();if(!isNull(badge))badge.destroy()}
    };
}
