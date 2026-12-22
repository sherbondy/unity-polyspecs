// Unity.Mathematics.Random has an independent xorshift32 state for each value.
// Never draw from the scene's UnityEngine.Random stream or from Math.random().
function polyMathRandom(M,S,N){
    const {build,typed,lane}=N;
    const f=Math.fround;
    function advance(n){
        const a=n^(n<<13);
        const b=a^(a>>>17);
        return (b^(b<<5))>>>0;
    }
    function seed(n){
        if(!(n>>>0))throw S.exception('Seed must be non-zero','System.ArgumentException');
        return advance(n);
    }
    function fromIndex(index){
        if((index>>>0)===0xffffffff)throw S.exception('Index must not be uint.MaxValue','System.ArgumentException');
        // Integer mix by Thomas Wang. This offset keeps index zero usable.
        const n=(index+62)>>>0;
        const x=Math.imul(n^(n>>>16)^61,9);
        const y=Math.imul(x^(x>>>4),0x27d4eb2d);
        return seed(y^(y>>>15));
    }
    function word(rng){
        const n=rng.state>>>0;
        if(!n)throw S.exception('Invalid state 0. Random object has not been properly initialized','System.ArgumentException');
        rng.state=advance(n);
        return n;
    }
    // High word of the unsigned 32-by-32 product without precision loss.
    function multiplyHigh(n,range){
        const p=n*(range&65535);
        return Math.floor((n*(range>>>16)+Math.floor(p/65536))/65536);
    }
    const single=rng=>(word(rng)>>>9)/8388608;
    function real(rng){
        const hi=word(rng),lo=word(rng);
        const top=hi>>>12,lower=((hi<<20)^lo)>>>0;
        return (top*4294967296+lower)/4503599627370496;
    }
    function direction(rng,wide,space){
        const cast=wide?x=>x:f;
        const draw=wide?real:single;
        const z=space?cast(2*draw(rng)-1):0;
        const a=cast(draw(rng)*cast(2*Math.PI));
        const r=cast(Math.sqrt(Math.max(0,cast(1-cast(z*z)))));
        const x=cast(r*cast(Math.cos(a))),y=cast(r*cast(Math.sin(a)));
        return space?M.v(x,y,z):M.v2(x,y);
    }
    function rotation(rng){
        const tau=f(2*Math.PI),a=f(single(rng)*tau),b=f(single(rng)*tau),u=single(rng);
        const p=f(Math.sqrt(1-u)),q=f(Math.sqrt(u));
        const w=f(q*f(Math.cos(b))),s=w<0?-1:1;
        return typed('quaternion',{value:M.q(s*f(p*f(Math.sin(a))),s*f(p*f(Math.cos(a))),
            s*f(q*f(Math.sin(b))),s*w)});
    }
    return function random(name,target,args,out){
        if(name==='.ctor'||name==='CreateFromIndex'){
            const state=name==='.ctor'?seed(args[0]):fromIndex(args[0]);
            const rng=typed('Random',{state});
            if(target?.$ref)S.write(target,rng);
            return rng;
        }
        const rng=S.get(target);
        if(name==='InitState'){
            rng.state=args.length?args[0]>>>0:0x6e624eb7;
            word(rng);
            return;
        }
        if(name==='NextQuaternionRotation')return rotation(rng);
        if(name.endsWith('Direction'))return direction(rng,name.startsWith('NextDouble'),name.endsWith('3Direction'));
        if(name==='NextBool')return word(rng)&1;
        if(name.startsWith('NextBool')){
            const mask=word(rng);
            return build(out,i=>Number(!(mask&(1<<i))));
        }
        const integer=name.startsWith('NextInt'),unsigned=name.startsWith('NextUInt');
        const wide=name.startsWith('NextDouble');
        if(integer||unsigned){
            // IL represents unsigned constants using signed ldc.i4 as well.
            const bound=(x,i)=>unsigned?lane(x,i)>>>0:lane(x,i)|0;
            const lanes=out.endsWith('2')?2:out.endsWith('3')?3:out.endsWith('4')?4:1;
            for(let i=0;i<lanes&&args.length;i++)
                if(bound(args[args.length-1],i)<(args.length===2?bound(args[0],i):0))
                    throw S.exception(args.length===1?'max must be positive':
                        'min must be less than or equal to max','System.ArgumentException');
            return build(out,i=>{
                const bits=word(rng);
                if(!args.length)return integer?bits^0x80000000:bits-1;
                const lo=args.length===2?bound(args[0],i):0;
                const hi=bound(args[args.length-1],i);
                return lo+multiplyHigh(bits,(hi-lo)>>>0);
            });
        }
        if(!wide&&!name.startsWith('NextFloat'))throw Error('Unsupported random operation '+name);
        return build(out,i=>{
            const u=wide?real(rng):single(rng);
            if(!args.length)return u;
            const lo=args.length===2?lane(args[0],i):0,hi=lane(args[args.length-1],i);
            if(wide)return lo+(hi-lo)*u;
            // Vector arithmetic narrows at each operator return. The scalar
            // overload keeps the expression on the stack until its return.
            if(name==='NextFloat')return f(f(lo)+(f(hi)-f(lo))*u);
            const lower=f(lo),range=f(f(hi)-lower);
            return lower+f(range*u);
        });
    };
}
