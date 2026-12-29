// Live preview consumes typed scene data. No script source or method tables cross the wire.
function polyLive(config,mount,log,send) {
    const internet=require('LensStudio:InternetModule'),M=polyMath();
    let socket,secure=null,joined=false,closed=false,retry=0,elapsed=0,delay=1,state=null,pending=null,epoch=0,sequence=0;
    let localHands=null,dirty=false,report=false,fragment=null,sources=new Map();
    const keyboard=typeof polyLiveKeyboard==='function'?polyLiveKeyboard(transmit,polyKeyboard):null;
    const badge=global.scene.createSceneObject('Play to Lens');
    badge.setParent(script.getSceneObject());badge.getTransform().setLocalPosition(new vec3(0,0,-85));
    const text=badge.createComponent('Component.Text');text.size=68;text.textFill.color=new vec4(.45,1,.84,1);
    text.horizontalAlignment=HorizontalAlignment.Center;text.verticalAlignment=VerticalAlignment.Center;
    function status(msg){badge.enabled=!!msg;if(msg){text.text='PolySpecs   /   '+msg;log('Live '+msg)}}
    function transmit(o){
        if(!joined||!socket)return false;
        const ws=socket;
        if(ws.readyState!==1){offline(ws,'Connection interrupted');return false}
        try{
            o.v=1;
            const body=JSON.stringify(o);
            ws.send(secure?secure.encrypt(body):body);
            return socket===ws;
        }catch(_){
            offline(ws,'Connection interrupted');
            return false;
        }
    }
    function join(){
        joined=true;
        const info=global.deviceInfoSystem;
        const client=info&&info.isEditor()?'studio':info&&info.isSpectacles()?'specs':'other';
        transmit({t:'join',role:'lens',client,report:true,pulse:true,textInput:keyboard?true:undefined,key:secure?undefined:config.key});
    }
    // A slot addresses a single Unity Mesh across all filters and override
    // streams in this snapshot. Decode every edit before touching the scene.
    function trackMeshes(){
        sources=new Map();
        if(!state.meshes)return;
        for(const n of state.nodes){
            const raw=n.raw;
            if(raw.liveFilter!=null&&raw.filterMesh!=null&&!n.drawMesh)state.meshes.getMesh(n,false);
            for(const key of ['liveFilter','liveStream']){
                const index=raw[key];
                if(index==null)continue;
                if(!Number.isSafeInteger(index)||index<0)throw Error('Invalid live mesh slot');
                if(!sources.has(index))sources.set(index,{liveFilter:[],liveStream:[]});
                sources.get(index)[key].push(n);
            }
        }
    }
    function updateMeshes(rows){
        if(!Array.isArray(rows)||rows.length>sources.size)return false;
        const work=new Map();
        for(const [index,info,data] of rows){
            const slot=sources.get(index);
            if(!slot||work.has(slot))return false;
            let bytes;
            if(typeof data==='string')bytes=state.adapter.bytes(data);
            else{
                if(!Array.isArray(data)||!slot.bytes||data.length>256)return false;
                bytes=new Uint8Array(slot.bytes);
                let end=0;
                for(const [start,payload] of data){
                    if(!Number.isSafeInteger(start)||start<end||typeof payload!=='string')return false;
                    const span=state.adapter.bytes(payload);
                    end=start+span.length;
                    if(end>bytes.length||!span.length)return false;
                    bytes.set(span,start);
                }
            }
            const mesh=state.meshes.decode(info,bytes);
            work.set(slot,{mesh,bytes});
        }
        for(const [slot,{mesh,bytes}] of work){
            slot.bytes=bytes;
            for(const n of slot.liveFilter)state.meshes.assign(n,mesh,false);
            for(const n of slot.liveStream)state.meshes.setStream(n,mesh);
        }
        return true;
    }
    function detach(){
        if(keyboard)keyboard.close();
        if(localHands){
            localHands.clear();
            if(localHands.draw(0,dirty))state.adapter.sync(state);
        }
        localHands=null;dirty=false;pending=null;state=null;fragment=null;sources.clear();
        point=null;previous=false;held.fill(false);frames.fill(null);
        contactMoves.clear();contactHeld.clear();
    }
    function resync(){detach();status('Resyncing');transmit({t:'resync'})}
    function apply(message){
        if(message.v!==1)throw Error('Protocol mismatch');
        if(message.t==='waiting'||message.t==='idle'){detach();status('Waiting for Unity');return}
        if(message.t==='ready'){report=message.report===true;status('Receiving scene');return}
        if(message.t==='text'){
            if(keyboard&&state&&!pending&&message.e===epoch)keyboard.apply(message);
            return;
        }
        if(message.t==='message'){send(message.topic,message.value);return}
        if(message.t==='chunk'){
            if(message.i===0){fragment=null;if(keyboard)keyboard.close()}
            if(message.i===0)pending={epoch:message.e,n:message.n,parts:[],bytes:0};
            if(!pending||message.i!==pending.parts.length||pending.epoch!==message.e||message.n!==pending.n||!Number.isSafeInteger(pending.n)||pending.n<1||pending.n>1024||typeof message.data!=='string')return resync();
            pending.bytes+=message.data.length;
            if(pending.bytes>32*1024*1024)throw Error('Preview snapshot too large');
            pending.parts.push(message.data);
            if(pending.parts.length===pending.n){
                const doc=JSON.parse(pending.parts.join(''));
                if(doc.types||doc.init||doc.symbols||!Array.isArray(doc.nodes)||doc.nodes.some(n=>n.scripts||n.clip))throw Error('Unexpected executable scene data');
                epoch=pending.epoch;sequence=0;pending=null;
                contactMoves.clear();contactHeld.clear();
                state=mount(doc,[]);trackMeshes();dirty=true;
                localHands=polyLiveHands(M,state);
                if(report&&!transmit({t:'mounted',e:epoch}))return;
                status('');log('Live scene received #'+epoch+(localHands?' | local hands':''));
            }
            return;
        }
        if(message.t!=='frame'||!state||pending)return;
        if(message.e!==epoch||message.s!==sequence+1)return resync();
        if(message.i!==undefined){
            // Keep displaying the last complete frame while the transfer runs.
            const {n,i,data}=message;
            if(!Number.isSafeInteger(n)||n<1||n>1024||typeof data!=='string'||data.length>32768)return resync();
            if(i===0&&!fragment)fragment={n,parts:[]};
            if(!fragment||fragment.n!==n||i!==fragment.parts.length)return resync();
            fragment.parts.push(data);
            if(fragment.parts.length<n)return;
            message=JSON.parse(fragment.parts.join(''));fragment=null;
            if(message.v!==1||message.t!=='frame'||message.i!==undefined||message.e!==epoch||message.s!==sequence+1)return resync();
        }else if(fragment)return resync();
        if(!Array.isArray(message.changes)||message.changes.some(row=>!Array.isArray(row)||!state.map[row[0]]))return resync();
        if(message.meshes!==undefined&&!updateMeshes(message.meshes))return resync();
        sequence=message.s;
        for(const row of message.changes){
            const node=state.map[row[0]];
            if(!node)return resync();
            node.p=M.vec(row[1]);node.q=M.vec(row[2]);node.s=M.vec(row[3]);state.enable(node,row[4]);node.visible=!!row[5];
            if(row[6]!=null&&node.label){node.label.text=row[6];node.label.color=M.color(...row[7])}
            if(row[8]&&row[8].length&&node.parts)for(let j=0;j<node.parts.length;j++)
                node.parts[j].color=M.color(...row[8][Math.min(node.parts[j].slot??j,row[8].length-1)]);
            if(row[9]&&node.light){node.light.color=M.color(...row[9]);node.light.intensity=row[10];node.light.enabled=!!row[11]}
            node.flipX=!!row[12];node.flipY=!!row[13];
            if(row[14]&&node.parts){
                const image=row[14];
                if(image.length>=8&&state.slices)state.slices.change(node,image.slice(3,8));
                state.visual.sprite(node,image[0],image[2]);node.order=image[1];
            }
            if(row[15]&&node.ui){
                const r=row[15];
                node.rect=r.slice(0,4);node.ui.fill=r[4];
                const u=node.ui,flags=r[8]??7;
                if(r[7])u.tint=r[7];
                if(u.group){
                    u.group.alpha=r[5];node.components.CanvasGroup.$enabled=!!(flags&1);
                    if(r.length>8){
                        u.group.interact=!!(flags&2);u.group.blocks=!!(flags&4);u.group.ignore=!!(flags&8);
                    }
                }
                if(r.length>8){
                    if(u.mask?.component){
                        u.mask.component.$enabled=!!(flags&16);
                        if(u.mask.rectOnly)u.mask.show=!!(flags&32);
                        if(r[9])u.mask.padding=r[9];
                    }
                    if(u.ray!==undefined){
                        state.ui.target(node,!!(flags&64));
                        u.maskable=!(flags&128);
                        u.cull=!!(flags&256);
                        if(r.length>10)u.hitPadding=r[10]||null;
                    }
                }
                if(r[11]&&state.ui.pictures)state.ui.pictures.live(node,r[11]);
                if(node.ui.canvas){
                    node.components.Canvas.$enabled=r[6];
                    if(r[12]>0)u.referencePixels=r[12];
                }
            }
            if(row[16]&&node.parts&&node.parts[0])node.parts[0].uv=row[16];
            if(row[17])node.liveOptions=row[17];
            if(row[18]&&node.line&&state.lines)state.lines.load(node,row[18]);
            if(row[19]&&node.fx&&state.particles)state.particles.live(node,row[19]);
            if(row[20]&&node.morph&&state.morphs)row[20].forEach((weight,i)=>state.morphs.set(node,i,weight));
            if(row[21]?.length&&node.parts)for(let j=0;j<node.parts.length;j++){
                const p=node.parts[j],v=row[21][Math.min(p.slot??j,row[21].length-1)];
                if(!v||v.length<7)continue;
                if(p.highlight&&v[7])p.liveHighlight=v[7];
                if(!p.uv||v[0].some((x,i)=>p.uv[i]!==x))p.uv=v[0];
                p.metallic=v[1];p.roughness=v[2];
                p.liveValues={'@_BumpScale':v[3],'@_OcclusionStrength':v[4],'@_Cutoff':v[5],'@_EmissionColor':v[6]};
                p.mapVersion=(p.mapVersion||0)+1;
            }
            if(row[22]&&node.light){
                if(row[22].length>=10)Object.assign(node.light,{shadows:row[22][7],shadowStrength:row[22][8],shadowNearPlane:row[22][9]});
                const [type,range,angle,inner,mask,useTemperature,temperature]=row[22];
                Object.assign(node.light,{type,range,angle,inner,mask,useTemperature,temperature});
            }
        }
        // Coalesce bursts and resolve local art once per display frame,
        // after tracking. An older Unity pose must never flash on screen.
        dirty=true;
    }
    // The device can silently lose a Wi-Fi route. An open socket does
    // not guarantee that the host can still receive a snapshot or input.
    // Native heartbeats are invisible to Lens scripts. Only enforce an
    // idle deadline after the relay explicitly enables application pulses.
    let paused=false,quiet=0,partial=0,ack=false,pulses=false;
    const direct=config.lan&&config.endpoint.startsWith('ws://');
    function offline(ws,reason){
        if(ws!==socket||closed)return;
        socket=null;
        joined=false;secure=null;report=false;
        quiet=partial=elapsed=0;ack=pulses=false;
        retry=delay;delay=Math.min(12,delay*2);
        // Detach before closing. Some WebSocket implementations dispatch
        // close synchronously. A late callback must not clear a new session.
        try{ws?.close()}catch(_){}
        detach();
        status(reason||'Reconnecting');
    }
    function watchdog(dt){
        if(!socket){
            if((retry-=dt)<=0)connect();
            return;
        }
        quiet+=dt;
        if(!joined){
            if(quiet>=12)offline(socket,secure&&socket.readyState===1?'Pairing timed out':direct?'Check Wi-Fi link':'Check relay');
            return;
        }
        if(socket.readyState!==1){offline(socket,'Connection interrupted');return}
        if(!ack&&quiet>=10){offline(socket,'Check session');return}
        if(pulses&&quiet>=35){offline(socket,'Connection interrupted');return}
        if(pending||fragment){
            partial+=dt;
            if(partial>=15)offline(socket,'Transfer interrupted');
        }else partial=0;
    }
    function connect(){
        if(closed||paused||socket)return;
        status('Connecting');
        try{
            secure=config.lan?polyLan.channel(config.key,true,{
                random:n=>crypto.getRandomValues(new Uint8Array(n)),
                encode:bytes=>Base64.encode(bytes),
                decode:text=>Base64.decode(text)
            }):null;
            const address=direct?config.endpoint.replace(/\/?$/,'/'):config.endpoint;
            const ws=internet.createWebSocket(address);
            if(!ws)throw Error('Socket unavailable');
            socket=ws;
            let opened=false;
            ws.onopen=()=>{
                if(ws!==socket||closed||opened)return;
                quiet=0;opened=true;
                if(secure)status(direct?'Pairing on Wi-Fi':'Pairing over WSS');
                else join();
            };
            ws.onmessage=event=>{
                if(ws!==socket||closed)return;
                try{
                    if(secure&&!secure.ready){
                        secure.accept(event.data);
                        ws.send(secure.hello);
                        quiet=0;
                        join();
                        return;
                    }
                    const packet=JSON.parse(secure?secure.decrypt(event.data):event.data);
                    if(!joined||packet.v!==1)throw Error('No matching session');
                    quiet=0;ack=true;delay=1;
                    if(packet.t==='pulse'){pulses=true;return}
                    if(packet.t==='chunk'||packet.t==='frame')partial=0;
                    apply(packet);
                }catch(_){
                    log('Live frame rejected');
                    offline(ws,secure&&!secure.ready?'Pairing failed':'Check session');
                }
            };
            ws.onerror=()=>{
                if(ws!==socket||closed)return;
                log('Live transport error during '+(opened?'session':'connect'));
                offline(ws,opened?'Connection interrupted':direct?'Check Wi-Fi link':'Check relay');
            };
            ws.onclose=event=>{
                if(closed||ws!==socket)return;
                const code=event?.code;
                log('Live transport closed | '+(Number.isInteger(code)?code:0));
                offline(ws,opened?code===1008?'Check session':'Reconnecting':direct?'Check Wi-Fi link':'Check relay');
            };
        }catch(_){
            log('Live transport unavailable');
            offline(socket,direct?'Check Wi-Fi link':'Check relay');
        }
    }
    // The Unity host opts in per snapshot. Keep all fingers from one
    // Lens together. Moves share one packet per preview tick. Never merge
    // a down/up edge into the following move or into a reused finger.
    const contactMoves=new Map(),contactHeld=new Set();
    function flushContacts(){
        if(!contactMoves.size)return;
        transmit({t:'touches',e:epoch,rows:Array.from(contactMoves.values())});
        contactMoves.clear();
    }
    function contact(slot,x,y,held,cancel=false,pressure=1){
        if(!state?.doc?.remoteTouches||pending)return;
        const before=contactHeld.has(slot),down=!!held&&!cancel;
        if(!before&&!down)return;
        if(down)contactHeld.add(slot);else contactHeld.delete(slot);
        contactMoves.set(slot,[slot,cancel?0:x,cancel?0:y,down,down?pressure:0,!!cancel]);
        if(before!==down)flushContacts();
    }
    let previous=false,point=null;
    const frames=[null,null,null],held=[false,false,false];
    // Preserve full-precision data for drawing. On the wire, trim decimal
    // noise from the 182 scalar pose components before JSON / encryption.
    function sendHand(data){
        if(data.joints&&data.joints.length){
            const joints=data.joints.map(x=>Math.round(x*1e6)/1e6);
            transmit({...data,joints});
        }else transmit(data);
    }
    connect();
    return {
        contact,
        pointer(x,y,held,id){
            contact(0,x,y,held);
            if(!state)return;
            point={t:'input',x,y,held,id};
            if(previous!==held){transmit(point);point=null;previous=held}
        },
        spatial(data){
            if(!state)return;
            if(state.doc.display&&!data.cancel&&data.ray){
                // Panel projection replaces the stage ray with a ray from
                // the Unity camera. Its pose and any tracked skeleton would
                // otherwise refer to different spaces. Send aim alone and
                // still satisfy the same relay contract as a spatial Lens.
                const rotation=M.ar(M.look(M.vec(data.ray.slice(3))));
                data={...data,rotation,mask:0,estimated:0,joints:[]};
            }
            if(localHands)localHands.input(data);
            const slot=data.slot;
            contact(slot,data.x,data.y,data.held,data.cancel,slot?data.strength:1);
            data.t='spatial';
            if(data.mask===0)data.joints=[];
            if(data.cancel||held[slot]!==data.held){sendHand(data);frames[slot]=null;held[slot]=!!data.held}
            else frames[slot]=data;
        },
        surface(hit){if(state)transmit({t:'surface',hit})},
        message(topic,value){transmit({t:'message',topic,value})},
        pause(value){
            if(closed||paused===!!value)return;
            paused=!!value;
            if(paused){
                if(socket)offline(socket,'Paused');
                retry=0;delay=1;
            }else connect();
        },
        tick(dt){
            if(closed||paused)return;
            if(!Number.isFinite(dt)||dt<0)dt=0;
            watchdog(dt);
            keyboard?.flush();
            if(state){
                if(dirty&&state.ui)state.ui.refresh();
                const drawn=localHands&&localHands.draw(dt,dirty);
                if(dirty||drawn)state.adapter.sync(state);
                dirty=false;
            }
            elapsed+=dt;
            if(elapsed>=1/30){
                flushContacts();
                if(point){transmit(point);point=null}
                for(let i=0;i<3;i++)if(frames[i]){sendHand(frames[i]);frames[i]=null}
                elapsed%=1/30;
            }
        },
        close(){
            if(closed)return;
            const ws=socket;
            closed=true;joined=false;socket=null;secure=null;
            detach();
            try{ws?.close()}catch(_){}
            if(!isNull(badge))badge.destroy();
        }
    };
}
