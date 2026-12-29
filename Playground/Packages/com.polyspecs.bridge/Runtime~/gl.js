// Immediate-mode submissions are camera-local. Keep the script's
// matrices in Unity space and map through clip space at each Begin.
// A nested Camera.Render has its own current view, stack and viewport.
function polyImmediate(M,S){
    const {v,q,copy,color}=M;
    const matrix=(op,t,...args)=>S.values.call('Matrix4x4',op,t,args);
    const identity=()=>matrix('get_identity',null);
    const mul=(a,b)=>matrix('op_Multiply',null,a,b);
    const fail=reason=>{throw S.exception('GL: '+reason,'System.InvalidOperationException')};
    const scope=camera=>({camera,stack:[],items:[],view:null,project:null,viewport:null,stream:null,pass:{}});
    let state=scope(null);
    function enter(camera){
        const prev=state;
        state=scope(camera);
        return submitted=>{
            const capture=submitted?.info?.captured;
            if(capture)for(const item of state.items)if(item.onlyCamera===camera)item.captured=capture;
            state=prev;
        };
    }
    function startFrame(){
        state=scope(null);
    }
    const source=()=>state.camera||S.cameras.call('get_current',null,[])?.$node||S.map[S.doc.camera]||S.cameras.main()?.$node;
    function modelview(){
        const c=source();
        return state.view||(c?S.cameras.view(c):identity());
    }
    function rect(cam){
        const t=S.targets.active;
        if(t&&t.id!==cam?.projection?.target)return {x:0,y:0,width:t.width,height:t.height};
        return cam?S.cameras.pixels(cam.projection):
            {x:0,y:0,width:S.screen.width,height:Math.round(S.screen.width/S.doc.aspect)};
    }
    function ortho(args){
        state.view=identity();
        state.project=matrix('Ortho',null,...args);
    }
    function begin(mode){
        if(![1,2,4,5,7].includes(mode))fail('Unknown primitive type');
        const camera=source();
        if(!camera)fail('An immediate draw needs a virtual camera');
        const bounds=rect(camera),port=state.viewport||bounds;
        if(!(bounds.width>0&&bounds.height>0))fail('Empty view');
        const screen=S.cameras.projection(camera.projection);
        state.stream={camera,mode,port,bounds,points:[],matrix:mul(state.project||screen,modelview()),
            tint:color(),coords:[],all:v(),target:S.targets.active};
    }
    function vertex(stream,p){
        const {points,tint,coords,all}=stream;
        if(points.length>=262144)fail('Too many vertices in one primitive batch');
        const clip=mul(stream.matrix,q(p.x,p.y,p.z,1));
        if(!Number.isFinite(clip.x+clip.y+clip.z+clip.w))fail('Nonfinite vertex');
        points.push({clip,tint,coords,all});
    }
    // Clip in homogeneous space before dividing by w. This matters for
    // partial viewports, near-plane crossings and lines with an end behind
    // the viewer. Newly created vertices inherit interpolated attributes.
    const axes=['x','y','z'];
    const distance=(p,i)=>p.clip.w+(i&1?-1:1)*p.clip[axes[i>>1]];
    function at(a,b,t){
        const mix=(x,y)=>x+t*(y-x);
        const uv=(a,b)=>v(mix(a.x,b.x),mix(a.y,b.y),mix(a.z,b.z));
        const l=a.clip,r=b.clip,c=a.tint,d=b.tint,coords=[];
        for(let i=0;i<Math.max(a.coords.length,b.coords.length);i++)
            if(a.coords[i]||b.coords[i])coords[i]=uv(a.coords[i]||a.all,b.coords[i]||b.all);
        return {clip:q(mix(l.x,r.x),mix(l.y,r.y),mix(l.z,r.z),mix(l.w,r.w)),
            tint:color(mix(c.r,d.r),mix(c.g,d.g),mix(c.b,d.b),mix(c.a,d.a)),all:uv(a.all,b.all),coords};
    }
    function project(stream,mesh,view){
        const {mode,points,port,bounds}=stream;
        const dest=matrix('Inverse',null,mul(S.cameras.projection(view.projection),S.cameras.view(view)));
        const keys=['uv','uv2','uv3','uv4','uv5','uv6','uv7','uv8'];
        const indices=mesh.parts[0].indices;
        // The Lens virtual camera supplies its own projection. Homogeneous
        // unprojection keeps the submitted pixel coverage and depth without
        // allocating an extra camera or drawing into the tracked world.
        function emit(u,dx=0,dy=0){
            if(!dx&&!dy&&u.index!==undefined)return u.index;
            const c=u.clip,scale=1/c.w;
            const x=(port.x-bounds.x+dx)*2/bounds.width+(c.x*scale+1)*port.width/bounds.width-1;
            const y=(port.y-bounds.y+dy)*2/bounds.height+(c.y*scale+1)*port.height/bounds.height-1;
            const w=mul(dest,q(x,y,c.z*scale,1));
            if(!Number.isFinite(w.x+w.y+w.z+w.w)||Math.abs(w.w)<1e-12)fail('Cannot project onto a singular view');
            const i=mesh.vertices.length;
            if(i>=262144)fail('Immediate geometry exceeds the writable mesh limit');
            mesh.vertices.push(v(w.x/w.w,w.y/w.w,w.z/w.w));
            mesh.colors.push(u.tint);
            for(let k=0;k<8;k++)mesh[keys[k]].push(u.coords[k]||u.all);
            if(!dx&&!dy)u.index=i;
            return i;
        }
        function line(a,b,joinStart,joinEnd){
            for(let i=0;i<6;i++){
                const da=distance(a,i),db=distance(b,i);
                if(da<0&&db<0)return;
                if((da<0)!==(db<0)){
                    const cut=at(a,b,da/(da-db));
                    if(da<0){a=cut;joinStart=false}else{b=cut;joinEnd=false}
                }
            }
            const c=a.clip,d=b.clip;
            if(!(c.w>0&&d.w>0))return;
            const x=(d.x/d.w-c.x/c.w)*port.width,y=(d.y/d.w-c.y/c.w)*port.height;
            const length=Math.hypot(x,y);
            if(length<1e-8)return;
            // Expand in screen pixels so perspective and the panel aspect
            // ratio cannot make steep or distant lines change width.
            const dx=-.5*y/length,dy=.5*x/length;
            // Assign a shared pixel centre to the outgoing segment. Two
            // butt caps can both exclude the corner under the triangle
            // top-left rule. Move their planes by two raster subpixels
            // along the tangent only, leaving clipped caps at the edge.
            const bias=Math.min(1/128,length/8)/length;
            const ex=joinStart?-x*bias:0,ey=joinStart?-y*bias:0;
            const fx=joinEnd?-x*bias:0,fy=joinEnd?-y*bias:0;
            const i=emit(a,dx+ex,dy+ey),j=emit(b,dx+fx,dy+fy);
            const k=emit(b,-dx+fx,-dy+fy),l=emit(a,-dx+ex,-dy+ey);
            indices.push(i,j,k,i,k,l);
        }
        function triangle(a,b,c){
            let polygon=[a,b,c];
            for(let i=0;i<6;i++){
                let p=polygon[polygon.length-1],prev=distance(p,i);
                if(!polygon.some(t=>distance(t,i)<0))continue;
                const visible=[];
                for(const n of polygon){
                    const d=distance(n,i);
                    if((prev<0)!==(d<0))visible.push(at(p,n,prev/(prev-d)));
                    if(d>=0)visible.push(n);
                    p=n;prev=d;
                }
                if(visible.length<3)return;
                polygon=visible;
            }
            if(polygon.some(p=>!(p.clip.w>0)))return;
            const u=emit(polygon[0]);
            for(let i=2;i<polygon.length;i++)indices.push(u,emit(polygon[i-1]),emit(polygon[i]));
        }
        if(!(port.width>0&&port.height>0))return;
        if(mode===0){
            for(const p of points){
                let inside=p.clip.w>0;
                for(let j=0;j<6&&inside;j++)inside=distance(p,j)>=0;
                if(!inside)continue;
                const i=emit(p,-.5,-.5),j=emit(p,.5,-.5),k=emit(p,.5,.5),l=emit(p,-.5,.5);
                indices.push(i,j,k,i,k,l);
            }
        }else if(mode===1||mode===2){
            const connected=i=>mode===2&&i>0&&i<points.length&&(!stream.chunk||i%stream.chunk);
            for(let i=1;i<points.length;i+=mode===1?2:1)
                if(!stream.chunk||i%stream.chunk)line(points[i-1],points[i],connected(i-1),connected(i+1));
        }else if(mode===7){
            for(let i=3;i<points.length;i+=4){
                triangle(points[i-3],points[i-2],points[i-1]);
                triangle(points[i-3],points[i-1],points[i]);
            }
        }else for(let i=2;i<points.length;i+=mode===4?3:1){
            if(mode===5&&(i&1))triangle(points[i-1],points[i-2],points[i]);
            else triangle(points[i-2],points[i-1],points[i]);
        }
    }
    function finish(stream,material){
        const {camera,target,mode}=stream;
        if(target!==S.targets.active)fail('Render target changed inside Begin and End');
        const ctx=state.pass;
        if(ctx.camera!==camera||ctx.destination!==target){
            ctx.camera=camera;ctx.destination=target;ctx.pass=null;
        }
        const view=S.commands.immediateView(ctx);
        const mesh=S.meshes.create('GL');
        project(stream,mesh,view);
        if(!mesh.parts[0].indices.length)return;
        mesh.vertexCount=mesh.vertices.length;
        S.meshes.measure(mesh);
        const n=S.commands.immediateMesh(mesh,view,mode===1||mode===2,material);
        state.items.push(n);
    }
    // Graphics.DrawTexture uses top-left screen pixels and bottom-left
    // normalized UVs. Keep fixed borders at their native pixel size by
    // drawing the nine regions together in a single immediate batch.
    function texture(args){
        if(state.stream)fail('DrawTexture inside a primitive batch');
        const [dst,t]=args;
        if(!t||t.$dead||!dst.width||!dst.height)return;
        if(t===S.targets.active)fail('Reading and drawing the same render texture is undefined');
        let i=2,src={x:0,y:0,width:1,height:1};
        if(args[i]?.width!==undefined)src=args[i++];
        let left=0,right=0,top=0,bottom=0;
        if(typeof args[i]==='number'){
            left=args[i++];right=args[i++];top=args[i++];bottom=args[i++];
        }
        const ink=args[i]?.r!==undefined?args[i++]:null,mat=args[i++],pass=args[i]??-1;
        if(pass>0||pass< -1)fail('DrawTexture requires a single material pass');
        if(!Number.isFinite(src.x+src.y+src.width+src.height+dst.x+dst.y+dst.width+dst.height))
            fail('Invalid DrawTexture coordinates');
        if(!src.width||!src.height)return;
        const tint=ink||color(128/255,128/255,128/255,128/255);
        let paint;
        if(mat){
            if(mat.$dead)fail('DrawTexture received a destroyed material');
            paint={...mat,values:{...mat.values},users:new Set()};
            S.visual.call('Material','set_mainTexture',paint,[t]);
        }else{
            // The built-in GUI texture shader doubles its vertex tint.
            // Keep the gain in floating point until texture modulation.
            paint=S.visual.asset({name:'GUI texture',transparent:true,texture:t.id,
                color:ink?color(2*ink.r,2*ink.g,2*ink.b,2*ink.a):color(),
                values:{'@_Cull':0,'@_ZWrite':0,'@_ZTest':8,'@_SrcBlend':5,'@_DstBlend':10}});
        }
        const split=(start,size,from,length,pixels,lo,hi)=>{
            const a=[[start,from]],end=start+size,to=from+length;
            lo=Math.max(0,lo);hi=Math.max(0,hi);
            if((lo||hi)&&pixels>0){
                const sz=Math.sign(size)*Math.min(1,Math.abs(size)/(lo+hi));
                const uv=Math.sign(length)*Math.min(1/pixels,Math.abs(length)/(lo+hi));
                if(lo)a.push([start+sz*lo,from+uv*lo]);
                if(hi)a.push([end-sz*hi,to-uv*hi]);
            }
            a.push([end,to]);
            return a;
        };
        const x=split(dst.x,dst.width,src.x,src.width,t.width,left,right);
        const y=split(dst.y,dst.height,src.y+src.height,-src.height,t.height,top,bottom);
        begin(7);
        const s=state.stream;
        state.stream=null;
        if(!state.project&&!state.view)s.matrix=matrix('Ortho',null,0,s.port.width,s.port.height,0,-1,1);
        if(mat)s.tint=tint;
        const corner=(a,b)=>{
            s.all=v(a[1],b[1],0);
            vertex(s,v(a[0],b[0],0));
        };
        for(let j=1;j<y.length;j++)for(let k=1;k<x.length;k++){
            const l=x[k-1],r=x[k],u=y[j-1],d=y[j];
            if(l[0]===r[0]||u[0]===d[0])continue;
            corner(l,u);corner(r,u);corner(r,d);corner(l,d);
        }
        finish(s,paint);
    }
    function call(name,args){
        const [a,b,c,d]=args,s=state.stream;
        if(name==='End'){
            if(!s)fail('End requires Begin');
            state.stream=null;
            finish(s);return;
        }
        if(name==='Color'||name==='Vertex'||name==='Vertex3'||name.includes('TexCoord')){
            if(!s)fail(name+' requires Begin');
            if(name==='Color'){s.tint=copy(a);return}
            if(name==='Vertex'||name==='Vertex3'){vertex(s,name==='Vertex'?a:v(a,b,c));return}
            if(name.startsWith('Multi')){
                if(!Number.isInteger(a)||a<0||a>=8)fail('Expected texture unit 0 through 7');
                s.coords=s.coords.slice();
                s.coords[a]=name==='MultiTexCoord'?copy(b):v(b,c,d);
            }else{
                s.coords=[];
                s.all=name==='TexCoord'?copy(a):v(a,b,c);
            }
            return;
        }
        if(s)fail(name+' inside a primitive batch');
        switch(name){
            case 'Begin':begin(a);return;
            case 'get_modelview':return copy(modelview());
            case 'set_modelview':state.view=copy(a);return;
            case 'PushMatrix':
                if(state.stack.length>=256)fail('Matrix stack overflow');
                state.stack.push([state.view,state.project]);return;
            case 'PopMatrix':
                if(!state.stack.length)fail('Matrix stack underflow');
                [state.view,state.project]=state.stack.pop();return;
            case 'LoadIdentity':state.view=identity();return;
            case 'LoadProjectionMatrix':state.project=copy(a);return;
            case 'MultMatrix':state.view=mul(modelview(),a);return;
            case 'LoadOrtho':ortho([0,1,0,1,-1,100]);return;
            case 'LoadPixelMatrix':{
                const r=state.viewport||rect(source());
                ortho(args.length?[a,b,c,d,-1,1]:[0,r.width,0,r.height,-1,100]);return;
            }
            case 'Viewport':
                if(!Number.isFinite(a.x+a.y+a.width+a.height))fail('Invalid viewport');
                state.viewport=copy(a);return;
            default:fail('Unknown command '+name);
        }
    }
    function destination(context){
        if(context)return S.commands.immediateView(context)||source();
        const camera=source(),ctx=state.pass,active=S.targets.active;
        if(ctx.camera!==camera||ctx.destination!==active){
            ctx.camera=camera;ctx.destination=active;ctx.pass=null;
        }
        return S.commands.immediateView(ctx);
    }
    function geometry(view,topology,points,count,paint,direct){
        const mode=[4,null,7,1,2,0][topology];
        const bounds=S.cameras.pixels(view.projection);
        const mesh=S.meshes.create('Procedural geometry');
        project({mode,port:bounds,bounds,points,chunk:count},mesh,view);
        if(!mesh.parts[0].indices.length)return null;
        mesh.vertexCount=mesh.vertices.length;
        S.meshes.measure(mesh);
        const n=S.commands.immediateMesh(mesh,view,mode<=2,paint);
        if(direct)state.items.push(n);
        return n;
    }
    return {startFrame,enter,call,texture,destination,geometry};
}
