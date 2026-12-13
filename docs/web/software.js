// Canvas fallback keeps the same game controller on browsers without WebGL 2.
export function software(canvas,{state:s,script:g,doc,viewport},playing,time){
    const c=canvas.getContext('2d');
    const colors=[['#fffbd2','#ffca50','#d95f22','#743032'],['#d6fdff','#38e8f2','#167dad','#182953'],['#fff4ca','#ff8164','#df3540','#691147']];
    function oval(x,y,w,h,a,b,stroke,lw){
        c.beginPath();c.ellipse(x,y,w,h,0,a,b);c.strokeStyle=stroke;c.lineWidth=lw;c.stroke();
    }
    function dot(x,y,r,fill){
        c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();
    }
    function planet(i,x,y,r,angle){
        const t=colors[i];
        c.save();c.translate(x,y);c.rotate(angle);
        function band(front){
            const a=front?0:Math.PI;
            if(i===1){
                oval(0,0,1.29*r,.43*r,a,a+Math.PI,'#abf7ff',r*.03);
                return;
            }
            for(const [j,k] of (i===0?[1.29,1.42,1.49]:[1.18,1.27]).entries()){
                oval(0,0,k*r,k*r*.32,a,a+Math.PI,t[j%2],r*(j===0?.11:.027));
            }
        }
        band(false);
        const light=c.createRadialGradient(-r*.35,-r*.6,.01,r*.12,r*.08,1.16*r);
        t.forEach((col,j)=>light.addColorStop([0,.43,.8,1][j],col));
        dot(0,0,r,light);
        c.save();c.clip();
        oval(0,-.7*r,1.31*r,.61*r,0,Math.PI,'#ffffff80',r*.13);
        oval(0,-.12*r,1.43*r,.61*r,0,Math.PI,'#071c5844',r*.19);
        oval(0,.085*r,1.41*r,.61*r,0,Math.PI,'#fdedcc81',r*.08);
        dot(-.36*r,-.58*r,.084*r,'#ffffffde');
        c.restore();band(true);
        if(i===1)dot(.84*r,-.76*r,.22*r,'#b1efff');
        c.restore();
    }
    function backdrop(w,h,l){
        const cx=w*.45,cy=h*.472;
        c.save();c.translate(cx,cy);c.rotate(-.36);
        oval(0,0,l*.6,l*.305,0,2*Math.PI,'#869cd155',1);
        c.rotate(.89);c.setLineDash([5,5]);
        oval(0,0,l*.55,l*.34,0,2*Math.PI,'#aec0ee66',1);
        c.restore();
        const t=time();
        planet(0,cx,cy+Math.cos(t)*4,l*.205,-.4+.07*Math.sin(t*.47));
        planet(1,cx+.39*l,cy-.18*l+Math.sin(.8*t)*4,.078*l,-.17);
        planet(2,cx+.3*l,cy+.23*l+Math.sin(.7*t)*4,.06*l,-.39);
    }
    return ()=>{
        const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1);
        if(!w||!h)return;
        if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
            canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
        }
        c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
        if(!playing())return backdrop(w,h,Math.min(w,h*1.28));
        const ratio=w/h,span=Math.max(.81,1.095/ratio),z=-s.world(s.map[doc.camera]).p.z;
        viewport(ratio,2*Math.atan(span/(2*z))*180/Math.PI,-.039);
        function pt(handle){
            const p=s.world(handle.$node).p,u=z/(z+p.z)*h/span;
            return [w*.5+u*p.x,h*.5-u*(p.y+.039),u];
        }
        g.docks.forEach((item,i)=>{
            const [x,y,u]=pt(item),r=u*.108;
            const ink=g.beacons[i].$node.active?'#75fcc9':colors[i][1];
            dot(x,y,r,'#111b31');dot(x,y,Math.max(2,r*.11),ink);
            oval(x,y,r*.79,r*.79,0,2*Math.PI,ink,1.4);
            for(let j=0;j<3;j++)oval(x,y,r,r,time()*.1+j*2.095,time()*.1+j*2.095+1.35,ink,3);
            if(g.routes.$node.active){
                const [a,b]=pt(g.planets[i]);c.save();c.setLineDash([3,5]);c.beginPath();c.moveTo(a,b);
                c.lineTo(x,y);c.strokeStyle=ink;c.lineWidth=2;c.stroke();c.restore();
            }
        });
        g.planets.forEach((item,i)=>{
            const [x,y,u]=pt(item);planet(i,x,y,[.075,.089,.078][i]*u,[.34,-.19,-.38][i]);
        });
    };
}
