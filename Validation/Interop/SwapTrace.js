// Read the original game, presentation and UI. Two bot runs receive a
// seed and time. The manual run also receives recorded hand poses.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let steps=0,settled=0,last='',previous=0,total=0,refs=null,done=false,records=0;
    const dt={frameDelta:1/32},periods=[],say=t=>print('[PolySpecs] '+t);
    function flush(){if(periods.length)say('Periods '+periods.splice(0).join(' '))}
    const bytes=new Uint8Array(8192),out=new DataView(bytes.buffer);
    function codeOf(id){
        if(id==='Orange')return 5;
        if(!/^Gems_[0-4]$/.test(id))throw Error('Unexpected sprite '+id);
        return Number(id.slice(5));
    }
    function grid(s,g){
        let count=0,x=0,y=0,xx=0,yy=0,xy=0,at=0,model='';
        const board=Array(100).fill('.'),active=new Set();
        if(g.width!==10||g.height!==10)throw Error('Unexpected dimensions');
        for(let b=0;b<10;b++)for(let a=0;a<10;a++){
            const c=g.gridArray[a*g.height+b];
            const id=c.gemGrid?1+codeOf(c.gemGrid.gem.sprite.name):0;
            model+=String.fromCharCode(65+id+(c.hasGlass?8:0));
        }
        for(const n of s.nodes)
            if(n.name==='destroyParticles'&&!n.dead&&s.active(n))active.add(n.parent);
        for(const n of s.nodes){
            if(n.name!=='sprite'||n.dead||!s.active(n)||!s.map[n.parent]?.name.startsWith('pfGemGridVisual'))continue;
            if(!n.visible||!n.sprite)throw Error('Invisible gem');
            const code=codeOf(n.sprite.name),pose=s.world(n),p=pose.p,t=pose.s,c=n.parts[0].color;
            if(p.z!==0||c.r!==1||c.g!==1||c.b!==1)throw Error('Unexpected plane or color');
            const a=Math.floor(p.x),b=Math.floor(p.y);
            const fx=active.has(n.parent),animated=t.x!==1||t.y!==1||c.a!==1;
            out.setUint8(at++,code|(fx?8:0)|(animated?16:0));
            out.setFloat32(at,p.x,true);out.setFloat32(at+4,p.y,true);at+=8;
            if(animated){
                out.setFloat32(at,t.x,true);out.setFloat32(at+4,t.y,true);out.setFloat32(at+8,c.a,true);at+=12;
            }
            if(a>=0&&a<10&&b>=0&&b<10){
                const k=a+10*b;
                board[k]=board[k]==='.'?String(code):'x';
            }
            const w=1+code;
            x+=w*p.x;y+=w*p.y;xx+=w*p.x*p.x;yy+=w*p.y*p.y;xy+=w*p.x*p.y;
            count++;
        }
        for(let i=0;i<at;i+=384)say('Gems '+steps+' data '+i+' '+Base64.encode(bytes.slice(i,Math.min(at,i+384))));
        return [count,board.join(''),x,y,xx,yy,xy,model,at].join('|');
    }
    // A recording from the project’s own screen controller. Even rows use
    // a pinch ray. Odd rows sample an index tip along the panel normal.
    // The first swipe is an illegal exchange and must consume no moves.
    const swipes=[[34,0,0,0,1],[40,2,0,2,1],[181,1,0,2,0],[286,5,0,6,0],[353,1,1,1,2],[421,0,1,1,1],[488,0,0,1,0],[593,2,0,2,1],[697,1,1,1,2],[765,1,0,1,1],[832,1,1,2,1]];
    function hands(s,submit,frame){
        for(let i=0;i<swipes.length;i++){
            const [end,x,y,a,b]=swipes[i],direct=(i&1)!==0;
            const samples=direct?[5,2,.1,0,.1,2,5]:[0,1,1,1,0];
            const j=frame-end+(direct?5:4);
            if(j<0||j>=samples.length)continue;
            const t=Math.max(0,Math.min(1,(j-(direct?2:1))*.5));
            const view=s.component(s.map[s.doc.camera],'Camera');
            const uv=s.call('Camera','WorldToViewportPoint',view,[{x:x+.5+(a-x)*t,y:y+.5+(b-y)*t,z:0}]);
            const board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth,s.doc.screenPoke);
            const u=(uv.x-.5)*board.width,v=(uv.y-.5)*board.height;
            if(direct){
                const joints=Array(182).fill(0);
                joints[70]=u;joints[71]=v;joints[72]=board.distance-samples[j];joints[76]=1;
                submit({slot:2,joints,mask:1<<10,estimated:0,held:false,ray:[0,0,0,0,0,-1]});
            }else{
                submit({slot:2,held:!!samples[j],strength:samples[j],ray:[0,0,0,u,v,board.distance]});
            }
        }
    }
    function watch(s){
        const script=(n,k)=>n.scripts.find(x=>x.$type===k);
        const model=script(s.find('Match3'),'Match3'),visual=script(s.find('Match3Visual'),'Match3Visual');
        const ui=s.find('Match3UI');
        const [moves,score,target,result,remaining]=['movesText','scoreText','targetScoreText','winLose/text','glassText'].map(k=>s.find(k,ui));
        const label=n=>script(n,'TMPro.TextMeshProUGUI').m_text;
        return function(){
            const status=s.active(result)?label(result):'-';
            let glass=0;
            const g=model.grid;
            for(let x=0;x<g.width;x++)for(let y=0;y<g.height;y++)if(g.gridArray[x*g.height+y].hasGlass)glass++;
            if(visual.state===3)settled++;
            const fields=[visual.state,model.moveCount,model.score,glass,label(moves),label(score),s.active(target)?'score='+label(target):'glass='+label(remaining),status].join('|');
            if(last!==fields||steps%16===0||settled===40){
                say('Move '+steps+'|'+fields+'|'+grid(s,g));last=fields;records++;
            }
            if(settled===40){
                flush();s.apiUsage.emit(say);
                say('Match | '+steps+' frames, '+records+' records, '+total+' intervals PASS');
                done=true;
            }else if(steps>=2400)throw Error('Game stalled');
        };
    }
    let manual=false;
    return function(s,submit){
        if(done)return dt;
        const now=Number(getRealTimeNanos());
        if(steps===0){
            manual=!s.find('Match3Bot');
            s.call('Random','InitState',null,[4]);
        }
        else{
            periods.push(Math.round((now-previous)/1000));total++;
            if(periods.length>=48)flush();
            if(!refs)refs=watch(s);
            refs();
        }
        if(manual&&!done)hands(s,submit,steps+1);
        previous=now;steps++;
        return dt;
    };
})();
