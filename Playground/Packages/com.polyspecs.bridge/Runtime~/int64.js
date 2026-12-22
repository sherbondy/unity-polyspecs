// ES2019 has no guaranteed BigInt. Preserve all CLI i8 bits in two words
// outside the exact integer range and use small numbers for common counters.
function polyInt64(exception=(message)=>Error(message)){
    const radix=4294967296;
    const lo=x=>typeof x==='number'?x>>>0:x.lo;
    const hi=x=>typeof x==='number'?Math.floor(x/radix)|0:x.hi;
    function make(low,high){
        low>>>=0;high|=0;
        if(high>=-2097152&&high<2097152&&(high!==-2097152||low!==0))return high*radix+low;
        return {$i64:true,lo:low,hi:high,valueOf(){return low},toString(){return string(this,false)}};
    }
    function fromFloat(n,unsigned){
        if(unsigned){
            if(!Number.isFinite(n)||n<=0)return 0;
            if(n>=2**64)return make(-1,-1);
        }else{
            if(n>=2**63)return make(-1,2147483647);
            if(n<=-(2**63))return make(0,-2147483648);
        }
        return from(n);
    }
    const from=(n,unsigned=false)=>{
        if(typeof n==='object')return n;
        const a=Math.trunc(n);
        return unsigned?a>>>0:make(a,Math.floor(a/radix));
    };
    const value=(a,u=false)=>(u?hi(a)>>>0:hi(a))*radix+lo(a);
    const neg=a=>make(-lo(a),~hi(a)+ +(lo(a)===0));
    function add(a,b){
        const low=lo(a)+lo(b);return make(low,hi(a)+hi(b)+(low>=radix?1:0));
    }
    function mul(a,b){
        const l=lo(a),r=lo(b),m=(l&65535)*(r&65535),cross=(l>>>16)*(r&65535)+(l&65535)*(r>>>16);
        const low=m+(cross&65535)*65536;
        return make(low,(l>>>16)*(r>>>16)+Math.floor(cross/65536)+Math.floor(low/radix)+Math.imul(l,hi(b))+Math.imul(r,hi(a)));
    }
    function compare(a,b,u=false){
        const h=u?(hi(a)>>>0)-(hi(b)>>>0):hi(a)-hi(b);
        return Math.sign(h||lo(a)-lo(b));
    }
    function shift(a,n,op){
        n&=63;if(!n)return a;
        const l=lo(a),h=hi(a);
        if(op==='shl')return n<32?make(l<<n,h<<n|l>>>(32-n)):make(0,l<<(n-32));
        const signed=op==='shr',sign=signed?h>>31:0;
        return n<32?make(l>>>n|h<<(32-n),signed?h>>n:h>>>n):make(signed?h>>(n-32):h>>>(n-32),sign);
    }
    function divide(a,b,u,rem){
        if(!b)throw exception('Division by zero','System.DivideByZeroException');
        const negative=!u&&hi(a)<0,flip=!u&&hi(b)<0;
        if(negative&&lo(a)===0&&hi(a)===-2147483648&&b===-1)throw exception('Integer overflow','System.OverflowException');
        if(negative)a=neg(a);if(flip)b=neg(b);
        if(typeof a==='number'&&typeof b==='number'&&a>=0&&b>=0){
            const result=rem?a%b:Math.trunc(a/b);
            return (rem?negative:negative!==flip)?-result:result;
        }
        let quotient=0,remainder=0;
        const subtract=neg(b);
        for(let i=63;i>=0;i--){
            remainder=shift(remainder,1,'shl');
            if((i>=32?hi(a)>>>(i-32):lo(a)>>>i)&1)remainder=add(remainder,1);
            if(compare(remainder,b,true)>=0){
                remainder=add(remainder,subtract);quotient=add(quotient,shift(1,i,'shl'));
            }
        }
        return rem?(negative?neg(remainder):remainder):(negative!==flip?neg(quotient):quotient);
    }
    function string(a,u=false,fmt=''){
        if(fmt&&/^x\d*$/i.test(fmt)){
            const upper=hi(a)>>>0,raw=(upper?upper.toString(16):'')+lo(a).toString(16).padStart(upper?8:1,'0');
            const hex=raw.padStart(Math.min(128,Number(fmt.slice(1))||0),'0');
            return fmt[0]==='X'?hex.toUpperCase():hex;
        }
        const minus=!u&&hi(a)<0;
        if(minus)a=neg(a);
        let output='';
        do{
            // Long division by ten using a remainder smaller than ten,
            // keeping the combined low word below 2^36.
            const h=hi(a)>>>0,wide=(h%10)*radix+lo(a);
            output=String(wide%10)+output;
            a=make(Math.floor(wide/10),Math.floor(h/10));
        }while(a);
        if(fmt&&/^d\d+$/i.test(fmt))output=output.padStart(Math.min(128,Number(fmt.slice(1))),'0');
        return (minus?'-':'')+output;
    }
    function convert(type,x,source){
        const fromU=type.endsWith('.un'),toU=type.startsWith('u'),bits=8*(Number(type[1])||4);
        if(source==='I8'&&bits===64){
            if(fromU!==toU&&hi(x)<0)throw exception('Integer overflow','System.OverflowException');
            return x;
        }
        const n=source==='I4'?(fromU?x>>>0:x|0):source==='I8'?value(x,fromU):Math.trunc(x);
        const bound=2**(bits-(toU?0:1));
        if(!Number.isFinite(n)||n>=bound||n<(toU?0:-bound))throw exception('Integer overflow','System.OverflowException');
        return bits===64?from(n):n;
    }
    function checked(op,a,b,u){
        const negA=hi(a)<0,negB=hi(b)<0;
        if(op==='mul'){
            if(!a||!b)return 0;
            const max=u?-1:negA!==negB?make(0,-2147483648):make(-1,2147483647);
            if(compare(!u&&negA?neg(a):a,divide(max,!u&&negB?neg(b):b,true,false),true)>0)
                throw exception('Integer overflow','System.OverflowException');
            return mul(a,b);
        }
        const sum=op==='add',result=add(a,sum?b:neg(b));
        if(u?(sum?compare(result,a,true)<0:compare(a,b,true)<0):
            (negA===negB)===sum&&negA!==(hi(result)<0))throw exception('Integer overflow','System.OverflowException');
        return result;
    }
    function op(token,a,b){
        if(token.includes('.ovf'))return checked(token.slice(0,3),a,b,token.endsWith('.un'));
        switch(token){
            case 'add':return add(a,b);
            case 'sub':return add(a,neg(b));
            case 'mul':return mul(a,b);
            case 'div':case 'div.un':case 'rem':case 'rem.un':return divide(a,b,token.endsWith('.un'),token.startsWith('rem'));
            case 'and':return make(lo(a)&lo(b),hi(a)&hi(b));
            case 'or':return make(lo(a)|lo(b),hi(a)|hi(b));
            case 'xor':return make(lo(a)^lo(b),hi(a)^hi(b));
            case 'shl':case 'shr':case 'shr.un':return shift(a,b,token);
        }
        const c=compare(a,b,token.endsWith('.un'));
        switch(token.split('.')[0]){
            case 'ceq':case 'beq':return c===0;
            case 'bne':return c!==0;
            case 'clt':case 'blt':return c<0;
            case 'cgt':case 'bgt':return c>0;
            case 'bge':return c>=0;
            case 'ble':return c<=0;
        }
        throw Error('Unsupported 64-bit operation '+token);
    }
    return {op,string,make,from,fromFloat,neg,value,compare,convert};
}
