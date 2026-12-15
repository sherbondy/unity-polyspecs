// Side view of the two exported SkinnedMeshRenderers. Each shell vertex in
// this sample has one influence. Undo the Lens Z reflection after applying
// the bind pose, then transform by the current Unity joint. CPU depth tests
// keep the rear arm behind the chest without requiring WebGL on mobile.
export function sideView(canvas,s,doc,decode,math){
    const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
    const {v,rotate,mul,add}=math;
    const bitmap=document.createElement('canvas');
    bitmap.width=w;bitmap.height=h;
    const raster=bitmap.getContext('2d'),image=raster.createImageData(w,h),color=image.data;
    const depth=new Float32Array(w*h);
    const scale=500,x=p=>w/2+scale*p.x,y=p=>369-scale*(p.y+.055*p.z);
    const shapes=s.nodes.filter(n=>n.skin).map(n=>{
        const bones=n.skin.bones.map(id=>s.map[id]);
        const parts=n.parts.map(part=>{
            const {vertices,indices,skin}=decode(doc.meshes[part.mesh]);
            const verticesByBone=bones.map(()=>[]),points=[];
            const {r,g,b}=part.color;
            for(let i=0;i<vertices.length;i+=8){
                const j=skin.bones[i/2],m=skin.inverse[j];
                if(skin.weights[i/2]!==1)throw Error('Unexpected shell weights');
                function bind(o,point){
                    const d=k=>m[k]*vertices[o]+m[4+k]*vertices[o+1]+m[8+k]*vertices[o+2]+(point?m[12+k]:0);
                    return v(d(0),d(1),-d(2));
                }
                const vertex={p:bind(i,true),normal:bind(i+3,false),x:0,y:0,z:0,light:1};
                points.push(vertex);
                verticesByBone[j].push(vertex);
            }
            return {points,verticesByBone,indices,r:255*r,g:255*g,b:255*b};
        });
        return {bones,parts};
    });
    function triangle(a,b,c,part){
        const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)));
        const x1=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)));
        const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)));
        const y1=Math.min(h-1,Math.floor(Math.max(a.y,b.y,c.y)));
        const bx=b.x-a.x,cx=c.x-a.x,by=b.y-a.y,cy=c.y-a.y;
        const den=bx*cy-by*cx;
        if(Math.abs(den)<.001)return;
        for(let j=y0;j<=y1;j++){
            const dy=j-a.y;
            for(let i=x0;i<=x1;i++){
                const dx=i-a.x,u=(dx*cy-dy*cx)/den,v=(dy*bx-dx*by)/den,t=1-u-v;
                if(Math.min(t,u,v)<-1e-6)continue;
                const z=a.z*t+b.z*u+c.z*v,k=j*w+i;
                if(z>=depth[k])continue;
                depth[k]=z;
                const l=a.light*t+b.light*u+c.light*v;
                color[k*4]=part.r*l;color[k*4+1]=part.g*l;color[k*4+2]=part.b*l;color[k*4+3]=255;
            }
        }
    }
    function skeleton(bones){
        const joints=new Set(bones);
        ctx.lineWidth=4;ctx.strokeStyle='#131726';ctx.lineCap='round';
        ctx.beginPath();
        for(const bone of bones){
            const p=s.world(bone).p,parent=s.map[bone.parent];
            if(!joints.has(parent))continue;
            const q=s.world(parent).p;
            ctx.moveTo(x(p),y(p));ctx.lineTo(x(q),y(q));
        }
        ctx.stroke();
        ctx.strokeStyle='#ffed7b';ctx.lineWidth=2;ctx.stroke();
        for(const bone of bones){
            const p=s.world(bone).p;
            ctx.fillStyle='#ffef91';ctx.beginPath();ctx.arc(x(p),y(p),4.4,0,Math.PI*2);ctx.fill();
            ctx.strokeStyle='#0c1426';ctx.stroke();
        }
    }
    const course=document.createElement('canvas');course.width=w;course.height=h;
    const ink=course.getContext('2d');
    const fade=ink.createLinearGradient(0,0,0,h);
    fade.addColorStop(0,'#0a1526');fade.addColorStop(.48,'#253453');fade.addColorStop(1,'#10192b');
    ink.fillStyle=fade;ink.fillRect(0,0,w,h);
    ink.fillStyle='#41516f';
    for(let i=0;i<54;i++)for(let j=0;j<11;j++){
        ink.globalAlpha=.16+.39*Math.sin(i*.8+j*.69)**2;
        ink.fillRect(6+i*21,112+j*14,14,4);
    }
    ink.globalAlpha=1;
    ink.fillStyle='#ffd895';ink.beginPath();ink.arc(810,158,82,Math.PI,2*Math.PI);ink.fill();
    for(let i=0;i<48;i++){
        ink.fillStyle=i%2?'#16243c':'#17263f';
        ink.fillRect(i*24,150+40*Math.sin(i*13.77),25,130);
    }
    for(const [p,paint] of [[274,'#ffc371'],[546,'#62e5bb']]){
        ink.fillStyle='#111f33';ink.fillRect(0,p-7,w,44);
        ink.fillStyle=paint;ink.fillRect(0,p+27,w,5);
        for(let i=0;i<21;i++)ink.fillRect(136+43*i,p+13,2,i%5?6:11);
        ink.fillRect(136,p-5,3,28);
        ink.fillStyle='#f7f8fe';
        ink.fillRect(996,p-219,2,222);
        for(let j=0;j<3;j++)for(let i=0;i<4;i++)if((i+j)%2===0)ink.fillRect(982+i*9+j*3,p-5+j*9,9,9);
    }
    return function paint(showBones){
        ctx.drawImage(course,0,0);
        color.fill(0);depth.fill(Infinity);
        for(const {parts,bones} of shapes){
            const poses=bones.map(o=>s.world(o));
            for(const part of parts){
                for(const [i,group] of part.verticesByBone.entries()){
                    const pose=poses[i];
                    for(const a of group){
                        const p=add(pose.p,rotate(pose.q,mul(pose.s,a.p))),n=rotate(pose.q,a.normal);
                        a.x=x(p);a.y=y(p);a.z=p.z;
                        a.light=.68+.46*Math.max(0,n.y*.71-n.z*.59+n.x*.37);
                    }
                }
                const {indices:f,points:p}=part;
                for(let i=0;i<f.length;i+=3)triangle(p[f[i]],p[f[i+1]],p[f[i+2]],part);
            }
        }
        raster.putImageData(image,0,0);
        ctx.drawImage(bitmap,0,0);
        if(showBones)for(const {bones} of shapes)skeleton(bones);
    };
}
