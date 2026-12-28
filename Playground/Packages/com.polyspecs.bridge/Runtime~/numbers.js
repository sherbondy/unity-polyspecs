// Format providers and checked conversions for compiled CLR calls.
// Work with decimal strings until the destination type is known. In
// particular, parsing Int64 or Decimal must never go through a JS double.
function polyNumbers(S){
    const math=S.i64,decimal=S.decimal,sys='System.',prefix=sys+'Globalization.';
    const infoType=prefix+'NumberFormatInfo',cultureType=prefix+'CultureInfo';
    const raise=(kind,reason)=>{throw S.exception(reason,sys+kind)};
    const invalid=()=>raise('FormatException','Input string was not in a correct format');
    const cast=()=>raise('InvalidCastException','Invalid numeric conversion');
    const overflow=()=>raise('OverflowException','Numeric value is out of range');
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const widths={Byte:8,SByte:8,UInt16:16,Int16:16,UInt32:32,Int32:32,UInt64:64,Int64:64};
    const has=t=>typeof t==='string'&&t.startsWith(sys)&&(/^(Single|Double|Decimal)$/.test(t.slice(7))||own(widths,t.slice(7)));
    const unsigned=k=>k==='Byte'||k[0]==='U';
    const defaults={
        PositiveSign:'+',NegativeSign:'-',NumberDecimalDigits:2,NumberDecimalSeparator:'.',NumberGroupSeparator:',',
        NumberGroupSizes:[3],NumberNegativePattern:1,NaNSymbol:'NaN',PositiveInfinitySymbol:'Infinity',NegativeInfinitySymbol:'-Infinity',
        CurrencySymbol:'¤',CurrencyGroupSizes:[3],CurrencyGroupSeparator:',',CurrencyDecimalSeparator:'.',
        CurrencyDecimalDigits:2,CurrencyNegativePattern:0,CurrencyPositivePattern:0,
        PercentGroupSizes:[3],PercentGroupSeparator:',',PercentDecimalSeparator:'.',PercentDecimalDigits:2,
        PercentSymbol:'%',PerMilleSymbol:'‰',PercentPositivePattern:0,PercentNegativePattern:0,
        NativeDigits:Array.from('0123456789'),DigitSubstitution:1
    };
    const max={CurrencyPositivePattern:3,CurrencyNegativePattern:15,NumberNegativePattern:4,PercentPositivePattern:3,
        PercentNegativePattern:11,DigitSubstitution:2,CurrencyDecimalDigits:99,PercentDecimalDigits:99,NumberDecimalDigits:99};
    const make=(data,readOnly=false)=>({$type:infoType,data:{...defaults,...data},readOnly});
    function cultureFormat(x){
        const c=x.culture;
        if(!x.$numbers)x.$numbers=make(c.numbers||{NumberDecimalSeparator:c.decimal||'.'},x.readOnly);
        if(!x.readOnly)c.numbers=x.$numbers.data;
        return x.$numbers;
    }
    const locked=()=>raise('InvalidOperationException','Number format is read-only');
    function setCultureFormat(x,format){
        if(x.readOnly)locked();
        if(format?.$type!==infoType)raise('ArgumentNullException','Expected NumberFormatInfo');
        x.$numbers=format;x.culture.numbers=format.data;
    }
    function resolve(p){
        if(p?.$type===infoType)return p;
        return cultureFormat(p?.culture?p:S.civil.call(cultureType,'get_CurrentCulture',null,[]));
    }
    function info(name,x,[a]){
        switch(name){
            case '.ctor':return make();
            case 'get_CurrentInfo':return resolve();
            case 'get_InvariantInfo':return resolve(S.civil.call(cultureType,'get_InvariantCulture',null,[]));
            case 'GetInstance':return resolve(a);
            case 'ReadOnly':
                if(!a)raise('ArgumentNullException','Expected NumberFormatInfo');
                return a.readOnly?a:make(a.data,true);
            case 'get_IsReadOnly':return +x.readOnly;
            case 'GetFormat':return a===infoType?x:null;
            case 'Clone':return make(x.data);
        }
        const k=name.slice(4);
        if(!own(defaults,k))raise('NotSupportedException','Unknown number format member '+name);
        if(name.startsWith('get_')){
            const value=x.data[k];
            return Array.isArray(value)?value.slice():value;
        }
        if(x.readOnly)locked();
        if(a==null)raise('ArgumentNullException','Null format setting');
        if(own(max,k)&&(!Number.isInteger(a)||a<0||a>max[k]))raise('ArgumentOutOfRangeException','Invalid '+k);
        if(k.endsWith('GroupSizes')&&a.some((n,i)=>n>9||n<(i===a.length-1?0:1)))
            raise('ArgumentException','Invalid group sizes');
        if(k.endsWith('DecimalSeparator')&&!a.length)raise('ArgumentException','Empty decimal separator');
        if(k==='NativeDigits'&&(a.length!==10||a.some((v,i)=>{
            if(!v||Array.from(v).length!==1)return true;
            const n=v.codePointAt(0);
            if(n>=0xe000&&n<=0xf8ff||n>=0xf0000&&n<=0xffffd||n>=0x100000&&n<=0x10fffd)return false;
            return (S.doc.charNumbers?.[n]??(n>=48&&n<=57?n-48:-1))!==i;
        })))raise('ArgumentException','Expected ten native digit strings');
        x.data[k]=Array.isArray(a)?a.slice():a;
    }

    function chars(v){
        if(!v?.$type?.includes('Span'))return v;
        let s='';
        for(let i=0;i<v.length;i++){
            const c=v.values[v.first+i];s+=typeof c==='string'?c:String.fromCharCode(c);
        }
        return s;
    }
    const trim=s=>s.replace(/^0+(?=\d)/,'');
    function digits(k,text,base=10,neg=false){
        const bits=widths[k],u=unsigned(k);
        if(!text)invalid();
        text=trim(text);
        if(base===10){
            if(!/^[0-9]+$/.test(text))invalid();
            if(neg&&u&&text!=='0')overflow();
            const cap=bits===64?(u?'18446744073709551615':neg?'9223372036854775808':'9223372036854775807'):
                String(2**(bits-(u?0:1))-(u||!neg?1:0));
            if(text.length>cap.length||text.length===cap.length&&text>cap)overflow();
        }else{
            const pattern=base===16?/^[0-9a-f]+$/i:base===8?/^[0-7]+$/:/^[01]+$/;
            if(!pattern.test(text))invalid();
            const n=bits/Math.log2(base);
            if(text.length>Math.ceil(n)||text.length===Math.ceil(n)&&n%1&&Number(text[0])>=2**(bits%3))overflow();
        }
        if(bits===64){
            let acc=0;
            for(const c of text)acc=math.op('add',math.op('mul',acc,base),parseInt(c,base));
            return neg?math.neg(acc):acc;
        }
        const n=parseInt(text,base);
        return base!==10&&!u?n<<(32-bits)>>(32-bits):neg?-n:n;
    }
    // Strip only the tokens enabled by NumberStyles. Replace grouping in
    // the integer part before the decimal separator to handle "1.234,5".
    function lex(input,style,f,real){
        let s=input.replace(/\0+$/,'');
        const left=()=>{if(style&1)s=s.trimStart()};
        const right=()=>{if(style&2)s=s.trimEnd()};
        left();right();
        if(real){
            if(s===f.NaNSymbol)return {special:NaN};
            if(s===f.PositiveInfinitySymbol)return {special:Infinity};
            if(s===f.NegativeInfinitySymbol)return {special:-Infinity};
        }
        let currency=false,negative=false,sign=false;
        function currencySymbol(){
            if(!(style&256)||!f.CurrencySymbol||currency)return;
            if(s.startsWith(f.CurrencySymbol)){s=s.slice(f.CurrencySymbol.length);left();currency=true}
            else if(s.endsWith(f.CurrencySymbol)){s=s.slice(0,-f.CurrencySymbol.length);right();currency=true}
        }
        currencySymbol();
        if((style&16)&&s.startsWith('(')&&s.endsWith(')')){sign=negative=true;s=s.slice(1,-1);right()}
        currencySymbol();
        for(const token of [f.PositiveSign,f.NegativeSign]){
            if(!token||sign)continue;
            if((style&4)&&s.startsWith(token)){
                s=s.slice(token.length);sign=true;
                if(currency||f.NumberNegativePattern===2)left();
            }else if((style&8)&&s.endsWith(token)){s=s.slice(0,-token.length);sign=true;right()}
            if(sign)negative=token===f.NegativeSign;
        }
        currencySymbol();
        let exponent=0;
        if(style&128){
            const index=s.search(/[eE]/);
            if(index>=0){
                let suffix=s.slice(index+1);s=s.slice(0,index);
                let direction=1;
                if(f.NegativeSign&&suffix.startsWith(f.NegativeSign)){direction=-1;suffix=suffix.slice(f.NegativeSign.length)}
                else if(f.PositiveSign&&suffix.startsWith(f.PositiveSign))suffix=suffix.slice(f.PositiveSign.length);
                if(!/^\d+$/.test(suffix))invalid();
                exponent=direction*Math.min(1000000,Number(suffix));
            }
        }
        const kind=currency?'Currency':'Number',sep=f[kind+'DecimalSeparator'],group=f[kind+'GroupSeparator'];
        const parts=style&32?s.split(sep):[s];
        if(parts.length>2)invalid();
        let [whole,fract='']=parts;
        if(style&64&&group&&/^\d/.test(whole)){
            whole=whole.split(group).join('');
            if(group==='\xa0')whole=whole.split(' ').join('');
        }
        if(!/^\d+$/.test(whole+fract))invalid();
        return {negative,whole,fract,exponent};
    }
    function parse(k,input,flags,provider){
        const integer=own(widths,k),real=!integer&&k!=='Decimal';
        const style=flags??(integer?7:real?231:111);
        if(style&~1023||style&512&&(!integer||style&~515))raise('ArgumentException','Invalid number style');
        if(input==null)raise('ArgumentNullException','Expected numeric text');
        if(style&512){
            if(style&1)input=input.trimStart();
            if(style&2)input=input.trimEnd();
            return digits(k,input,16);
        }
        const tokens=lex(input,style,resolve(provider).data,real);
        if(own(tokens,'special'))return tokens.special;
        const {negative,whole,fract,exponent}=tokens;
        if(integer){
            const d=trim(whole+fract),e=exponent-fract.length;
            if(d==='0')return 0;
            if(e<0&&(d.length+e<1||/[^0]/.test(d.slice(e)))||e+d.length>20)overflow();
            return digits(k,e>=0?d+'0'.repeat(e):d.slice(0,e),10,negative);
        }
        const canonical=(negative?'-':'')+(whole||'0')+'.'+fract+'e'+exponent;
        if(k==='Decimal')return decimal.call('Parse',null,[canonical,167]);
        const n=k==='Single'?Math.fround(Number(canonical)):Number(canonical);
        if(!Number.isFinite(n))overflow();
        return n;
    }

    // Canonical magnitude uses significant digits and a signed decimal
    // point. Group separators and signs are applied after rounding.
    function magnitude(k,x,precision){
        if(k==='Decimal')return {d:x.d,point:x.d.length-x.s,neg:!!x.neg};
        if(own(widths,k)){
            let d=widths[k]===64?math.string(x,unsigned(k)):String(k==='UInt32'?x>>>0:x);
            const neg=d.startsWith('-');if(neg)d=d.slice(1);
            return {d,point:d.length,neg};
        }
        if(k==='Single')x=Math.fround(x);
        if(!x)return {d:'0',point:1,neg:false};
        const [v,p]=Math.abs(x).toExponential(precision-1).split('e');
        return {d:v.replace('.','').replace(/0+$/,''),point:Number(p)+1,neg:x<0};
    }
    function bump(d){
        let i=d.length;
        while(i&&d[i-1]==='9')i--;
        return (i?d.slice(0,i-1)+String(Number(d[i-1])+1):'1')+'0'.repeat(d.length-i);
    }
    function round(m,count){
        let {d,point,neg}=m;
        if(count>=d.length)return m;
        if(count<0||count===0&&d[0]<'5')return {d:'0',point:1,neg:false};
        const high=d[count]>='5';
        d=d.slice(0,count);
        if(high)d=bump(d);
        if(d.length>count)point++;
        return {d:d.replace(/0+$/,'')||'0',point,neg};
    }
    function groups(s,sizes,sep){
        let i=0,result='';
        while(sizes[i]&&s.length>sizes[i]){
            const n=sizes[i];
            result=sep+s.slice(-n)+result;
            s=s.slice(0,-n);
            if(i+1<sizes.length)i++;
        }
        return s+result;
    }
    function plain({d,point}){
        if(point<=0)return ['0','0'.repeat(-point)+d];
        return [d.slice(0,point).padEnd(point,'0'),d.slice(point)];
    }
    const negativePatterns=['(n)','-n','- n','n-','n -'];
    const currencyPatterns=[['$n','n$','$ n','n $'],['($n)','-$n','$-n','$n-','(n$)','-n$','n-$','n$-','-n $','-$ n','n $-','$ n-','$ -n','n- $','($ n)','(n $)']];
    const percentPatterns=[['n %','n%','%n','% n'],['-n %','-n%','-%n','%-n','%n-','n-%','n%-','-% n','n %-','% n-','% -n','n- %']];
    function negative(m){return m.neg&&m.d!=='0'}
    function exponent(e,upper,minimum,f,plus=true){
        return (upper?'E':'e')+(e<0?f.NegativeSign:plus?f.PositiveSign:'')+String(Math.abs(e)).padStart(minimum,'0');
    }
    function fixed(m,kind,places,group,f){
        const [head,frac]=plain(m);
        const a=group?groups(head,f[kind+'GroupSizes'],f[kind+'GroupSeparator']):head;
        return a+(places?f[kind+'DecimalSeparator']+frac.slice(0,places).padEnd(places,'0'):'');
    }
    function custom(m,style,f){
        const sections=[[]];
        let quote='';
        for(let i=0;i<style.length;i++){
            const c=style[i];
            if(quote&&c===quote){quote='';continue}
            if(!quote&&(c==="'"||c==='"')){quote=c;continue}
            if(!quote&&c===';'&&sections.length<3){sections.push([]);continue}
            const literal=!!quote||c==='\\';
            sections[sections.length-1].push(literal?{raw:quote?c:style[++i]||''}:c);
        }
        function draw(index){
            const hasSection=sections[index]?.length>0;
            const tokens=(hasSection?sections[index]:sections[0]).slice();
            let left=0,right=0,minLeft=0,minRight=0,decimalAt=-1,scaling=0,exp=null;
            let last=-1,first=-1,shift=0;
            for(let i=0;i<tokens.length;i++){
                const c=tokens[i];
                if(c==='%'||c==='‰'){shift+=c==='%'?2:3;continue}
                if(c==='.'&&decimalAt<0){decimalAt=i;continue}
                if((c==='E'||c==='e')&&!exp){
                    let j=i+1;
                    if(tokens[j]==='+'||tokens[j]==='-')j++;
                    const start=j;while(tokens[j]==='0')j++;
                    if(j>start){
                        exp={upper:c==='E',plus:tokens[i+1]==='+',width:j-start};
                        tokens.splice(i,j-i,exp);continue;
                    }
                }
                if(c!=='0'&&c!=='#')continue;
                if(decimalAt<0){
                    left++;if(c==='0'&&!minLeft)minLeft=left;
                    last=i;if(first<0)first=i;
                }else{right++;if(c==='0')minRight=right}
            }
            while(last>=0&&tokens[last+1+scaling]===',')scaling++;
            const grouped=last>=0&&tokens.slice(0,last).includes(',');
            const p=m.d==='0'?1:m.point+shift-3*scaling;
            const r=round({...m,point:p},exp?left+right:p+right);
            if(m.d!=='0'&&r.d==='0'&&index!==2)return draw(2);
            const e=r.d==='0'?0:r.point-left;
            let [head,frac]=plain(exp?{...r,point:left}:r);
            if(head==='0'&&!minLeft)head='';
            if(minLeft)head=head.padStart(left-minLeft+1,'0');
            frac=frac.slice(0,right).replace(/0+$/,'').padEnd(minRight,'0');
            if(grouped)head=groups(head,f.NumberGroupSizes,f.NumberGroupSeparator);
            let result=negative(r)&&index===1&&!hasSection?f.NegativeSign:'',j=0,l=0,before=true;
            for(const c of tokens){
                if(c===exp)result+=exponent(e,c.upper,c.width,f,c.plus);
                else if(typeof c==='object')result+=c.raw;
                else if(c==='.') {
                    if(before&&first<0)result+=head;
                    if(before&&frac)result+=f.NumberDecimalSeparator;
                    before=false;
                }else if(c==='0'||c==='#'){
                    if(before){
                        const at=head.length-left+j++;
                        if(j===1&&at>=0)result+=head.slice(0,at+1);
                        else if(at>=0)result+=head[at];
                    }else result+=frac[l++]||'';
                }else if(c===',')continue;
                else result+=c==='%'?f.PercentSymbol:c==='‰'?f.PerMilleSymbol:c;
            }
            return result;
        }
        return draw(m.d==='0'?2:negative(m)?1:0);
    }
    function format(type,x,style,provider){
        style=chars(style)||'G';
        if(typeof style!=='string'||style.length>65536)invalid();
        const k=type.slice(7),f=resolve(provider).data;
        const integer=own(widths,k),real=!integer&&k!=='Decimal';
        if(real&&!Number.isFinite(x))return Number.isNaN(x)?f.NaNSymbol:x>0?f.PositiveInfinitySymbol:f.NegativeInfinitySymbol;
        const match=/^([a-z])(\d{0,2})$/i.exec(style);
        const code=match?.[1]?.toUpperCase(),n=match?.[2]?Number(match[2]):null,upper=style[0]===code;
        const precision=k==='Single'?7:15;
        let count=precision;
        if(real&&code==='R'){
            const value=Number(x.toPrecision(precision));
            if((k==='Single'?Math.fround(value):value)!==x)count+=2;
        }else if(real&&(code==='G'&&n>precision||code==='E'&&n>=precision))count+=2;
        let m=magnitude(k,x,count);
        if(!match)return custom(m,style,f);
        if(code==='X'){
            if(!integer)invalid();
            const bits=widths[k];
            if(bits===64)return math.string(x,unsigned(k),style);
            const d=(bits===32?x>>>0:x&(1<<bits)-1).toString(16).padStart(n||0,'0');
            return upper?d.toUpperCase():d;
        }
        if(code==='D'){
            if(!integer)invalid();
            return (negative(m)?f.NegativeSign:'')+m.d.padStart(n||0,'0');
        }
        if(code==='R'&&!real)invalid();
        if(code==='G'||code==='R'||code==='E'){
            if(k==='Decimal'&&code==='G'&&!n)
                return (negative(m)?f.NegativeSign:'')+fixed(m,'Number',x.s,false,f);
            const digits=code==='E'?(n??6)+1:code==='R'?count:n||(real?count:m.d.length);
            m=round(m,digits);
            const sign=negative(m)?f.NegativeSign:'';
            if(code==='E'||m.point>digits||m.point<=-4){
                const tail=code==='E'?m.d.slice(1).padEnd(digits-1,'0'):m.d.slice(1).replace(/0+$/,'');
                return sign+m.d[0]+(tail?f.NumberDecimalSeparator+tail:'')+
                    exponent(m.point-1,upper,code==='E'?3:2,f);
            }
            const [head,fraction]=plain(m),tail=fraction.replace(/0+$/,'');
            return sign+head+(tail?f.NumberDecimalSeparator+tail:'');
        }
        if(!'FCPN'.includes(code))invalid();
        const kind=code==='C'?'Currency':code==='P'?'Percent':'Number';
        if(code==='P'&&m.d!=='0')m.point+=2;
        const places=n??f[kind+'DecimalDigits'];
        m=round(m,m.point+places);
        const neg=negative(m),body=fixed(m,kind,places,code!=='F',f);
        const pattern=code==='F'?neg?'-n':'n':code==='N'?neg?negativePatterns[f.NumberNegativePattern]:'n':
            (code==='P'?percentPatterns:currencyPatterns)[+neg][f[kind+(neg?'Negative':'Positive')+'Pattern']];
        return pattern.replace(/[-$%n]/g,c=>c==='n'?body:c==='-'?f.NegativeSign:c==='%'?f.PercentSymbol:f.CurrencySymbol);
    }

    function call(type,name,x,args,signature){
        const k=type.slice(7),[a,b,c,d]=args;
        if(name==='ToString')return format(type,x,typeof a==='string'?a:null,b||a);
        if(name==='TryFormat'){
            const text=format(type,x,chars(c),d);
            const fits=text.length<=a.length;
            S.write(b,fits?text.length:0);
            if(fits)for(let i=0;i<text.length;i++)a.values[a.first+i]=text.charCodeAt(i);
            return +fits;
        }
        const attempt=name==='TryParse',out=attempt?args[args.length-1]:null;
        let value;
        try{value=parse(k,chars(a),typeof b==='number'?b:undefined,typeof b==='number'?c:b)}
        catch(e){
            if(!attempt||!['System.FormatException','System.OverflowException','System.ArgumentNullException'].includes(e.$type))throw e;
            S.write(out,k==='Decimal'?decimal.constant('Zero'):0);return 0;
        }
        if(!attempt)return value;
        S.write(out,value);return 1;
    }
    const codeNames=['Empty','Object','DBNull','Boolean','Char','SByte','Byte','Int16','UInt16','Int32','UInt32',
        'Int64','UInt64','Single','Double','Decimal','DateTime',null,'String'];
    function radix(base){
        if(![2,8,10,16].includes(base))raise('ArgumentException','Base must be 2, 8, 10 or 16');
    }
    function toBase(k,x,base){
        radix(base);
        if(base===10)return widths[k]===64?math.string(x,unsigned(k)):String(x);
        if(widths[k]!==64)return (widths[k]===32?x>>>0:x&(1<<widths[k])-1).toString(base);
        let result='';
        do{
            result=math.op('rem.un',x,base).toString(base)+result;
            x=math.op('div.un',x,base);
        }while(x);
        return result;
    }
    function fromBase(k,x,base){
        radix(base);
        if(x==null)return 0;
        if(!x.length)raise('ArgumentOutOfRangeException','Value cannot be empty');
        const minus=x.startsWith('-');
        if(minus&&base!==10)raise('ArgumentException','Minus sign requires base ten');
        if(minus||x.startsWith('+'))x=x.slice(1);
        if(base===16)x=x.replace(/^0x/i,'');
        return digits(k,x,base,minus);
    }
    function integer(k,x,from){
        if(from==='Decimal'){
            const rounded=decimal.call('Round',null,[x]);
            return decimal.call('To'+k,null,[rounded],sys+k);
        }
        if(from==='Single'||from==='Double'){
            if(!Number.isFinite(x))overflow();
            const floor=Math.floor(x),fraction=x-floor;
            x=fraction<.5||fraction===.5&&floor%2===0?floor:floor+1;
        }
        if(widths[from]===64){
            const s=math.string(x,unsigned(from));
            return digits(k,s[0]==='-'?s.slice(1):s,10,s[0]==='-');
        }
        if(from==='UInt32')x>>>=0;
        const bits=widths[k];
        if(unsigned(k)?x<0||x>=2**bits:x< -(2**(bits-1))||x>=2**(bits-1))overflow();
        return bits===64?math.from(x):Number(x);
    }
    function convert(name,args,param,signature){
        let [a,b,c]=args;
        const fallback=name==='DefaultToType',change=fallback||name==='ChangeType';
        const original=a,object=param==='System.Object',types=S.doc.types||{};
        const source=object?S.boxes.name(a):param;
        const storage=types.$enumStorage&&own(types.$enumStorage,source)?types.$enumStorage[source]:null;
        const slots=object&&a!=null?types.$convertSlots:null;
        const hasSlot=member=>slots?.[member]!=null&&S.overridden(slots[member],original);
        const invoke=(member,...args)=>S.run(S.method(slots[member],original),[S.receiver(original),...args]);
        let from=(storage||source).startsWith(sys)?(storage||source).slice(sys.length):'';
        if(a?.$box)a=a.value;
        if(name==='GetTypeCode'||name==='IsDBNull'){
            const code=a==null?0:hasSlot('GetTypeCode')?invoke('GetTypeCode'):Math.max(1,codeNames.indexOf(from));
            return name==='IsDBNull'?+(code===2):code;
        }
        const byCode=change&&typeof b==='number';
        if(change&&b==null)raise('ArgumentNullException','Missing conversion type');
        if(change&&!byCode)b=S.boxes.typeKey(b);
        const k=change?byCode?codeNames[b]:b.startsWith?.(sys)?b.slice(sys.length):'':name.slice(2);
        if(change){
            if(a==null){
                if(byCode?['Empty','Object','String'].includes(k):
                    !types.$typeFacts?.[b]?.IsValueType&&(!codeNames.includes(k)||['Object','String','DBNull'].includes(k)))return null;
                cast();
            }
            // DefaultToType runs *inside* IConvertible.ToType, including
            // core library implementations. Re-entering ToType recurses.
            if(fallback&&b===source)return original;
            const convertible=hasSlot('GetTypeCode')||codeNames.includes(from)&&from!=='Object';
            if(!convertible){
                if(!byCode&&b===source)return original;
                cast();
            }
            if(byCode&&!k)raise('ArgumentException','Unknown TypeCode');
            if(k==='Object')return original;
            const provider=args.length===2?S.civil.call(cultureType,'get_CurrentCulture',null,[]):c;
            if(!codeNames.includes(k)||k==='DBNull'||k==='Empty'){
                if(!byCode){
                    if(!fallback&&hasSlot('ToType'))return invoke('ToType',S.boxes.typeObject(b),provider);
                    if(b===source||storage&&b==='System.Enum')return original;
                }
                cast();
            }
            // A typed conversion returns a fresh box even for an exact type
            // match. An enum converted to its storage type loses its enum tag.
            const dest=convert('To'+k,[original,provider],sys+'Object','System.Object|System.IFormatProvider');
            return k==='String'?dest:S.boxes.wrap(sys+k,dest);
        }
        if(hasSlot(name))return invoke(name,b??null);
        if(signature?.split('|')[1]==='System.Int32'&&typeof b==='number'){
            if(k==='String')return toBase(from,a,b);
            if(from==='String')return fromBase(k,a,b);
        }
        if(k==='String'){
            if(param==='System.String')return a;
            if(a==null)return '';
            if(hasSlot('Format'))return invoke('Format',null,b??null);
            if(storage)return S.enumName(source,a);
            if(from==='DBNull')return '';
            if(from==='Char')return String.fromCharCode(a);
            if(from==='Boolean')return a?'True':'False';
            if(from==='String')return a;
            if(from==='DateTime')return S.civil.format(a,null,b);
            if(has(sys+from))return format(sys+from,a,null,b);
            return S.call('System.Object','ToString',original,[]);
        }
        if(a==null){
            if(k==='Char'&&from==='String')raise('ArgumentNullException','Null character input');
            return k==='Decimal'?decimal.constant('Zero'):k==='DateTime'?S.civil.constant('System.DateTime','MinValue'):0;
        }
        if(from===k)return from==='UInt32'?a>>>0:a;
        if(from==='String'){
            if(k==='DateTime')return S.civil.call('System.DateTime','Parse',null,[a,b]);
            if(k==='Boolean'){
                const word=a.trim().toLowerCase();
                if(word==='true')return 1;
                if(word==='false')return 0;
                invalid();
            }
            if(k==='Char'){if(a.length!==1)invalid();return a.charCodeAt(0)}
            return parse(k,a,undefined,b);
        }
        if(k==='DateTime'||from==='DateTime'||from==='DBNull'||from==='Object'||!codeNames.includes(from))cast();
        if(k==='Char'){
            if(!own(widths,from))cast();
            return integer('UInt16',a,from);
        }
        if(k==='Boolean'){
            if(from==='Char')cast();
            return from==='Decimal'?+(a.d!=='0'):+!!a;
        }
        if(from==='Boolean'){a=+!!a;from='Int32'}
        if(own(widths,k))return integer(k,a,from);
        if(from==='Char')cast();
        if(k==='Decimal')return decimal.call('.ctor',null,[a],'System.Decimal',sys+from);
        if(from==='Decimal')return decimal.call('To'+k,null,[a],sys+k);
        const n=widths[from]===64?math.value(a,unsigned(from)):from==='UInt32'?a>>>0:a;
        return k==='Single'?Math.fround(n):n;
    }
    return {call,parse,format,has,info,cultureFormat,setCultureFormat,convert};
}
