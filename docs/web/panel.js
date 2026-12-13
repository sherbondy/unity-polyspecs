import {polyScreenMapping} from 'polyspecs:screen';

function init(root){
    const find=key=>root.querySelector('[data-'+key+']');
    const ratios=Array.from(root.querySelectorAll('[data-ratio]'));
    const [x,y]=root.querySelectorAll('input'),stage=find('stage');
    const depth=find('distance'),gap=find('separation'),joints=new Array(182).fill(0);
    const set=(name,values)=>{
        for(const [key,value] of Object.entries(values))find(name).setAttribute(key,value);
    };
    let mapping,left,top;
    function aim(){
        const w=mapping.width,h=mapping.height;
        const a=x.valueAsNumber/100*w,b=(1-y.valueAsNumber/100)*h;
        joints[70]=a-w*.5;joints[71]=h*.5-b;joints[72]=mapping.distance-gap.valueAsNumber;
        const uv=mapping.pointer({slot:2,joints,mask:1<<10,estimated:0,held:false,ray:[0,0,0,joints[70],joints[71],mapping.distance]},true);
        if(!uv)return;
        find('gap').textContent=gap.valueAsNumber.toFixed(1)+' cm';
        find('depth').textContent=depth.value+' cm';
        const state=uv.held?'Pressed':uv.direct?'Hover':'Ray';
        if(find('contact').textContent!==state)find('contact').textContent=state;
        const color=uv.held?'#ffa42c':uv.direct?'#fff17a':'#7ef5ca';
        set('dot',{fill:color,r:uv.held?.68:.9});
        set('ring',{stroke:color,r:uv.held?1.15:uv.direct?1.65+uv.strength*.48:1.6});
        find('x').textContent=uv.x.toFixed(2);
        find('y').textContent=uv.y.toFixed(2);
        for(const key of ['dot','ring'])set(key,{cx:a,cy:b});
        set('dashes',{d:'M0 '+b+'H'+a+'V'+h});
        set('beam',{x1:70,y1:60,x2:left+a,y2:top+b,opacity:uv.direct?.15:.8});
    }
    function size(btn){
        for(const option of ratios)option.setAttribute('aria-pressed',String(btn===option));
        const [width,height]=btn.dataset.ratio.split('/').map(Number);
        mapping=polyScreenMapping(width/height,depth.valueAsNumber);
        const w=mapping.width,h=mapping.height;
        left=(92-w)*.5;top=(62-h)*.5;
        set('bounds',{transform:'translate('+left+','+top+')'});
        set('surface',{width:w,height:h});
        set('origin',{y:h+3.5});
        set('end',{x:w});
        set('grid',{d:[1,2,3].map(t=>'M'+(w*t/4)+' 0V'+h+'M0 '+(h*t/4)+'H'+w).join('')});
        find('dim').textContent=Number(w.toFixed(1))+' × '+Number(h.toFixed(1))+' cm';
        aim();
    }
    function move(event){
        if(event.type==='pointermove'&&event.pointerType==='touch'&&!event.buttons)return;
        const box=find('surface').getBoundingClientRect();
        const dx=(event.clientX-box.left)/box.width,dy=(event.clientY-box.top)/box.height;
        if(dx<0||dx>1||dy<0||dy>1)return;
        x.value=Math.round(dx*100);y.value=Math.round((1-dy)*100);
        aim();
    }
    for(const option of ratios)option.addEventListener('click',()=>size(option));
    depth.addEventListener('input',()=>size(ratios.find(el=>el.getAttribute('aria-pressed')==='true')));
    for(const axis of [x,y,gap])axis.addEventListener('input',aim);
    for(const kind of ['pointerdown','pointermove'])stage.addEventListener(kind,move);
    size(ratios[0]);
}
for(const root of document.querySelectorAll('[data-mapping]'))init(root);
