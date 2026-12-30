// Managed decimals carry a sign, a 96-bit unsigned coefficient and a scale.
// Digit operations stay exact on ES2019 even when a long exceeds 53 bits.
// Floating-point conversions are the only operations that go through Number.
function polyDecimal(S){
    const max='79228162514264337593543950335',type='System.Decimal';
    const fail=(msg,code='OverflowException')=>{throw S.exception(msg,'System.'+code)};
    const overflow=()=>fail('Value outside the range of Decimal');
    const trim=s=>s.replace(/^0+(?=\d)/,'');
    const cmp=(a,b)=>a.length!==b.length?Math.sign(a.length-b.length):a<b?-1:+(a!==b);
    const digit=(s,i)=>i<0?0:s.charCodeAt(i)-48;
    const shift=(a,k)=>a==='0'?'0':a+'0'.repeat(k);
    function add(a,b,sign=1){
        let carry=0,out='';
        for(let i=a.length-1,j=b.length-1;i>=0||j>=0;i--,j--){
            const d=digit(a,i)+sign*digit(b,j)+carry;
            carry=Math.floor(d/10);out=String(d-carry*10)+out;
        }
        if(carry<0)overflow();
        return trim((carry?String(carry):'')+out);
    }
    function mul(a,b){
        if(a==='0'||b==='0')return '0';
        const buf=new Array(a.length+b.length).fill(0);
        for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--){
            const k=i+j+1,n=buf[k]+digit(a,i)*digit(b,j);
            buf[k]=n%10;buf[k-1]+=Math.floor(n/10);
        }
        return trim(buf.join(''));
    }
    function quotient(a,b){
        if(b==='0')fail('Attempted to divide by zero','DivideByZeroException');
        let q='',r='0';
        for(let i=0;i<a.length;i++){
            r=trim(r+a[i]);
            let n=0;
            while(cmp(r,b)>=0){r=add(r,b,-1);n++}
            q+=n;
        }
        return [trim(q),r];
    }
    // One round at the final scale, including the carry that would take
    // a rounded coefficient past UInt96.MaxValue.
    function shrink(d,k,mode=0,more=false){
        if(k<=0)return shift(d,-k);
        let n=d.length-k;
        const top=n<=0?'0':d.slice(0,n);
        if(mode===2)return top;
        const mid=digit(d,n),tie=more||/[1-9]/.test(d.slice(n+1));
        const inc=mode===3?(mid>0||tie||n<0&&d!=='0'):mid>5||mid===5&&(tie||mode===1||digit(top,top.length-1)%2);
        return inc?add(top,'1'):top;
    }
    const raw=(d,s=0,neg=false)=>({$type:type,$struct:true,d,s,neg:!!neg});
    function pack(d,s,neg=false,more=false){
        d=trim(d);
        if(s<0){
            if(d!=='0'&&s< -29)overflow();
            d=shift(d,-s);s=0;
        }
        if(s>d.length+28)return raw('0',28,neg);
        for(let k=Math.max(s-28,d.length-29,0);k<=s;k++){
            const n=shrink(d,k,0,more);
            if(cmp(n,max)<=0)return raw(n,s-k,neg);
        }
        overflow();
    }
    function compact(x,min=0){
        let n=x.d.length,s=x.s;
        while(s>min&&n>0&&x.d[n-1]==='0'){n--;s--}
        return raw(x.d.slice(0,n)||'0',n?s:min,x.neg);
    }
    const constant=n=>n==='Zero'?raw('0'):n==='One'||n==='MinusOne'?raw('1',0,n==='MinusOne'):
        n==='MaxValue'||n==='MinValue'?raw(max,0,n==='MinValue'):fail('Unknown Decimal field '+n,'MissingFieldException');
    // Decimal.Equals ignores trailing zeros, scale and the sign of zero.
    function valueKey(x){
        if(x.d==='0')return '0';
        const n=compact(x);
        return (n.neg?'-':'')+n.d+':'+n.s;
    }
    const negate=x=>raw(x.d,x.s,!x.neg);
    function pair(x,y){
        const s=Math.max(x.s,y.s);
        return [shift(x.d,s-x.s),shift(y.d,s-y.s),s];
    }
    function compare(x,y){
        if(y==null)return 1;
        if(x.d==='0'&&y.d==='0')return 0;
        if(x.neg!==y.neg)return x.neg?-1:1;
        const [a,b]=pair(x,y);return (x.neg?-1:1)*cmp(a,b);
    }
    function sum(x,y){
        const [a,b,s]=pair(x,y);
        if(x.neg===y.neg)return pack(add(a,b),s,x.neg);
        return cmp(a,b)>=0?pack(add(a,b,-1),s,x.neg):pack(add(b,a,-1),s,y.neg);
    }
    function divide(x,y){
        const s=x.s-y.s;
        // Keep a guard digit and the sticky bit of the residual fraction.
        const [q,r]=quotient(shift(x.d,29-s),y.d);
        return compact(pack(q,29,x.neg!==y.neg,r!=='0'),Math.max(s,0));
    }
    function round(x,places=0,mode=0){
        if(places<0||places>28)fail('Decimal rounding scale','ArgumentOutOfRangeException');
        if(places>=x.s)return x;
        return raw(shrink(x.d,x.s-places,mode),places,x.neg);
    }
    function read(text,styles=111){
        if(text==null)fail('Null Decimal input','ArgumentNullException');
        if(styles<0||(styles&~511))fail('Invalid number style','ArgumentException');
        let s=String(text),neg=false;
        if(styles&1)s=s.trimStart();
        if(styles&2)s=s.trimEnd();
        if(styles&256)s=s.replace(/^[¤$]|[¤$]$/g,'').trim();
        if(styles&16&&s[0]==='('&&s.endsWith(')')){s=s.slice(1,-1);neg=true}
        else if(styles&4&&/^[+-]/.test(s)){neg=s[0]==='-';s=s.slice(1)}
        else if(styles&8&&/[+-]$/.test(s)){neg=s.endsWith('-');s=s.slice(0,-1)}
        let e=0;
        if(styles&128)s=s.replace(/[eE]([+-]?\d+)$/,(_,v)=>{e=Number(v);return ''});
        if(styles&64)s=s.replace(/^(\d[\d,]*)/,v=>v.replace(/,/g,''));
        if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)||!(styles&32)&&s.includes('.'))
            fail('Invalid Decimal input','FormatException');
        const [a,b='']=s.split('.');
        return pack(a+b,b.length-e,neg);
    }
    const word='4294967296';
    function words(lo,mid,hi){
        return add(mul(add(mul(String(hi>>>0),word),String(mid>>>0)),word),String(lo>>>0));
    }
    function bits(x){
        let d=x.d,r=[];
        for(let i=0;i<3;i++){
            const [q,v]=quotient(d,word);
            r.push(Number(v)|0);d=q;
        }
        r.push((x.s<<16)|(x.neg?0x80000000:0));
        return r;
    }
    function construct(args,param){
        let [a,b,c,neg,scale]=args;
        if(Array.isArray(a)){
            if(a.length!==4||(a[3]&0x7f00ffff)!==0||(a[3]>>>16&255)>28)fail('Invalid Decimal bits','ArgumentException');
            return raw(words(...a),a[3]>>>16&255,a[3]<0);
        }
        if(args.length===5){
            if(scale<0||scale>28)fail('Invalid Decimal scale','ArgumentOutOfRangeException');
            return raw(words(a,b,c),scale,neg);
        }
        if(param==='System.Single'||param==='System.Double'){
            if(!Number.isFinite(a))overflow();
            return compact(read(a.toPrecision(param==='System.Single'?7:15),167));
        }
        const n=param==='System.Int64'||param==='System.UInt64'?S.i64.string(a,param==='System.UInt64'):
            String(param==='System.UInt32'?a>>>0:a);
        return raw(n[0]==='-'?n.slice(1):n,0,n[0]==='-');
    }
    const limits={Byte:[0,255],SByte:[-128,127],Char:[0,65535],Int16:[-32768,32767],UInt16:[0,65535],
        Int32:[-2147483648,2147483647],UInt32:[0,4294967295]};
    function cast(x,out){
        out=out.slice(7);
        if(out==='Single'||out==='Double'){
            const n=Number(format(x));return out==='Single'?Math.fround(n):n;
        }
        const d=shrink(x.d,x.s,2);
        if(out==='Int64'||out==='UInt64'){
            const cap=out==='UInt64'?(x.neg?'0':'18446744073709551615'):x.neg?'9223372036854775808':'9223372036854775807';
            if(cmp(d,cap)>0)overflow();
            const [hi,lo]=quotient(d,word),u=S.i64.make(Number(lo),Number(hi));
            return x.neg?S.i64.neg(u):u;
        }
        if(!limits[out])fail('Invalid Decimal conversion','InvalidCastException');
        const n=Number(d)*(x.neg?-1:1),[lo,hi]=limits[out];
        if(n<lo||n>hi)overflow();
        return n||0;
    }
    function format(x,pattern){
        let p=typeof pattern==='string'?pattern:'';
        const f=/^([a-z])(\d{0,2})$/i.exec(p);
        let code=f?f[1].toUpperCase():'G',precision=f&&f[2]?Number(f[2]):null;
        if(code==='P')x=pack(shift(x.d,2),x.s,x.neg);
        const custom=/^0+(?:\.0+)?$/.test(p);
        if(custom){precision=p.includes('.')?p.length-p.indexOf('.')-1:0;code='F'}
        if(!['N','C','P','G','F','E'].includes(code))fail('Invalid Decimal format','FormatException');
        if(code==='E'||code==='G'&&precision>0){
            const count=code==='E'?(precision??6)+1:precision;
            let exp=x.d==='0'?0:x.d.length-1-x.s;
            let m=shrink(x.d,x.d.length-count,1).padStart(count,'0');
            if(m.length>count){m=m.slice(0,count);exp++}
            if(code==='E'||exp>=count||exp< -4){
                const rest=code==='E'?m.slice(1):m.slice(1).replace(/0+$/,'');
                return (x.neg&&x.d!=='0'?'-':'')+m[0]+(rest?'.'+rest:'')+(/[a-z]/.test(p[0])?'e':'E')+
                    (exp<0?'-':'+')+String(Math.abs(exp)).padStart(code==='E'?3:2,'0');
            }
            x=compact(round(x,Math.min(28,count-exp-1),1));precision=null;
        }
        const digits=code==='G'?x.s:precision??2;
        const r=round(x,Math.min(28,digits),1),d=r.d.padStart(r.s+1,'0');
        let head=d.slice(0,d.length-r.s);
        if(custom)head=head.padStart(p.split('.')[0].length,'0');
        if(code==='N'||code==='P'||code==='C')head=head.replace(/\B(?=(\d{3})+(?!\d))/g,',');
        const body=(code==='C'?'¤':'')+head+(digits?'.'+d.slice(d.length-r.s).padEnd(digits,'0'):'')+(code==='P'?' %':'');
        return !r.neg||r.d==='0'?body:code==='C'?'('+body+')':'-'+body;
    }
    function call(name,target,args,result,param,signature){
        const x=S.get(target),[a,b,c]=args;
        if(name==='.ctor'||name==='op_Implicit'||name==='op_Explicit'){
            if(result&&result!==type)return cast(a,result);
            const item=construct(args,param);
            if(target?.$ref)S.write(target,item);
            return item;
        }
        switch(name){
            case 'Parse':case 'TryParse':{
                const flags=typeof b==='number'?b:111;
                if(name==='Parse')return read(a,flags);
                const dst=args[args.length-1];
                try{S.write(dst,read(a,flags));return 1}
                catch(e){
                    if(!e.managed||e.$type==='System.ArgumentException')throw e;
                    S.write(dst,raw('0'));return 0;
                }
            }
            case 'GetBits':return bits(a);
            case 'ToString':return format(x,a);
            case 'GetHashCode':{const words=bits(compact(x));return x.d==='0'?0:words[0]^words[1]^words[2]^words[3]}
            case 'CompareTo':return compare(x,a);
            case 'Compare':return compare(a,b);
            case 'Equals':return +(args.length===1?a?.$type===type&&!compare(x,a):!compare(a,b));
            case 'op_Equality':return +!compare(a,b);
            case 'op_Inequality':return +!!compare(a,b);
            case 'op_LessThan':return +(compare(a,b)<0);
            case 'op_LessThanOrEqual':return +(compare(a,b)<=0);
            case 'op_GreaterThan':return +(compare(a,b)>0);
            case 'op_GreaterThanOrEqual':return +(compare(a,b)>=0);
            case 'op_UnaryPlus':return a;
            case 'op_UnaryNegation':case 'Negate':return negate(a);
            case 'op_Increment':return sum(a,raw('1'));
            case 'op_Decrement':return sum(a,raw('1',0,true));
            case 'Add':case 'op_Addition':return sum(a,b);
            case 'Subtract':case 'op_Subtraction':return sum(a,negate(b));
            case 'Multiply':case 'op_Multiply':return pack(mul(a.d,b.d),a.s+b.s,a.neg!==b.neg);
            case 'Divide':case 'op_Division':return divide(a,b);
            case 'Remainder':case 'op_Modulus':{
                const [l,r,s]=pair(a,b);
                if(cmp(l,r)<0)return a;
                return raw(quotient(l,r)[1],s,a.neg);
            }
            case 'Abs':return raw(a.d,a.s,false);
            case 'Sign':return a.d==='0'?0:a.neg?-1:1;
            case 'Floor':return round(a,0,a.neg?3:2);
            case 'Ceiling':return round(a,0,a.neg?2:3);
            case 'Truncate':return round(a,0,2);
            case 'Round':{
                const mode=signature?.endsWith('System.MidpointRounding')?args[args.length-1]:0;
                if(mode!==0&&mode!==1)fail('Invalid Decimal midpoint mode','ArgumentException');
                return round(a,args.length===2&&signature?.endsWith('System.MidpointRounding')?0:b,mode);
            }
        }
        if(name.startsWith('To'))return cast(a,result);
        fail('Unsupported Decimal operation '+name,'NotSupportedException');
    }
    function store(value,bytes){
        const parts=bits(value);
        for(let i=0;i<16;i++)bytes[i]=(parts[i>>>2]>>>(i%4*8))&255;
    }
    return {call,constant,format,compare,store,valueKey};
}
