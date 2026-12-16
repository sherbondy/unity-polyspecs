// The exported game owns the sequence, note synthesis, pan, progress and
// feedback. Web Audio only schedules the stereo buffers from Lens Preview.
import {onScreen} from './on-screen.js';
import {doc,program,polyScene,polyLensSounds,polySoundStream,polyPreviewSound} from 'polyspecs:echo';

const hz=48000,frames=800,step=frames/hz;
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function output(){
    const block=[new Float32Array(frames),new Float32Array(frames)];
    const active=new Set();
    let context,start=0,muted=false,written=false;
    function enable(){
        if(muted||!window.AudioContext)return;
        try{
            context??=new AudioContext({latencyHint:'interactive'});
            if(context.state!=='running')context.resume().catch(()=>{});
        }catch{context=null}
    }
    function stop(){
        for(const source of active)source.stop();
        active.clear();start=0;
    }
    function control(){
        return {
            maxFrameSize:frames,getPreferredFrameSize:()=>frames,
            enqueueAudioFrame(data,size){
                if(size.x!==frames||size.y!==2)throw Error('Unexpected mix format');
                const volume=this.source.volume;
                for(let i=0;i<frames;i++){
                    block[0][i]+=data[i*2]*volume;
                    block[1][i]+=data[i*2+1]*volume;
                }
                written=true;
            }
        };
    }
    const driver=polySoundStream(polyPreviewSound(),Array.from({length:4},()=>({control:control()})));
    const tracks={$stream:{driver}},slots=new Map();
    const obj={createComponent(){
        return {spatialAudio:{},set audioTrack(output){output.control.source=this},
            play(){},stop(){},destroy(){},pause(){},resume(){}};
    }};
    function pump(state,game){
        written=false;
        for(const channel of block)channel.fill(0);
        for(const source of game.voices){
            if(!slots.has(source))slots.set(source,{obj});
            polyLensSounds(slots.get(source),source.$node,state,tracks,true);
        }
        state.sounds.analysis.flush();
        if(!written||muted||context?.state!=='running')return;
        const buffer=context.createBuffer(2,frames,hz);
        for(let i=0;i<2;i++)buffer.copyToChannel(block[i],i);
        const node=context.createBufferSource();
        node.buffer=buffer;
        node.connect(context.destination);
        node.onended=()=>{active.delete(node);node.disconnect()};
        active.add(node);
        const now=context.currentTime;
        if(start<now+.003||start>now+.2)start=now+.051;
        node.start(start);
        start+=step;
    }
    return {pump,enable,stop,toggle(){
        muted=!muted;
        if(muted)stop();else enable();
        return muted;
    }};
}

function mount(root){
    const one=q=>root.querySelector(q),all=q=>Array.from(root.querySelectorAll(q));
    const scores=one('[data-score]'),prompt=one('[data-prompt]'),mute=one('[data-mute]');
    const play=one('[data-play]'),reset=one('[data-reset]'),keys=all('[data-note]');
    const markers=all('[data-steps] i'),bars=all('[data-bands] i');
    const state=polyScene(doc,program,{bytes}),audio=output();
    const game=state.find('Echo Keys').scripts.find(c=>c.$type.endsWith('.EchoKeys'));
    const notes=['C','E','G','A'];
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const hands=[null,null],pending=[];
    let frame=0,visible=false,last=0,accumulator=0,hold=0;
    const write=(node,label)=>{if(node.textContent!==label)node.textContent=label};
    const label=t=>t.$node.label.text;

    function draw(){
        write(scores,label(game.score));write(play,label(game.action));
        write(prompt,label(game.prompt));
        const played=[];
        for(let i=0;i<keys.length;i++){
            keys[i].toggleAttribute('data-sounding',game.halos[i].$node.active);
            keys[i].setAttribute('aria-disabled',String(!!game.listening));
        }
        for(let i=0;i<markers.length;i++){
            const c=game.steps[i].$node.parts[0].color;
            markers[i].style.backgroundColor='rgb('+[c.r,c.g,c.b].map(v=>Math.round(v*255)).join(',')+')';
            markers[i].toggleAttribute('data-filled',i<game.cursor);
            if(i<game.cursor)played.push(notes[game.phrase[i]]);
        }
        one('[data-steps]').setAttribute('aria-label',game.length?
            game.cursor+' of '+game.length+' correct'+(played.length?', '+played.join(', '):''):'Free play');
        for(let i=0;i<bars.length;i++){
            const level=Math.min(1,game.bars[i].$node.s.y/.112);
            bars[i].style.transform='scaleY('+(motion.matches ? .08 : level)+')';
        }
        if(game.ready&&!root.hasAttribute('data-ready')){
            root.setAttribute('data-ready','');
            for(const b of all('button'))b.disabled=false;
        }
    }
    function tick(){
        // Hover, select, release and cancel. Queue fast repeats so they
        // reach the same XRI targets with a clean edge between selections.
        for(let i=0;i<hands.length;i++){
            if(!hands[i]&&pending.length&&!hands.some(h=>h?.target===pending[0]))
                hands[i]={target:pending.shift(),age:0};
            const h=hands[i],slot=i+1;
            if(!h)continue;
            if(h.age===3){
                state.spatial.update({slot,cancel:true});hands[i]=null;
            }else{
                const p=state.world(h.target.$node).p;
                state.spatial.update({slot,x:.5,y:.5,held:h.age===1,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
                h.age++;
            }
        }
        state.tick(step);
        audio.pump(state,game);
        hold-=step;
    }
    function render(now){
        frame=0;
        accumulator+=last?Math.min(.1,(now-last)/1000):step;
        last=now;
        while(accumulator>=step){tick();accumulator-=step}
        draw();
        if(!game.ready||game.listening||game.halos.some(h=>h.$node.active)||pending.length||hold>0||hands.some(Boolean))
            wake();
        else last=0;
    }
    function wake(){
        if(visible&&!document.hidden&&!frame)frame=requestAnimationFrame(render);
    }
    function suspend(){
        cancelAnimationFrame(frame);frame=last=accumulator=0;
        audio.stop();
    }
    function press(key){
        if(!game.ready||pending.length>12)return;
        audio.enable();
        if(key===game.reset)pending.length=0;
        pending.push(key);hold=1.15;wake();
    }
    for(const [i,b] of keys.entries())b.addEventListener('click',()=>press(game.keys[i]));
    play.addEventListener('click',()=>press(game.play));
    reset.addEventListener('click',()=>press(game.reset));
    root.addEventListener('keydown',e=>{
        if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||!/^[1-4]$/.test(e.key))return;
        e.preventDefault();press(game.keys[Number(e.key)-1]);
    });
    mute.addEventListener('click',()=>{
        const silent=audio.toggle();
        mute.setAttribute('aria-pressed',String(silent));
        write(mute.querySelector('span'),silent?'Sound off':'Sound on');
    });
    if(!window.AudioContext){
        mute.hidden=true;
        write(one('.echo-footer'),'Sound is unavailable in this browser. Follow the light rings and repeat the phrase.');
    }
    onScreen(root,show=>{visible=show;if(visible)wake();else suspend()});
    document.addEventListener('visibilitychange',()=>document.hidden?suspend():wake());
    window.addEventListener('pagehide',suspend);
    window.addEventListener('pageshow',wake);
}
const root=document.querySelector('[data-echo]');
if(root)mount(root);
