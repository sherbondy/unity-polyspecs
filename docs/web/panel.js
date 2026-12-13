import {polyScreenMapping} from 'polyspecs:screen';

function init(root){
    const find=key=>root.querySelector('[data-'+key+']');
    const ratios=Array.from(root.querySelectorAll('[data-ratio]'));
    const [x,y]=root.querySelectorAll('input'),stage=find('stage');
    const set=(name,values)=>{
        for(const [key,value] of Object.entries(values))find(name).setAttribute(key,value);
    };
    let mapping,left,top;
    function aim(){
        const w=mapping.width,h=mapping.height;
        const a=x.valueAsNumber/100*w,b=(1-y.valueAsNumber/100)*h;
        const uv=mapping.map([0,0,0,a-w*.5,h*.5-b,mapping.distance],true);
        find('x').textContent=uv.x.toFixed(2);
        find('y').textContent=uv.y.toFixed(2);
        for(const key of ['dot','ring'])set(key,{cx:a,cy:b});
        set('dashes',{d:'M0 '+b+'H'+a+'V'+h});
        set('beam',{x1:70,y1:60,x2:left+a,y2:top+b});
    }
    function size(btn){
        for(const option of ratios)option.setAttribute('aria-pressed',String(btn===option));
        const [width,height]=btn.dataset.ratio.split('/').map(Number);
        mapping=polyScreenMapping(width/height);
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
    for(const axis of [x,y])axis.addEventListener('input',aim);
    for(const kind of ['pointerdown','pointermove'])stage.addEventListener(kind,move);
    size(ratios[0]);
}
for(const root of document.querySelectorAll('[data-mapping]'))init(root);
