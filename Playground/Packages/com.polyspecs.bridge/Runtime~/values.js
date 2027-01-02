// Managed value types with copy-on-load semantics. Local constructors may be
// called with a managed address instead of producing a fresh stack value.
function polyValues(M,S) {
    const {v,v2,q,copy,vec,ar,scale,add,sub,dot,len,unit,cross,axes,clamp,rotate}=M;
    const round=n=>M.scalar('RoundToInt',[n]);
    const types=new Set(['Vector2Int','Vector3Int','Vector4','Rect','RectInt','Bounds','BoundsInt','Plane','Matrix4x4','BoundsInt+PositionEnumerator','RectInt+PositionEnumerator']);
    const has=type=>types.has(type);
    const eq=(a,b)=>!!a&&!!b&&a.x===b.x&&a.y===b.y&&a.z===b.z&&a.w===b.w;
    function box(center,size){
        const extents=scale(size,.5);
        return {center:copy(center),size:copy(size),extents,min:sub(center,extents),max:add(center,extents)};
    }
    const isGrid=type=>type==='Vector2Int'||type==='Vector3Int'||type==='RectInt'||type==='BoundsInt';
    function gridHash(type,t){
        if(type==='Vector2Int')return Math.imul(t.x,73856093)^Math.imul(t.y,83492791);
        if(type==='BoundsInt')return gridHash('Vector3Int',t.position)^gridHash('Vector3Int',t.size)<<2;
        const z=type==='RectInt'?t.width:t.z;
        return t.x^t.y<<4^t.y>>28^z<<28^z>>4^(type==='RectInt'?t.height<<28^t.height>>4:0);
    }
    function integerText(n,style,provider){
        if(S.numbers&&(style||provider))return S.numbers.format('System.Int32',n,style,provider);
        return String(n);
    }
    function gridText(value,style,provider){
        const axes=value.z===undefined?['x','y']:['x','y','z'];
        return '('+axes.map(k=>integerText(value[k],style,provider)).join(', ')+')';
    }
    const truncate=n=>n>=9223372036854775808?-1:n|0;
    const midpoint=(p,w)=>Math.fround(Math.fround(p)+Math.fround(w)*.5);
    const i3=p=>v(p.x|0,p.y|0,p.z|0);
    function range(position,size){
        position=i3(position);size=i3(size);
        const end=i3(add(position,size));
        return {$type:'BoundsInt',position,size,center:v(...axes.slice(0,3).map(k=>midpoint(position[k],size[k]))),
            min:v(...axes.slice(0,3).map(k=>Math.min(position[k],end[k]))),max:v(...axes.slice(0,3).map(k=>Math.max(position[k],end[k])))};
    }
    function start(min){
        return min.z===undefined?v2((min.x-1)|0,min.y):v((min.x-1)|0,min.y,min.z);
    }
    function positions(type,min,max){
        return {$type:type+'+PositionEnumerator',min,max,current:start(min)};
    }
    function advance(cursor){
        // Current is observable before the first MoveNext, on Reset and
        // after the end. Copy the coordinate so cursor copies stay independent.
        const {min,max,current:p}=cursor,flat=p.z===undefined;
        if(p.y>=max.y||!flat&&p.z>=max.z)return 0;
        let u=(p.x+1)|0,w=p.y,d=p.z;
        if(u>=max.x){
            u=min.x;
            if(min.x<max.x&&++w>=max.y&&!flat){w=min.y;d++}
        }
        cursor.current=flat?v2(u,w):v(u,w,d);
        return +(min.x<max.x&&w<max.y&&(flat||d<max.z));
    }
    function rect(x=0,y=0,width=0,height=0){return {x,y,width,height}}
    function matrix(...columns){
        const t={$type:'Matrix4x4'};
        for(let j=0;j<4;j++)for(let i=0;i<4;i++)t['m'+i+j]=columns[j]?Math.fround(columns[j][axes[i]]):0;
        return t;
    }
    function zero(type){
        switch(type){
            case 'Vector2Int':return v2();
            case 'Vector3Int':return v();
            case 'Vector4':return q(0,0,0,0);
            case 'Rect':case 'RectInt':return rect();
            case 'Bounds':return box(v(),v());
            case 'BoundsInt':return range(v(),v());
            case 'RectInt+PositionEnumerator':return {$type:type,min:v2(),max:v2(),current:v2()};
            case 'BoundsInt+PositionEnumerator':return {$type:type,min:v(),max:v(),current:v()};
            case 'Plane':return {$type:'Plane',normal:v(),distance:0};
            case 'Matrix4x4':return matrix();
            default:return Object.create(null);
        }
    }
    function decode(type,arr){
        switch(type){
            case 'Bounds':return box(v(...arr.slice(0,3)),v(...arr.slice(3)));
            case 'BoundsInt':return range(v(...arr.slice(0,3)),v(...arr.slice(3)));
            case 'Rect':case 'RectInt':return rect(...arr);
            case 'Plane':return {$type:type,normal:v(...arr.slice(0,3)),distance:arr[3]};
            case 'Matrix4x4':return matrix(...axes.map((_,i)=>q(...arr.slice(i*4,i*4+4))));
            default:throw Error('Unknown value type '+type);
        }
    }
    function call(type,name,target,args,param){
        const x=S.get(target),[a,b,c,d]=args,p=name.slice(4);
        const set=value=>{if(target?.$ref)S.write(target,value);else if(x&&x!==value)Object.assign(x,value);return value};
        const check=(i,n)=>{if(!Number.isInteger(i)||i<0||i>=n)throw S.exception('Index out of bounds','System.IndexOutOfRangeException');return i};
        if(type.endsWith('PositionEnumerator')){
            if(name==='.ctor')return set(positions(type.split('+')[0],copy(a),copy(b)));
            if(name==='MoveNext')return advance(x);
            if(name==='get_Current')return copy(x.current);
            if(name==='Reset'){x.current=start(x.min);return}
            if(name==='GetEnumerator')return {...x};
            return;
        }
        if(type==='Vector2Int'||type==='Vector3Int'||type==='Vector4'){
            const size=type==='Vector4'?4:type==='Vector3Int'?3:2,integer=size!==4,keys=axes.slice(0,size);
            const cast=n=>integer?n|0:n;
            const each=fn=>vec(keys.map((k,i)=>cast(fn(k,i))));
            const raw=(z,k)=>typeof z==='number'?z:z[k]??0;
            const mag2=z=>integer?keys.reduce((sum,k)=>(sum+Math.imul(z[k],z[k]))|0,0):keys.reduce((total,k)=>total+z[k]*z[k],0);
            const normalized=z=>{const length=Math.sqrt(mag2(z));return each(k=>length>1e-5?z[k]/length:0)};
            switch(name){
                case 'get_x':case 'get_y':case 'get_z':return x[p];
                case 'set_x':case 'set_y':case 'set_z':x[p]=a;return;
                case '.ctor':case 'Set':return set(each((k,i)=>args[i]??0));
                case 'get_Item':return x[keys[check(a,size)]];
                case 'set_Item':x[keys[check(a,size)]]=b;return;
                case 'get_zero':return each(()=>0);
                case 'get_positiveInfinity':return each(()=>Infinity);
                case 'get_negativeInfinity':return each(()=>-Infinity);
                case 'GetHashCode':return integer?gridHash(type,x):M.floatHash(x.x)^(M.floatHash(x.y)<<2)^(M.floatHash(x.z)>>2)^(M.floatHash(x.w)>>1);
                case 'get_one':return each(()=>1);
                case 'get_right':case 'get_left':return each(k=>k==='x'?(p==='right'?1:-1):0);
                case 'get_up':case 'get_down':return each(k=>k==='y'?(p==='up'?1:-1):0);
                case 'get_forward':case 'get_back':return each(k=>k==='z'?(p==='forward'?1:-1):0);
                case 'get_magnitude':case 'Magnitude':return integer?Math.fround(Math.sqrt(mag2(x||a))):Math.sqrt(mag2(x||a));
                case 'get_sqrMagnitude':case 'SqrMagnitude':return cast(mag2(x||a));
                case 'get_normalized':return normalized(x);
                case 'Normalize':return x?set(normalized(x)):normalized(a);
                case 'Distance':{
                    if(!integer)return Math.sqrt(mag2(each(k=>a[k]-b[k])));
                    let sum=0;
                    for(const k of keys){
                        const delta=Math.fround((a[k]-b[k])|0);
                        // The 6.7 Editor keeps intermediate products in
                        // double precision after converting the Int32 delta.
                        sum+=delta*delta;
                    }
                    return Math.fround(Math.sqrt(sum));
                }
                case 'Dot':return keys.reduce((total,k)=>total+a[k]*b[k],0);
                case 'Project':{const f=keys.reduce((sum,k)=>sum+a[k]*b[k],0)/mag2(b);return each(k=>b[k]*f)}
                case 'Lerp':case 'LerpUnclamped':return each(k=>M.mix(a[k],b[k],name==='Lerp'?clamp(c):c));
                case 'MoveTowards':{
                    const dl=Math.sqrt(mag2(each(k=>b[k]-a[k])));
                    return dl<=c||!dl?copy(b):each(k=>a[k]+(b[k]-a[k])*c/dl);
                }
                case 'op_UnaryNegation':return each(k=>-a[k]);
                case 'op_Addition':return each(k=>a[k]+b[k]);
                case 'op_Subtraction':return each(k=>a[k]-b[k]);
                case 'op_Multiply':return each(k=>integer?Math.imul(raw(a,k),raw(b,k)):raw(a,k)*raw(b,k));
                case 'op_Division':return each(k=>{
                    const n=raw(b,k);
                    return integer?S.divide(a[k],n,false,false):a[k]/n;
                });
                case 'Scale':{
                    const left=x||a,right=x?a:b;
                    const value=each(k=>integer?Math.imul(left[k],right[k]):left[k]*right[k]);
                    return x?set(value):value;
                }
                case 'Clamp':return set(each(k=>clamp(x[k],a[k],b[k])));
                case 'Min':return each(k=>Math.min(a[k],b[k]));
                case 'Max':return each(k=>Math.max(a[k],b[k]));
                case 'RoundToInt':return each(k=>truncate(round(a[k])));
                case 'CeilToInt':return each(k=>truncate(Math.ceil(a[k])));
                case 'FloorToInt':return each(k=>truncate(Math.floor(a[k])));
                case 'op_Explicit':case 'op_Implicit':
                    if(type==='Vector4')return param==='Vector4'?(args[1]==='Vector2'?v2(a.x,a.y):v(a.x,a.y,a.z)):each(k=>a[k]||0);
                    if(name==='op_Explicit')return size===3?v2(a.x,a.y):v(a.x,a.y);
                    return vec(keys.map(k=>Math.fround(a[k])));
                case 'Equals':return +(a?.$box?a.$type===type&&eq(x,a.value):eq(x,a));
                case 'op_Equality':case 'op_Inequality':return +((integer?eq(a,b):mag2(each(k=>a[k]-b[k]))<1e-10)===(name==='op_Equality'));
                case 'ToString':return integer?gridText(x,a,b):'('+keys.map(k=>x[k].toFixed(+(a||'F2').slice(1))).join(', ')+')';
            }
        }
        if(isGrid(type)&&name==='GetHashCode')return gridHash(type,x);
        if(type==='Rect'||type==='RectInt'){
            const integer=type==='RectInt';
            if(name==='.ctor'||name==='Set')return set(typeof a==='number'?rect(a,b,c,d):b?rect(a.x,a.y,b.x,b.y):copy(a));
            if(name==='get_zero')return rect();
            if(name==='MinMaxRect')return rect(a,b,c-a,d-b);
            if(name==='NormalizedToPoint')return v2(a.x+clamp(b.x)*a.width,a.y+clamp(b.y)*a.height);
            if(name==='PointToNormalized')return v2(a.width?clamp((b.x-a.x)/a.width):0,a.height?clamp((b.y-a.y)/a.height):0);
            if(name==='Equals'||name==='op_Equality'||name==='op_Inequality'){
                const l=x||a,r=x?a?.$box?a.$type===type&&a.value:a:b;
                return +((!!r&&l.x===r.x&&l.y===r.y&&l.width===r.width&&l.height===r.height)===(name!=='op_Inequality'));
            }
            const extent=n=>integer?n|0:n;
            const left=z=>Math.min(z.x,extent(z.x+z.width)),bottom=z=>Math.min(z.y,extent(z.y+z.height));
            const right=z=>Math.max(z.x,extent(z.x+z.width)),top=z=>Math.max(z.y,extent(z.y+z.height));
            const low=integer?v2(left(x),bottom(x)):v2(x.x,x.y),high=integer?v2(right(x),top(x)):v2(x.x+x.width,x.y+x.height);
            if(name==='get_allPositionsWithin')return positions(type,low,high);
            if(integer&&name==='ClampToBounds'){
                const u=clamp(x.x,left(a),right(a)),w=clamp(x.y,bottom(a),top(a));
                return set(rect(u,w,Math.min(x.width,(right(a)-u)|0),Math.min(x.height,(top(a)-w)|0)));
            }
            if(integer&&name==='ToString')
                return '('+['x','y','width','height'].map(k=>k+':'+integerText(x[k],a,b)).join(', ')+')';
            if(name.startsWith('get_')){
                if(p==='size')return v2(x.width,x.height);
                if(p==='position')return v2(x.x,x.y);
                if(p==='center')return integer?v2(midpoint(x.x,x.width),midpoint(x.y,x.height)):v2(x.x+x.width*.5,x.y+x.height*.5);
                if(p==='min'||p==='max')return p==='min'?low:high;
                if(p.endsWith('Min'))return low[p[0]];
                if(p.endsWith('Max'))return high[p[0]];
                return x[p];
            }
            if(name.startsWith('set_')){
                if(p==='center'){x.x=a.x-x.width*.5;x.y=a.y-x.height*.5}
                else if(p==='position'){x.x=a.x;x.y=a.y}
                else if(p==='size'){x.width=a.x;x.height=a.y}
                else if(p==='min'||p==='max'||p.endsWith('Min')||p.endsWith('Max')){
                    for(const [axis,k] of [['x','width'],['y','height']]){
                        if(p.length>3&&p[0]!==axis)continue;
                        const value=p.length>3?a:a[axis];
                        if(p.toLowerCase().endsWith('min')){x[k]=extent(high[axis]-value);x[axis]=value}
                        else x[k]=extent(value-x[axis]);
                    }
                }else x[p]=a;
                return;
            }
            if(name==='Contains')return +['x','y'].every(k=>b&&high[k]<low[k]?a[k]<=low[k]&&a[k]>high[k]:a[k]>=low[k]&&a[k]<high[k]);
            if(name==='Overlaps')return integer||b?+(left(a)<right(x)&&right(a)>left(x)&&top(a)>bottom(x)&&bottom(a)<top(x)):
                +(a.x<high.x&&a.x+a.width>low.x&&a.y+a.height>low.y&&a.y<high.y);
            if(name==='SetMinMax')return set(rect(a.x,a.y,extent(b.x-a.x),extent(b.y-a.y)));
        }
        if(type==='Bounds'||type==='BoundsInt'){
            const integer=type==='BoundsInt',keys=axes.slice(0,3);
            const edges=(lo,hi)=>integer?range(lo,sub(hi,lo)):box(scale(add(lo,hi),.5),sub(hi,lo));
            if(name==='.ctor'){
                if(integer)return set(typeof a==='number'?range(v(a,b,c),v(d,args[4],args[5])):range(a,b));
                return set(box(a,b));
            }
            if(name==='get_allPositionsWithin')return positions(type,copy(x.min),copy(x.max));
            if(integer&&name==='ClampToBounds'){
                const origin=v(...keys.map(k=>clamp(x.position[k],a.min[k],a.max[k])));
                const size=keys.map(k=>Math.min(x.size[k],(a.max[k]-origin[k])|0));
                return set(range(origin,v(...size)));
            }
            if(integer&&name==='ToString')return 'Position: '+gridText(x.position,a,b)+', Size: '+gridText(x.size,a,b);
            if(name.startsWith('get_')){
                if(integer&&keys.includes(p))return x.position[p];
                if(p.endsWith('Min'))return x.min[p[0]];
                if(p.endsWith('Max'))return x.max[p[0]];
                return copy(x[p]);
            }
            if(name.startsWith('set_')){
                if(p==='center')return set(box(a,x.size));
                if(p==='position')return set(range(a,x.size));
                if(p==='size')return set(integer?range(x.position,a):box(x.center,a));
                if(p==='extents')return set(box(x.center,scale(a,2)));
                if(integer){
                    const origin=copy(x.position),size=copy(x.size);
                    if(keys.includes(p))origin[p]=a;
                    else for(const k of keys){
                        if(p.length>3&&p[0]!==k)continue;
                        const n=p.length>3?a:a[k];
                        if(p==='min'||p.endsWith('Min')){size[k]=(x.max[k]-n)|0;origin[k]=n}
                        else size[k]=(n-origin[k])|0;
                    }
                    return set(range(origin,size));
                }
                const min=copy(x.min),max=copy(x.max);
                if(p==='min')return set(edges(a,max));
                if(p==='max')return set(edges(min,a));
                if(p.endsWith('Min'))min[p[0]]=a;else max[p[0]]=a;
                return set(edges(min,max));
            }
            if(name==='SetMinMax')return set(edges(a,b));
            if(name==='Contains')return +keys.every(k=>x.min[k]<=a[k]&&(integer?a[k]<x.max[k]:a[k]<=x.max[k]));
            if(name==='Intersects')return +keys.every(k=>x.min[k]<=a.max[k]&&a.min[k]<=x.max[k]);
            if(name==='Overlaps')return +keys.every(k=>x.min[k]<a.max[k]&&a.min[k]<x.max[k]);
            if(name==='Expand')return set(box(x.center,add(x.size,typeof a==='number'?v(a,a,a):a)));
            if(name==='Encapsulate'){
                const low=a.min||a,high=a.max||a;
                return set(edges(v(...keys.map(k=>Math.min(x.min[k],low[k]))),v(...keys.map(k=>Math.max(x.max[k],high[k])))));
            }
            if(name==='ClosestPoint'||name==='SqrDistance'){
                const point=v(...keys.map(k=>clamp(a[k],x.min[k],x.max[k])));
                const delta=sub(point,a);
                return name==='ClosestPoint'?point:dot(delta,delta);
            }
            if(name==='IntersectRay'){
                let enter=-Infinity,exit=Infinity;
                for(const key of keys){
                    const origin=a.origin[key],dir=a.direction[key],lo=x.min[key],hi=x.max[key];
                    if(!dir){if(origin<lo||origin>hi){exit=-Infinity;break}continue}
                    const l=(lo-origin)/dir,h=(hi-origin)/dir;
                    enter=Math.max(enter,Math.min(l,h));exit=Math.min(exit,Math.max(l,h));
                }
                const hit=exit>=Math.max(enter,0);
                if(b)S.write(b,hit?enter:0);
                return +hit;
            }
            if(name==='Equals'||name==='op_Equality'||name==='op_Inequality'){
                const l=x||a,r=x?a?.$box?a.$type===type&&a.value:a:b;
                return +((!!r&&eq(integer?l.position:l.center,integer?r.position:r.center)&&eq(l.size,r.size))===(name!=='op_Inequality'));
            }
        }
        if(type==='Plane'){
            const plane=(normal,distance)=>({$type:'Plane',normal,distance});
            const {Normalize,Dot,Cross}=M.vectorOps;
            const f=Math.fround;
            if(name==='.ctor'||name==='Set3Points'||name==='SetNormalAndPosition'){
                const normal=Normalize(c?Cross(M.single(sub(b,a)),M.single(sub(c,a))):a);
                return set(plane(normal,typeof b==='number'?b:-Dot(normal,c?a:b)));
            }
            const dist=z=>f(Dot(x.normal,z)+x.distance),flipped=()=>plane(scale(x.normal,-1),-x.distance);
            switch(name){
                case 'Translate':{
                    const original=x||a;
                    const result=plane(copy(original.normal),f(original.distance+Dot(original.normal,x?a:b)));
                    return x?set(result):result;
                }
                case 'get_normal':return copy(x.normal);
                case 'set_normal':x.normal=copy(a);return;
                case 'get_distance':return x.distance;
                case 'set_distance':x.distance=a;return;
                case 'get_flipped':return flipped();
                case 'Flip':return set(flipped());
                case 'GetDistanceToPoint':return dist(a);
                case 'ClosestPointOnPlane':return sub(a,scale(x.normal,dist(a)));
                case 'GetSide':return +(dist(a)>0);
                case 'SameSide':return +((dist(a)>0)===(dist(b)>0));
                case 'Raycast':{
                    const den=Dot(a.direction,x.normal),t=M.scalar('Approximately',[den,0])?0:f(-dist(a.origin)/den);
                    S.write(b,t);return +(t>0);
                }
            }
        }
        if(type==='Matrix4x4'){
            const index=(i,j)=>'m'+check(i,4)+check(j,4);
            const at=(m,i,j)=>m['m'+i+j];
            const build=fn=>matrix(...axes.map((_,j)=>q(...axes.map((_,i)=>fn(i,j)))));
            const column=(m,j)=>q(...axes.map((_,i)=>m[index(i,j)]));
            const row=(m,i)=>q(...axes.map((_,j)=>m[index(i,j)]));
            const product=(m,z)=>q(...axes.map((_,i)=>Math.fround(axes.reduce((sum,k,j)=>sum+at(m,i,j)*z[k],0))));
            const trs=(t,r,s)=>matrix(...M.transformBasis(r,s).map(u=>q(u.x,u.y,u.z,0)),q(t.x,t.y,t.z,1));
            const transpose=m=>build((i,j)=>at(m,j,i));
            const pure=()=>build((i,j)=>+(i===j));
            const determinant=m=>{
                let det=1;
                const values=Array.from({length:4},(_,i)=>ar(row(m,i)));
                for(let k=0;k<4;k++){
                    let pivot=k;
                    for(let r=k+1;r<4;r++)if(Math.abs(values[r][k])>Math.abs(values[pivot][k]))pivot=r;
                    if(!values[pivot][k])return 0;
                    if(pivot!==k){[values[k],values[pivot]]=[values[pivot],values[k]];det=-det}
                    const f=values[k][k];det*=f;
                    for(let i=k+1;i<4;i++){
                        const t=values[i][k]/f;
                        for(let j=k;j<4;j++)values[i][j]-=t*values[k][j];
                    }
                }
                return det;
            };
            const inverse=m=>{
                const out=Array.from({length:4},(_,i)=>ar(row(m,i)).concat(axes.map((_,j)=>+(i===j))));
                for(let k=0;k<4;k++){
                    let pivot=k;
                    for(let i=k+1;i<4;i++)if(Math.abs(out[i][k])>Math.abs(out[pivot][k]))pivot=i;
                    if(!out[pivot][k])return matrix();
                    if(pivot!==k)[out[k],out[pivot]]=[out[pivot],out[k]];
                    const f=out[k][k];
                    for(let j=0;j<8;j++)out[k][j]/=f;
                    for(let i=0;i<4;i++)if(i!==k){
                        const t=out[i][k];for(let j=0;j<8;j++)out[i][j]-=out[k][j]*t;
                    }
                }
                return build((i,j)=>out[i][j+4]);
            };
            switch(name){
                case '.ctor':return set(matrix(a,b,c,d));
                case 'get_zero':return matrix();
                case 'get_identity':return pure();
                case 'get_isIdentity':return +axes.every((_,i)=>eq(row(x,i),row(pure(),i)));
                case 'get_Item':return x[b===undefined?index(a%4,a>>2):index(a,b)];
                case 'set_Item':x[c===undefined?index(a%4,a>>2):index(a,b)]=Math.fround(c===undefined?b:c);return;
                case 'GetColumn':return column(x,a);
                case 'GetRow':return row(x,a);
                case 'SetColumn':case 'SetRow':
                    axes.forEach((k,i)=>{x[name==='SetColumn'?index(i,a):index(a,i)]=Math.fround(b[k])});return;
                // Unity checks the homogeneous row. Flat axes, negative scale
                // and non-orthogonal bases do not invalidate an affine matrix.
                case 'ValidTRS':return +(x.m30===0&&x.m31===0&&x.m32===0&&Math.abs(x.m33)===1);
                case 'GetPosition':return v(x.m03,x.m13,x.m23);
                case 'get_lossyScale':return M.matrixScale(column(x,0),column(x,1),column(x,2));
                case 'get_rotation':return M.matrixRotation(column(x,0),column(x,1),column(x,2));
                case 'Ortho':case 'Frustum':case 'Perspective':case 'LookAt':case 'get_decomposeProjection':case 'TransformPlane':
                    return S.cameras.matrixCall(name,x,args);
                case 'TRS':return trs(a,b,c);
                case 'SetTRS':return set(trs(a,b,c));
                case 'Translate':return trs(a,q(),v(1,1,1));
                case 'Scale':return trs(v(),q(),a);
                case 'Rotate':return trs(v(),a,v(1,1,1));
                case 'op_Multiply':return b.$type==='Matrix4x4'?matrix(...axes.map((_,j)=>product(a,column(b,j)))):product(a,b);
                case 'MultiplyVector':case 'MultiplyPoint3x4':case 'MultiplyPoint':{
                    const r=product(x,q(a.x,a.y,a.z,name==='MultiplyVector'?0:1));
                    return name==='MultiplyPoint'?scale(r,1/r.w):v(r.x,r.y,r.z);
                }
                case 'Inverse3DAffine':{
                    // Unity ignores the perspective row. A singular linear part
                    // clears the destination, including its homogeneous entry.
                    const result=inverse({...a,m30:0,m31:0,m32:0,m33:1});
                    S.write(b,result);return +(result.m33===1);
                }
                case 'get_inverse':case 'Inverse':return inverse(x||a);
                case 'get_transpose':case 'Transpose':return transpose(x||a);
                case 'get_determinant':case 'Determinant':return determinant(x||a);
                case 'Equals':case 'op_Equality':case 'op_Inequality':{
                    const l=x||a,r=x?a:b;
                    return +(axes.every((_,i)=>eq(column(l,i),column(r,i)))===(name!=='op_Inequality'));
                }
            }
        }
        throw Error('Missing value binding '+type+'.'+name);
    }
    return {decode,zero,call,has,isGrid,gridHash,box};
}
