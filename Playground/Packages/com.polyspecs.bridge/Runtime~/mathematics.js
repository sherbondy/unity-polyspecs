// Portable Unity.Mathematics value operations. Vector fields use the same
// x/y/z/w representation as UnityEngine, but shapes and overload result types
// come from the compiled call. Matrices store columns, including rectangular ones.
function polyNumerics(M,S){
    const {axes,v,v2,q,vec,ar,copy}=M;
    const ns='Unity.Mathematics.',cols=['c0','c1','c2','c3'];
    const shapes=Object.create(null);
    const primitive={Single:'float',Int32:'int',UInt32:'uint',Boolean:'bool',Double:'double'};
    const plain={Vector2:'float2',Vector3:'float3',Vector4:'float4',Vector2Int:'int2',Vector3Int:'int3',Quaternion:'float4'};
    function layout(type){
        if(shapes[type])return shapes[type];
        const pattern=/^(float|double|int|uint|bool)([234])(?:x([234]))?$/.exec(plain[type]||type);
        const kind=pattern?pattern[1]:primitive[type];
        return shapes[type]={kind,rows:pattern?+pattern[2]:1,cols:pattern&&pattern[3]?+pattern[3]:1};
    }
    const int=(k)=>k==='uint'||k==='int';
    const coerce=(n,k)=>k==='float'?Math.fround(n):k==='uint'?n>>>0:k==='int'?n|0:k==='bool'?+!!n:n;
    const typed=(type,fields)=>({$type:ns+type,$struct:true,...fields});
    const matrix=x=>x?.c0!==undefined;
    const size=x=>typeof x==='number'?1:x.w!==undefined?4:x.z!==undefined?3:2;
    const width=x=>x.c3!==undefined?4:x.c2!==undefined?3:2;
    const lane=(x,i)=>typeof x==='number'?x:x[axes[i]];
    function at(x,i,j){
        if(x?.$type==='Matrix4x4')return x['m'+i+j];
        return lane(matrix(x)?x[cols[j]]:x,i);
    }
    function build(type,fn){
        const d=layout(type),k=d.kind;
        if(d.rows===1)return coerce(fn(0,0),k);
        const column=j=>d.rows===2?v2(coerce(fn(0,j),k),coerce(fn(1,j),k)):
            d.rows===3?v(coerce(fn(0,j),k),coerce(fn(1,j),k),coerce(fn(2,j),k)):
            q(coerce(fn(0,j),k),coerce(fn(1,j),k),coerce(fn(2,j),k),coerce(fn(3,j),k));
        if(d.cols===1)return column(0);
        const result=typed(type,{});
        for(let j=0;j<d.cols;j++)result[cols[j]]=column(j);
        return result;
    }
    function zero(type,identity=false){
        if(type==='quaternion')return typed(type,{value:q(0,0,0,+identity)});
        if(type==='RigidTransform')return typed(type,{pos:v(),rot:zero('quaternion',identity)});
        if(type==='AffineTransform')return typed(type,{rs:zero('float3x3',identity),t:v()});
        if(type==='Random')return typed(type,{state:0});
        return build(type,(i,j)=>+(identity&&i===j));
    }
    const mul=(x,y,k)=>int(k)?Math.imul(x,y):x*y;
    function fold(a,fn,init){
        if(typeof a==='number')return fn(init,a,0);
        let n=init;
        for(let i=0;i<size(a);i++)n=fn(n,a[axes[i]],i);
        return n;
    }
    const dot=(a,b,k)=>fold(a,(n,x,i)=>n+mul(x,lane(b,i),k),0);
    function normalized(a,fallback,kind){
        const l=dot(a,a);
        if(fallback!==undefined&&!(l>(kind==='double'?2.2250738585072014e-308:1.17549435e-38)))return copy(fallback);
        const inv=1/Math.sqrt(l);
        return vec(ar(a).map(n=>coerce(n*inv,kind)));
    }
    function equal(a,b){
        if(a===b)return true;
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        if(a.$type!==b.$type)return false;
        return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>equal(a[k],b[k]));
    }
    function components(type,args,first){
        const [a]=args,d=layout(type);
        if(type==='Matrix4x4'){
            const matrix={$type:type};
            for(let i=0;i<4;i++)for(let j=0;j<4;j++)matrix['m'+i+j]=at(a,i,j);
            return matrix;
        }
        if(type==='Quaternion')return copy(a.value);
        if(d.cols>1&&args.length===d.cols&&a?.x!==undefined)return build(type,(i,j)=>lane(args[j],i));
        if(args.length===1){
            if(a?.$type===ns+'quaternion'||a?.rot?.value||matrix(a)&&d.cols>1&&size(a.c0)!==d.rows)
                return transform.construct(type,args);
            // Keep numeric conversion distinct from bit reinterpretation
            // and integer-to-integer wraparound.
            if(int(d.kind)&&['float','double'].includes(layout(first).kind))
                return build(type,(i,j)=>M.fromFloat(at(a,i,j),d.kind==='uint'));
            return build(type,(i,j)=>at(a,i,j));
        }
        if(d.cols>1&&args.length!==d.cols*d.rows)return transform.construct(type,args);
        const flat=args.flatMap(a=>typeof a==='number'?[a]:ar(a));
        if(flat.length!==d.rows*d.cols)throw Error('Unexpected '+type+' arguments');
        return build(type,(i,j)=>flat[i*d.cols+j]);
    }
    function product(a,b,out){
        const k=layout(out).kind;
        if(!matrix(a)&&!matrix(b))return coerce(dot(a,b,k),k);
        const n=matrix(a)?width(a):size(a);
        return build(out,(i,j)=>{
            let sum=0;
            for(let c=0;c<n;c++)sum+=mul(matrix(a)?at(a,i,c):lane(a,c),matrix(b)?at(b,c,matrix(a)?j:i):lane(b,c),k);
            return sum;
        });
    }
    // math.min and max prefer the numeric operand over NaN and the
    // second operand for ties, including positive and negative zero.
    const clamp=(x,low,high)=>scalar.max(low,scalar.min(high,x));
    const operators={
        Addition:(x,y)=>x+y,Subtraction:(x,y)=>x-y,Multiply:mul,Division:(x,y,k)=>int(k)?S.divide(x,y,k==='uint'):x/y,
        Modulus:(x,y,k)=>int(k)?S.divide(x,y,k==='uint',true):x%y,
        Increment:x=>x+1,Decrement:x=>x-1,UnaryNegation:x=>-x,UnaryPlus:x=>x,
        Equality:(x,y)=>x===y,Inequality:(x,y)=>x!==y,GreaterThan:(x,y)=>x>y,GreaterThanOrEqual:(x,y)=>x>=y,
        LessThan:(x,y)=>x<y,LessThanOrEqual:(x,y)=>x<=y,LeftShift:(x,y)=>x<<y,RightShift:(x,y,k)=>k==='uint'?x>>>y:x>>y,
        BitwiseAnd:(x,y)=>x&y,BitwiseOr:(x,y)=>x|y,ExclusiveOr:(x,y)=>x^y,OnesComplement:x=>~x,LogicalNot:x=>!x
    };
    const bits=new ArrayBuffer(4),word=new Uint32Array(bits),real=new Float32Array(bits);
    // JS engines that canonicalize NaNs discard the sign of the CLR's
    // Single.NaN constant before a typed-array store. Restore its canonical
    // word only on those engines. Leave other payloads and signed zero alone.
    real[0]=(-NaN);
    const losesSign=word[0]===0x7fc00000;
    const asWord=x=>{
        real[0]=x;
        return losesSign&&word[0]===0x7fc00000?0xffc00000:word[0];
    };
    const asFloat=x=>{word[0]=x;return real[0]};
    function reverse(x){
        x=((x>>>1)&0x55555555)|((x&0x55555555)<<1);
        x=((x>>>2)&0x33333333)|((x&0x33333333)<<2);
        x=((x>>>4)&0x0f0f0f0f)|((x&0x0f0f0f0f)<<4);
        return x>>>24|(x>>>8&0xff00)|(x<<8&0xff0000)|x<<24;
    }
    function countBits(x){
        x=x-(x>>>1&0x55555555);
        x=(x&0x33333333)+(x>>>2&0x33333333);
        return Math.imul((x+(x>>>4))&0x0f0f0f0f,0x01010101)>>>24;
    }
    const scalar={
        abs:Math.abs,acos:Math.acos,asin:Math.asin,atan:Math.atan,atan2:Math.atan2,ceil:Math.ceil,cos:Math.cos,cosh:Math.cosh,
        exp:Math.exp,exp2:x=>2**x,exp10:x=>10**x,floor:Math.floor,fmod:(x,y)=>x%y,frac:x=>x-Math.floor(x),log:Math.log,
        log10:Math.log10,log2:Math.log2,max:(x,y)=>x>y||Number.isNaN(y)?x:y,min:(x,y)=>x<y||Number.isNaN(y)?x:y,
        pow:Math.pow,rcp:x=>1/x,round:M.round,rsqrt:x=>1/Math.sqrt(x),sign:x=>+(x>0)-+(x<0),sin:Math.sin,sinh:Math.sinh,
        sqrt:Math.sqrt,tan:Math.tan,tanh:Math.tanh,trunc:Math.trunc,isfinite:Number.isFinite,isinf:x=>Math.abs(x)===Infinity,
        isnan:Number.isNaN,degrees:x=>x*M.deg,radians:x=>x*M.rad,step:(x,y)=>+(y>=x),clamp,saturate:x=>clamp(x,0,1),
        select:(a,b,c)=>c?b:a,lerp:(a,b,t)=>a+t*(b-a),unlerp:(a,b,t)=>(t-a)/(b-a),
        smoothstep:(a,b,t)=>{const z=clamp((t-a)/(b-a),0,1);return z*z*(3-2*z)},
        asfloat:asFloat,reversebits:reverse,countbits:countBits,lzcnt:Math.clz32,tzcnt:x=>x?31-Math.clz32(x&-x):32,
        ispow2:x=>x>0&&!(x&(x-1)),ceilpow2:x=>x===-2147483648?x:x<=0||x>2147483648?0:2**(32-Math.clz32(x-1)),
        ceillog2:x=>32-Math.clz32(x-1),floorlog2:x=>31-Math.clz32(x),
        rol:(x,y)=>x<<y|x>>>(32-y),ror:(x,y)=>x>>>y|x<<(32-y),chgsign:(x,y)=>y<0||Object.is(y,-0)?-x:x
    };

    const directions={up:[0,1,0],down:[0,-1,0],left:[-1,0,0],right:[1,0,0],forward:[0,0,1],back:[0,0,-1]};
    function math(name,args,out,first){
        const [a,b,c,d,e]=args;
        const k=layout(out).kind,src=layout(first).kind;
        if(name==='hash'||name==='hashwide')return hash(first,a,out,name==='hashwide');
        if(a?.rs||b?.rs||name==='AffineTransform'||name==='rotation'||name==='decompose'||name==='pseudoinverse')
            return affine.math(name,args,out);
        if(a?.value?.w!==undefined||a?.rot?.value||name==='quaternion'||name==='RigidTransform')
            return transform.math(name,args,out,first);
        if(name===out&&layout(out).rows>1)return components(out,args,first);
        const fn=scalar[name];
        if(fn)return build(out,(i,j)=>fn(at(a,i,j),b===undefined?0:at(b,i,j),c===undefined?0:at(c,i,j)));
        const result=value=>coerce(value,k);
        switch(name){
            case 'dot':return result(dot(a,b,k));
            case 'mul':return product(a,b,out);
            case 'mad':return build(out,(i,j)=>mul(at(a,i,j),at(b,i,j),k)+at(c,i,j));
            case 'square':return build(out,(i,j)=>{const x=at(a,i,j);return mul(x,x,k)});
            case 'asint':case 'asuint':return build(out,(i,j)=>src==='float'?asWord(at(a,i,j)):at(a,i,j));
            case 'all':return +fold(a,(n,x)=>n&&x!==0,true);
            case 'any':return +fold(a,(n,x)=>n||x!==0,false);
            case 'bitmask':return fold(a,(n,x,i)=>n|(x?1<<i:0),0);
            case 'csum':return result(fold(a,(n,x)=>n+x,0));
            case 'cmin':return result(fold(a,scalar.min,lane(a,0)));
            case 'cmax':return result(fold(a,scalar.max,lane(a,0)));
            case 'length':case 'lengthsq':{
                const l=dot(a,a);
                return result(name==='length'?Math.sqrt(l):l);
            }
            case 'distance':case 'distancesq':{
                const l=fold(a,(sum,x,i)=>sum+(x-lane(b,i))**2,0);
                return result(name==='distance'?Math.sqrt(l):l);
            }
            case 'cross':return M.cross(a,b);
            case 'normalize':return normalized(a,undefined,k);
            case 'normalizesafe':return normalized(a,b,k);
            case 'reflect':case 'refract':{
                const dp=dot(a,b),refraction=name==='refract';
                const f=1-c*c*(1-dp*dp);
                if(refraction&&f<0)return zero(out);
                return build(out,i=>refraction?c*lane(a,i)-(c*dp+Math.sqrt(f))*lane(b,i):lane(a,i)-2*dp*lane(b,i));
            }
            case 'faceforward':return build(out,i=>(dot(c,b)>=0?-1:1)*lane(a,i));
            case 'project':case 'projectsafe':{
                const f=dot(a,b)/dot(b,b);
                const p=build(out,i=>lane(b,i)*f);
                return name==='projectsafe'&&!ar(p).every(Number.isFinite)?copy(c):p;
            }
            case 'remap':return build(out,i=>scalar.lerp(lane(c,i),lane(d,i),scalar.unlerp(lane(a,i),lane(b,i),lane(e,i))));
            case 'modf':
                S.write(b,build(out,i=>Math.trunc(lane(a,i))));
                return build(out,i=>lane(a,i)-Math.trunc(lane(a,i)));
            case 'sincos':
                S.write(b,build(first,i=>Math.sin(lane(a,i))));
                S.write(c,build(first,i=>Math.cos(lane(a,i))));return;
            case 'transpose':return build(out,(i,j)=>at(a,j,i));
        }
        if(directions[name])return v(...directions[name]);
        return transform.math(name,args,out,first);
    }
    function call(type,name,target,args,out,first){
        if(type==='Random')return random(name,target,args,out);
        if(type==='math')return math(name,args,out,first);
        const x=S.get(target),[a,b]=args;
        if(name==='GetHashCode')return hash(type,x,'Int32');
        if(name==='ToString')return text(type,x);
        if(name==='Equals')return +equal(x,a);
        if(name==='get_Item'||name==='set_Item'){
            const mat=matrix(x);
            const count=mat?width(x):size(x);
            if(!Number.isInteger(a)||a<0||a>=count)
                throw S.exception('index must be between[0...'+(count-1)+']','System.ArgumentException');
            if(mat)return S.ref(x,cols[a]);
            if(name==='set_Item'){x[axes[a]]=coerce(b,layout(type).kind);return}
            return x[axes[a]];
        }
        if(name.startsWith('get_')||name.startsWith('set_')){
            const key=name.slice(4);
            if(name[0]==='g')return vec(Array.from(key,k=>x[k]));
            const values=ar(a);
            for(let i=0;i<key.length;i++)x[key[i]]=values[i];
            return;
        }
        if(name==='.ctor'||name==='op_Implicit'||name==='op_Explicit'){
            const value=out==='AffineTransform'||a?.rs?affine.construct(out,args):
                out==='quaternion'||out==='RigidTransform'?transform.construct(out,args):components(out,args,first);
            if(name==='.ctor'&&target?.$ref)S.write(target,value);
            return value;
        }
        if(name.startsWith('op_')){
            const operation=operators[name.slice(3)];
            if(!operation)throw Error('Unsupported vector operator '+name);
            const k=layout(type).kind;
            return build(out,(i,j)=>operation(at(a,i,j),b===undefined?0:at(b,i,j),k));
        }
        return transform.construct(out,args,name);
    }
    const transform=typeof polyRotations==='function'&&S.doc.rotations?
        polyRotations(M,S,{build,at,typed,product,zero,normalized,dot,layout,components,clamp}):null;
    const affine=typeof polyAffine==='function'&&S.doc.affine?
        polyAffine(M,S,{build,typed,product,at,zero,dot},transform):null;
    const text=typeof polyNumericText==='function'&&S.doc.numericText?polyNumericText({at,layout}):null;
    const hash=typeof polyNumericHashes==='function'&&S.doc.numericHashes?
        polyNumericHashes(S.doc.numericHashes,{at,asWord,build,layout}):null;
    const random=typeof polyMathRandom==='function'&&S.doc.mathRandom?
        polyMathRandom(M,S,{build,typed,lane}):null;
    return {call,zero,clamp,scalar};
}
