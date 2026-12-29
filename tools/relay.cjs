// Development only. No public discovery, files, code loading or command channel.
const {WebSocketServer,WebSocket}=require('ws');
const {channel}=require('./lan.cjs');
const {isIPv4}=require('node:net');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs');
const http=require('node:http');
const https=require('node:https');
const io={random:randomBytes,encode:a=>Buffer.from(a).toString('base64'),decode:s=>new Uint8Array(Buffer.from(s,'base64'))};
function privateAddress(s){
    if(!isIPv4(s))return false;
    const [a,b]=s.split('.').map(Number);
    return s==='127.0.0.1'||a===10||a===172&&b>=16&&b<32||a===192&&b===168;
}
function start({port=7568,host='127.0.0.1',lensKey,editorKey,cert,key,lanHost,lanKey,lanPort=7569,trace=null}) {
    // Opt-in troubleshooting records transport milestones, never IPs, headers,
    // scene contents, credentials or input. Local preview can mask a device failure.
    let serial=0;
    const marks=new WeakMap();
    function mark(socket,step) {
        if(!trace||!socket)return;
        if(!marks.has(socket))marks.set(socket,{peer:++serial,side:socket.localAddress===socket.remoteAddress?'local':'network'});
        try{trace({time:Date.now(),...marks.get(socket),step})}catch{}
    }
    if(lanHost&&(host!=='127.0.0.1'||!privateAddress(lanHost)||!Number.isInteger(lanPort)||lanPort<0||lanPort>65535||
        !/^[a-fA-F0-9]{64}$/.test(lanKey)||lanKey===lensKey||lanKey===editorKey))throw Error('Choose a private IPv4 address and a dedicated random LAN key');
    if(![lensKey,editorKey].every(k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{24,128}$/.test(k))||lensKey===editorKey)
        throw Error('Pair with two independent random keys');
    if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid port');
    if(host!=='127.0.0.1'&&(!key||!cert))throw Error('A LAN endpoint needs a certificate and key');
    const server=key&&cert?https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert),minVersion:'TLSv1.2'}):http.createServer();
    server.on('request',(_,res)=>{res.writeHead(404);res.end()});
    // Lens Studio runs an offscreen Preview alongside its visible panel. Mirror
    // a single editor to both without stealing the active pointer on hover.
    const lenses=new Set();
    let unity=null,owner=null,last=null,lastResync=0;
    const owners=[null,null,null];
    // A keyboard request is private to the paired client that initiated
    // input. Never fan it out to background Studio previews. Scene changes
    // (including visible labels) are still shared with all paired clients.
    let nextPeer=0,keyboard=null;
    let touchOwner=null;
    const contacts=new Set();
    function clearContacts(notify){
        if(notify&&contacts.size)send(unity,JSON.stringify({v:1,t:'touches',e:unity.epoch,
            rows:Array.from(contacts,slot=>[slot,0,0,false,0,true])}));
        contacts.clear();touchOwner=null;
    }
    function touches(ws,obj){
        if(!unity?.monitor||!unity.epoch||!ws.report||ws.mounted!==unity.epoch||obj.e!==ws.mounted||
            touchOwner&&touchOwner!==ws)return;
        const rows=obj.rows,seen=new Set(),clean=[];
        if(!Array.isArray(rows)||rows.length<1||rows.length>13)return ws.close(1008);
        for(const row of rows){
            if(!Array.isArray(row)||row.length!==6)return ws.close(1008);
            const [slot,x,y,held,pressure,cancel]=row;
            if(!Number.isInteger(slot)||slot<0||slot>12||seen.has(slot)||!bounded([x,y,pressure],3)||
                typeof held!=='boolean'||typeof cancel!=='boolean'||held&&cancel)return ws.close(1008);
            seen.add(slot);
            clean.push([slot,unit(x),unit(y),held,held?unit(pressure):0,cancel]);
        }
        for(const [slot,,,held] of clean)if(held)contacts.add(slot);else contacts.delete(slot);
        touchOwner=contacts.size?ws:null;
        send(unity,JSON.stringify({v:1,t:'touches',e:ws.mounted,rows:clean}));
    }
    const keyboardLayouts=new Set(['Text','Num','Url','Email','Phone']);
    function stamp(ws,event){
        if(unity?.textInput&&ws.textInput&&ws.mounted&&ws.mounted===unity.epoch){
            event.peer=ws.peer;event.e=ws.mounted;
        }
        return event;
    }
    function dismissKeyboard(disconnect=false){
        if(!keyboard)return;
        const {lens,e,request}=keyboard;
        keyboard=null;
        if(disconnect)send(unity,JSON.stringify({v:1,t:'text',op:'lost',e,request,peer:lens.peer}));
        else send(lens,JSON.stringify({v:1,t:'text',op:'close',e,request}));
    }
    // Caret positions use UTF-16 offsets. Older clients omit both values.
    // Never forward arbitrary additional fields from either peer.
    function caret(obj){
        const {anchor,focus,value}=obj;
        const valid=i=>Number.isInteger(i)&&i>=0&&i<=value.length;
        return valid(anchor)&&valid(focus)?{anchor,focus}:{};
    }
    function textCommand(obj){
        const {op,e,request,peer,layout,value,revision,selectAll}=obj;
        if(!unity.textInput||!unity.epoch||unity.epoch!==e||!id(request)||request<1)return;
        if(op==='open'){
            const lens=Array.from(lenses).find(p=>p.peer===peer&&p.textInput&&p.mounted===e);
            if(!lens||!keyboardLayouts.has(layout)||typeof value!=='string'||value.length>1024)return;
            dismissKeyboard();
            keyboard={lens,e,request,revision:0};
            const line=['MultiLineSubmit','MultiLineNewline'].includes(obj.line)?obj.line:undefined;
            send(lens,JSON.stringify({v:1,t:'text',op,e,request,layout,value,selectAll:!!selectAll,line,...caret(obj)}));
        }else if(keyboard&&keyboard.request===request&&keyboard.lens.peer===peer){
            if(op==='close')dismissKeyboard();
            else if(op==='sync'&&typeof value==='string'&&value.length<=1024&&revision===keyboard.revision)
                send(keyboard.lens,JSON.stringify({v:1,t:'text',op,e,request,revision,value,...caret(obj)}));
        }
    }
    function textEdit(ws,obj){
        const {op,e,request,revision,value}=obj;
        if(!keyboard||keyboard.lens!==ws||keyboard.request!==request||keyboard.e!==e)return;
        if(!['change','submit','dismiss'].includes(op)||!id(revision)||revision!==keyboard.revision+1||
            typeof value!=='string'||value.length>1024)return ws.close(1008);
        const range=caret(obj);
        if((Object.hasOwn(obj,'anchor')||Object.hasOwn(obj,'focus'))&&range.anchor===undefined)return ws.close(1008);
        keyboard.revision=revision;
        send(unity,JSON.stringify({v:1,t:'text',op,e,request,revision,peer:ws.peer,value,...range}));
        if(op!=='change')keyboard=null;
    }
    const bounded=(xs,n)=>Array.isArray(xs)&&xs.length===n&&xs.every(x=>Number.isFinite(x)&&Math.abs(x)<1e6);
    const id=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
    const unit=x=>Math.max(0,Math.min(x,1));
    function cancel(slot){
        owners[slot]=null;
        send(unity,JSON.stringify({v:1,t:'spatial',slot,cancel:true}));
    }
    function spatial(ws,obj){
        const {slot,held,x,y,ray,point,rotation,mode,strength}=obj;
        if(![0,1,2].includes(slot))return ws.close(1008);
        if(!unity||owners[slot]&&owners[slot]!==ws)return;
        if(obj.cancel===true){cancel(slot);return}
        if(typeof held!=='boolean'||![0,1,2,3].includes(mode)||!id(obj.id)||!bounded([x,y,strength],3)||
            !bounded(ray,6)||!bounded(point,3)||!bounded(rotation,4))return ws.close(1008);
        const result={v:1,t:'spatial',slot,held,x:unit(x),y:unit(y),id:obj.id,ray,point,rotation,mode,strength:unit(strength)};
        if(slot!==0){
            if(!Number.isInteger(obj.mask)||obj.mask<0||obj.mask>67108863||!Number.isInteger(obj.estimated)||
                obj.estimated<0||obj.estimated>67108863||!bounded(obj.joints,obj.mask===0?0:182))return ws.close(1008);
            result.mask=obj.mask;result.estimated=obj.estimated;result.joints=obj.joints;
        }
        owners[slot]=held||slot!==0?ws:null;
        send(unity,JSON.stringify(stamp(ws,result)));
    }
    const sockets=new WebSocketServer({server,maxPayload:256*1024,perMessageDeflate:false,clientTracking:true});
    const local=lanHost?http.createServer((_,res)=>{res.writeHead(404);res.end()}):null;
    const devices=local?new WebSocketServer({server:local,maxPayload:36*1024,perMessageDeflate:false}):null;
    function send(ws,body){
        if(!ws||ws.readyState!==WebSocket.OPEN)return;
        if(ws.bufferedAmount>8*1024*1024){ws.close(1013,'Resync');return}
        try{ws.send(ws.channel?ws.channel.encrypt(body):body)}
        catch{ws.terminate()}
    }
    const ready='{"v":1,"t":"ready"}',waiting='{"v":1,"t":"waiting"}';
    // Counts describe self-reported clients, not a hardware identity check.
    // A successful join is distinct from mounting the current snapshot.
    function peers(t='peers'){
        if(!unity)return;
        if(!unity.monitor){if(t==='ready')send(unity,ready);return}
        let devices=0,previews=0,mounted=0;
        for(const lens of lenses){
            if(lens.client==='studio')previews++;
            if(lens.client==='specs'){
                devices++;
                if(unity.epoch&&lens.mounted===unity.epoch)mounted++;
            }
        }
        send(unity,JSON.stringify({v:1,t,clients:lenses.size,devices,previews,mounted,e:unity.epoch||0}));
    }
    function lensReady(lens){
        lens.mounted=0;
        send(lens,lens.report?'{"v":1,"t":"ready","report":true}':ready);
    }
    function clear(ws) {
        if(ws===unity){
            dismissKeyboard();clearContacts(false);unity=null;owner=last=null;owners.fill(null);
            for(const lens of lenses)send(lens,waiting);
        }else if(lenses.delete(ws)){
            if(keyboard?.lens===ws)dismissKeyboard(true);
            if(touchOwner===ws)clearContacts(true);
            if(owner===ws){
                owner=null;
                if(last)send(unity,JSON.stringify({...last,held:false,id:0}));
            }
            owners.forEach((who,slot)=>{if(who===ws)cancel(slot)});
            if(!lenses.size)send(unity,waiting);else peers();
        }
    }
    function same(a,b){
        if(typeof a!=='string'||a.length>128)return false;
        const u=Buffer.from(a),v=Buffer.from(b);
        return u.length===v.length&&timingSafeEqual(u,v);
    }
    // Native pongs tell this endpoint whether its peer is alive. The Lens
    // scripting API cannot observe ping/pong, so opt-in clients also get
    // a small, one-way application message when the Editor is paused.
    const pulse='{"v":1,"t":"pulse"}';
    const beat=setInterval(()=>{
        for(const group of [sockets,devices])if(group)for(const ws of group.clients){
            if(!ws.alive){ws.terminate();continue}
            if(ws.readyState!==WebSocket.OPEN)continue;
            ws.alive=false;ws.ping();
            if(ws.pulse)send(ws,pulse);
        }
    },15000);
    beat.unref();
    function accept(ws,req,lan=false){
        const report=step=>{if(lan)mark(req.socket,step)};
        report('upgrade');
        if(lan&&req.headers.origin&&/^https?:/i.test(req.headers.origin))report('browser-origin');
        ws.on('close',code=>report('closed-'+code));
        if((lan?devices:sockets).clients.size>8||req.headers.origin&&/^https?:/i.test(req.headers.origin)){ws.close(1008);return}
        ws.alive=true;
        const auth=setTimeout(()=>{if(!ws.role)ws.close(1008)},4000);
        ws.on('pong',()=>{ws.alive=true});
        ws.on('error',()=>{clear(ws)});
        ws.on('close',()=>{clearTimeout(auth);clear(ws)});
        if(lan){
            ws.channel=channel(lanKey,false,io);
            ws.send(ws.channel.hello);
        }
        let now=Date.now(),samples=0;
        ws.on('message',(data,binary)=>{
            if(binary||!ws.role&&data.length>1024)return ws.close(1008);
            let obj,body=data.toString('utf8');
            try{
                if(lan){
                    if(!ws.channel.ready){ws.channel.accept(body);report("challenge");return}
                    body=ws.channel.decrypt(body);
                }
                obj=JSON.parse(body);
            }catch{report("invalid-message");return ws.close(1007)}
            if(!obj||obj.v!==1)return ws.close(1008);
            if(!ws.role){
                if(obj.t!=='join'||!['unity','lens'].includes(obj.role))return ws.close(1008);
                if(lan?obj.role!=='lens':!same(obj.key,obj.role==='unity'?editorKey:lensKey))return ws.close(1008);
                clearTimeout(auth);
                ws.role=obj.role;
                if(ws.role==='unity'){
                    if(unity&&unity.readyState===WebSocket.OPEN)return ws.close(1008,'Editor already paired');
                    unity=ws;ws.monitor=obj.monitor===true;ws.textInput=ws.monitor&&obj.textInput===true;
                    for(const lens of lenses)lensReady(lens);
                    if(lenses.size)peers('ready');else send(ws,waiting);
                }else{
                    ws.client=obj.client==='studio'||obj.client==='specs'?obj.client:'other';
                    ws.report=obj.report===true;
                    ws.peer=++nextPeer;ws.textInput=ws.report&&obj.textInput===true;
                    lenses.add(ws);report("paired");
                    ws.pulse=obj.pulse===true;
                    if(ws.pulse)send(ws,pulse);
                    if(unity){lensReady(ws);peers('ready')}else send(ws,waiting);
                }
                return;
            }
            if(ws!==unity&&!lenses.has(ws))return;
            if(Date.now()-now>=1000){now=Date.now();samples=0}
            if(ws.role==='lens'){
                if(++samples>240||Buffer.byteLength(body)>24576)return ws.close(1008);
                if(obj.t==='mounted'&&ws.report){
                    if(unity&&unity.epoch&&obj.e===unity.epoch&&ws.mounted!==obj.e){
                        ws.mounted=obj.e;peers();
                    }
                    return;
                }
                if(obj.t==='text'&&ws.textInput)return textEdit(ws,obj);
                if(obj.t==='spatial')return spatial(ws,obj);
                if(obj.t==='touches')return touches(ws,obj);
                if(obj.t==='surface'){
                    if(obj.hit!==null&&!bounded(obj.hit,6))return ws.close(1008);
                    return send(unity,JSON.stringify({v:1,t:'surface',hit:obj.hit}));
                }
                if(obj.t==='input'&&[obj.x,obj.y].every(Number.isFinite)&&typeof obj.held==='boolean'&&Number.isInteger(obj.id)&&obj.id>=-2147483648&&obj.id<=2147483647){
                    if(!unity||owner&&owner!==ws)return;
                    owner=obj.held?ws:null;
                    last={v:1,t:'input',x:Math.max(0,Math.min(obj.x,1)),y:Math.max(0,Math.min(obj.y,1)),held:obj.held,id:obj.id};
                    send(unity,JSON.stringify(stamp(ws,last)));
                } else if(obj.t==='message'&&typeof obj.topic==='string'&&typeof obj.value==='string'&&obj.topic.length<=64&&obj.value.length<=4096){
                    send(unity,JSON.stringify({v:1,t:'message',topic:obj.topic,value:obj.value}));
                } else if(obj.t==='resync'){
                    if(Date.now()-lastResync>150){send(unity,'{"v":1,"t":"resync"}');lastResync=Date.now()}
                }
                else ws.close(1008);
            } else if(obj.t==='text'&&ws.textInput)textCommand(obj);
            else if(['chunk','frame','message','idle'].includes(obj.t)){
                if(obj.t==='idle'||obj.t==='chunk'&&obj.i===0){
                    dismissKeyboard();clearContacts(false);
                    ws.epoch=obj.t==='idle'?0:obj.e;
                    for(const lens of lenses)lens.mounted=0;
                    peers();
                }
                for(const lens of lenses)send(lens,body);
            }
            else ws.close(1008);
        });
    }
    sockets.on('connection',(ws,req)=>accept(ws,req));
    if(devices){
        devices.on('connection',(ws,req)=>accept(ws,req,true));
        if(trace)local.on('connection',socket=>mark(socket,'tcp'));
        local.listen(lanPort,lanHost);
    }
    server.listen(port,host);
    return {server,local,close(){
        clearInterval(beat);
        for(const group of [sockets,devices])if(group){
            for(const ws of group.clients)ws.terminate();
            group.close();
        }
        if(local)local.close();
        server.close();
    }};
}
module.exports={start};
if(require.main===module){
    const option=(key,d)=>{const i=process.argv.indexOf(key);return i<0?d:process.argv[i+1]};
    const parent=Number(option('--parent',0));
    const traceFile=option('--trace',process.env.POLYSPECS_TRACE_FILE);
    const trace=traceFile?entry=>fs.appendFileSync(traceFile,JSON.stringify(entry)+'\n',{mode:0o600}):null;
    const service=start({trace,host:option('--host','127.0.0.1'),port:Number(option('--port','7568')),
        lanHost:process.env.POLYSPECS_LAN_HOST,lanKey:process.env.POLYSPECS_LAN_KEY,
        cert:option('--cert'),key:option('--key'),lensKey:process.env.POLYSPECS_KEY,editorKey:process.env.POLYSPECS_EDITOR_KEY});
    service.server.on('listening',()=>console.log('PolySpecs relay listening on port '+service.server.address().port));
    if(parent>0)setInterval(()=>{try{process.kill(parent,0)}catch{service.close();process.exit(0)}},2000).unref();
    process.once('SIGTERM',()=>service.close());
    process.once('SIGINT',()=>service.close());
}
