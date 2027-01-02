// Managed strings and mutable builders share UTF-16 indexing. A CLR char
// travels as an unsigned code unit, including either half of a surrogate.
function polyTextOps(S,format,fmt){
    const fail=(reason,type='System.ArgumentOutOfRangeException')=>{throw S.exception(reason,type)};
    const chr=n=>String.fromCharCode(n);
    const builder='System.Text.StringBuilder';
    const range=(n,start,count)=>{
        if(!Number.isInteger(start)||!Number.isInteger(count)||start<0||count<0||start>n-count)fail('Invalid string range');
    };
    const part=(s,i=0,n=s.length-i)=>{range(s.length,i,n);return s.slice(i,i+n)};
    const toChars=s=>{
        const out=new Array(s.length);
        for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);
        return out;
    };
    function fromChars(items,start=0,n=items?.length-start){
        if(items==null)return '';
        let result='';
        if(items.$type?.includes('Span')){
            start+=items.first;
            items=items.values||[];
        }
        range(items.length,start,n);
        for(let i=start;i<start+n;i+=2048)result+=String.fromCharCode(...items.slice(i,Math.min(i+2048,start+n)));
        return result;
    }
    function display(value,type){
        if(type==='System.Char')return chr(value);
        if(type==='System.Boolean')return value?'True':'False';
        if(type==='System.Char[]'||type?.includes('Span'))return fromChars(value);
        if(value?.$type===builder)return value.text;
        return format(value);
    }
    function copyTo(s,from,dest,to,count){
        if(dest?.$type?.includes('Span')){range(dest.length,to,count);to+=dest.first;dest=dest.values}
        range(s.length,from,count);range(dest.length,to,count);
        for(let i=0;i<count;i++)dest[to+i]=s.charCodeAt(from+i);
    }
    const fold=(value,mode)=>mode===1||mode===3||mode===5?value?.toUpperCase():value;
    let interned;
    function delta(a,b,full=false){
        if(a===b)return 0;
        if(a==null)return -1;
        if(b==null)return 1;
        const n=Math.min(a.length,b.length);
        for(let i=0;i<n;i++){
            const d=a.charCodeAt(i)-b.charCodeAt(i);
            if(d)return d;
        }
        // The full-string overload compares the first code unit, then
        // pairs of code units including the terminator on an odd tail.
        // The indexed overload only compares the specified subranges.
        if(full&&(!n||n&1)){
            const d=(a.charCodeAt(n)|0)-(b.charCodeAt(n)|0);
            if(d)return d;
        }
        return a.length-b.length;
    }
    function compare(a,b,mode){
        if(a===b)return 0;
        if(a==null)return -1;
        if(b==null)return 1;
        a=fold(a,mode);b=fold(b,mode);return a<b?-1:a>b?1:0;
    }
    function replace(s,from,to,mode=0,start=0,length=s.length-start){
        if(!from)fail('The old string must not be empty','System.ArgumentException');
        const region=part(s,start,length),a=fold(region,mode),b=fold(from,mode);
        let out='',pos=0,next;
        while((next=a.indexOf(b,pos))>=0){
            out+=region.slice(pos,next)+(to??'');pos=next+from.length;
        }
        return s.slice(0,start)+out+region.slice(pos)+s.slice(start+length);
    }
    function write(x,s){
        if(s.length>x.maxCapacity)fail('StringBuilder exceeds maximum capacity');
        if(s.length>x.capacity)x.capacity=Math.min(x.maxCapacity,Math.max(x.capacity*2,s.length));
        x.text=s;return x;
    }
    function build(name,x,args,param,sig,element){
        const [a,b,c,d]=args,s=x?.text;
        switch(name){
            case '.ctor':{
                const withText=param==='System.String'||typeof a==='string'||a===null;
                const text=args.length===4?part(a??'',b,c):withText?a??'':'';
                const capacity=(args.length===4?d:withText?b:a)??16,max=withText?2147483647:b??2147483647;
                if(capacity<0||capacity>max||max<1)fail('Invalid StringBuilder capacity');
                return {$type:builder,text,capacity:Math.max(text.length,capacity||Math.min(16,max)),maxCapacity:max};
            }
            case 'get_Length':return s.length;
            case 'get_MaxCapacity':return x.maxCapacity;
            case 'get_Capacity':return x.capacity;
            case 'set_Capacity':if(a<s.length||a>x.maxCapacity)fail('Invalid StringBuilder capacity');x.capacity=a;return;
            case 'EnsureCapacity':
                if(a<0||a>x.maxCapacity)fail('Invalid StringBuilder capacity');
                if(a>x.capacity)x.capacity=Math.min(x.maxCapacity,Math.max(a,x.capacity*2));
                return x.capacity;
            case 'set_Length':
                if(a<0||a>x.maxCapacity)fail('Invalid StringBuilder length');
                write(x,a<=s.length?s.slice(0,a):s.padEnd(a,'\x00'));return;
            case 'get_Chars':range(s.length,a,1);return s.charCodeAt(a);
            case 'set_Chars':range(s.length,a,1);write(x,s.slice(0,a)+chr(b)+s.slice(a+1));return;
            case 'ToString':return part(s,a,b);
            case 'Clear':x.text='';return x;
            case 'Equals':return +(a?.$type===builder?s===a.text&&x.capacity===a.capacity&&x.maxCapacity===a.maxCapacity:s===fromChars(a));
            case 'AppendLine':return write(x,s+(a??'')+'\n');
            case 'Append':{
                if(args.length===2&&param==='System.Char'){
                    if(b<0||b>x.maxCapacity-s.length)fail('Invalid repeat count');
                    return write(x,s+chr(a).repeat(b));
                }
                const text=display(a,param);
                return write(x,s+(args.length===3?part(text,b,c):text));
            }
            case 'AppendFormat':return write(x,s+composite(args,sig));
            case 'AppendJoin':return write(x,s+join(args,sig,element));
            case 'Insert':{
                range(s.length,a,0);
                let text=display(b,sig[1]);
                if(args.length===4)text=part(text,c,d);
                else if(args.length===3){
                    if(c<0||c*text.length>x.maxCapacity-s.length)fail('Invalid repeat count');
                    text=text.repeat(c);
                }
                return write(x,s.slice(0,a)+text+s.slice(a));
            }
            case 'CopyTo':return copyTo(s,a,b,args.length===3?0:c,args.length===3?c:d);
            case 'Remove':range(s.length,a,b);return write(x,s.slice(0,a)+s.slice(a+b));
            case 'Replace':return write(x,replace(s,display(a,param),display(b,sig[1]),0,c,d));
        }
        fail('Unsupported StringBuilder operation '+name,'System.NotSupportedException');
    }
    function composite(args,sig){
        const offset=sig[0]==='System.IFormatProvider'?1:0;
        const pattern=args[offset];
        if(typeof pattern!=='string')fail('Expected a format string','System.ArgumentNullException');
        let values=args.slice(offset+1);
        if(values.length===1&&Array.isArray(values[0]))values=values[0];
        const invalid=()=>fail('Invalid composite format string','System.FormatException');
        let out='';
        for(let i=0;i<pattern.length;i++){
            const c=pattern[i];
            if(c!=='{'&&c!=='}'){out+=c;continue}
            if(c===pattern[i+1]){out+=c;i++;continue}
            if(c==='}')invalid();
            const close=pattern.indexOf('}',i+1);
            const item=/^(\d+)\s*(?:,\s*(-?\d+)\s*)?(?::(.*))?$/.exec(pattern.slice(i+1,close));
            if(close<0||!item||+item[1]>=values.length||Math.abs(+item[2])>1000000)invalid();
            const arg=values[+item[1]],provider=offset?args[0]:null;
            const text=arg?.$box&&S.numbers?.has(arg.$type)?S.numbers.format(arg.$type,arg.value,item[3],provider):
                arg?.$box&&S.civil&&arg.$type==='System.DateTime'?S.civil.format(arg.value,item[3],provider):format(arg,item[3]);
            const width=+(item[2]||0);
            out+=width<0?text.padEnd(-width):text.padStart(width);
            i=close;
        }
        return out;
    }
    function join(args,sig,element){
        const [a,b,c,d]=args,separator=display(a,sig[0]);
        if(b==null)fail('Expected values','System.ArgumentNullException');
        const list=Array.isArray(b)?b:S.collections.items(b);
        return part(list,c,d).map(v=>display(v,element)).join(separator);
    }
    function split(s,args,sig){
        const [a,b,c]=args;
        const max=sig[1]==='System.Int32'?b:2147483647;
        if(max<0)fail('Invalid split count');
        if(!max)return [];
        const options=sig[1]==='System.Int32'?c:b;
        const separators=Array.isArray(a)?a.map(v=>typeof v==='number'?chr(v):v).filter(Boolean):a!=null?[display(a,sig[0])]:[];
        const whitespace=a==null||Array.isArray(a)&&a.length===0;
        const remove=!!(options&1),trim=!!(options&2);
        let start=0,i=0;
        const out=[];
        while(i<s.length){
            const separator=whitespace?(/\s/.test(s[i])?s[i]:null):separators.find(item=>item&&s.startsWith(item,i));
            if(!separator){i++;continue}
            let word=s.slice(start,i);
            if(trim)word=word.trim();
            if(word||!remove){
                if(out.length===max-1)break;
                out.push(word);
            }
            i+=separator.length;start=i;
        }
        const tail=trim?s.slice(start).trim():s.slice(start);
        if(tail||!remove)out.push(tail);
        return out;
    }
    function character(name,x,args){
        const [a,b]=args;
        if(name==='ToString')return chr(x??a);
        if(name==='Parse'||name==='TryParse'){
            if(name==='TryParse'){S.write(b,a?.length===1?a.charCodeAt(0):0);return +(a?.length===1)}
            if(a==null)fail('String is required','System.ArgumentNullException');
            if(a.length!==1)fail('Expected one character','System.FormatException');
            return a.charCodeAt(0);
        }
        if(name==='ConvertFromUtf32'){
            if(a<0||a>0x10ffff||a>=0xd800&&a<0xe000)fail('Invalid Unicode scalar');
            return String.fromCodePoint(a);
        }
        if(a==null&&args.length>=2)fail('String is required','System.ArgumentNullException');
        if(name==='ConvertToUtf32'){
            if(typeof a==='string'){
                range(a.length,b,1);const n=a.codePointAt(b);if(n>=0xd800&&n<0xe000)fail('Invalid surrogate pair','System.ArgumentException');return n;
            }
            if(a<0xd800||a>=0xdc00||b<0xdc00||b>=0xe000)fail('Invalid surrogate pair');
            return (a-0xd800)*1024+b-0xdc00+65536;
        }
        if(name==='CompareTo')return x-a;
        if(name==='Equals')return +(x===a);
        if(typeof a==='string')range(a.length,b,1);
        const n=typeof a==='string'?a.charCodeAt(b):a,c=chr(n),doc=S.doc||{};
        const cp=typeof a==='string'?a.codePointAt(b):n;
        const runs=doc.categories;
        // The start of each run occupies the high bits. Categories fit into
        // five bits, including Cn for unassigned code points.
        function category(){
            if(!runs)fail('Missing Unicode data','System.InvalidOperationException');
            let lo=0,hi=runs.length;
            while(lo+1<hi){
                const mid=(lo+hi)>>>1;
                if((runs[mid]>>>5)<=cp)lo=mid;else hi=mid;
            }
            return runs[lo]&31;
        }
        switch(name){
            case 'ToUpper':case 'ToUpperInvariant':return doc.charUpper?.[n]??n;
            case 'ToLower':case 'ToLowerInvariant':return doc.charLower?.[n]??n;
            case 'InternalGetUnicodeCategory':
                if(args[2])S.write(args[2],cp>65535?2:1);
                return category();
            case 'GetUnicodeCategory':return category();
            case 'GetNumericValue':return doc.charNumbers?.[cp]??-1;
            case 'IsWhiteSpace':return +(n>=9&&n<=13||n===133||category()>=11&&category()<=13);
            case 'IsControl':return +(category()===14);
            case 'IsSeparator':return +(category()>=11&&category()<=13);
            case 'IsPunctuation':return +(category()>=18&&category()<=24);
            case 'IsSymbol':return +(category()>=25&&category()<=28);
            case 'IsNumber':return +(category()>=8&&category()<=10);
            case 'IsDigit':return +(category()===8);
            case 'IsUpper':return +(category()===0);
            case 'IsLower':return +(category()===1);
            case 'IsLetter':return +(category()<=4);
            case 'IsLetterOrDigit':return +(category()<=4||category()===8);
            case 'IsHighSurrogate':return +(n>=0xd800&&n<0xdc00);
            case 'IsLowSurrogate':return +(n>=0xdc00&&n<0xe000);
            case 'IsSurrogate':return +(n>=0xd800&&n<0xe000);
            case 'IsSurrogatePair':{
                const next=typeof a==='string'?a.charCodeAt(b+1):b;
                return +(n>=0xd800&&n<0xdc00&&next>=0xdc00&&next<0xe000);
            }
        }
        fail('Unsupported character operation '+name,'System.NotSupportedException');
    }
    function parseNumber(type,name,args){
        const attempt=name==='TryParse',parameters=attempt?args.slice(0,-1):args;
        const unsigned=type==='System.UInt32',integral=type==='System.Int32'||unsigned,logical=type==='System.Boolean';
        const style=typeof parameters[1]==='number'?parameters[1]:integral?7:231;
        const value=args[0];
        let s=value?.$type?.includes('Span')?fromChars(value):value??'';
        if((style&1)||logical)s=s.trimStart();
        if((style&2)||logical)s=s.trimEnd();
        let number=0,valid=false,overflow=false;
        if(logical){valid=/^(true|false)$/i.test(s);number=+(/^true$/i.test(s))}
        else if(integral&&(style&512)){
            valid=/^[0-9a-f]+$/i.test(s);number=parseInt(s,16);overflow=number>4294967295;number=unsigned?number>>>0:number|0;
        }else{
            let sign=1;
            if((style&16)&&s.startsWith('(')&&s.endsWith(')')){sign=-1;s=s.slice(1,-1)}
            if((style&8)&&/[-+]$/.test(s)){if(s.endsWith('-'))sign=-sign;s=s.slice(0,-1)}
            if((style&4)&&/^[+-]/.test(s)){if(s[0]==='-')sign=-sign;s=s.slice(1)}
            if(style&64)s=s.replace(/(\d),(?=\d)/g,'$1');
            valid=/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[Ee][+-]?[0-9]+)?$/.test(s)&&
                ((style&32)!==0||!s.includes('.'))&&((style&128)!==0||!/[Ee]/.test(s));
            number=sign*Number(s);
            if(integral)overflow=number<(unsigned?0:-2147483648)||number>(unsigned?4294967295:2147483647)||!Number.isInteger(number);
            else{
                if(/^(NaN|Infinity)$/.test(s))valid=true;
                if(type==='System.Single')number=Math.fround(number);
            }
        }
        if(attempt){S.write(args[args.length-1],valid&&!overflow?number:0);return +(valid&&!overflow)}
        if(value==null)fail('Expected numeric input','System.ArgumentNullException');
        if(!valid)fail('Invalid number','System.FormatException');
        if(overflow)fail('Numeric overflow','System.OverflowException');
        return number;
    }
    return function(type,name,x,args,param,signature,element){
        const [a,b,c,d,e,f]=args;
        const sig=signature?signature.split('|'):[param];
        if(type===builder||x?.$type===builder)return build(name,x,args,param,sig,element);
        if(type==='System.Char')return character(name,x,args);
        if(name==='TryParse'||name==='Parse')return parseNumber(type,name,args);
        const how=sig[sig.length-1],hasMode=how==='System.StringComparison',mode=hasMode?args[args.length-1]:0;
        switch(name){
            case '.ctor':
                if(param==='System.Char'){if(b<0)fail('Invalid repeat count');return chr(a).repeat(b)}
                return fromChars(a,b,c);
            case 'ToString':return x;
            case 'Concat':{
                if(args.length===1&&param?.startsWith('System.Collections.')){
                    if(a==null)fail('Expected values','System.ArgumentNullException');
                    return S.collections.items(a).map(v=>display(v,element)).join('');
                }
                const values=Array.isArray(a)&&args.length===1?a:args;
                return values.map((value,index)=>display(value,sig[index])).join('');
            }
            case 'Join':return join(args,sig,element);
            case 'Format':return composite(args,sig);
            case 'Split':return split(x,args,sig);
            case 'ToCharArray':return toChars(part(x,a,b));
            case 'CopyTo':return copyTo(x,a,b,c,d);
            case 'Intern':case 'IsInterned':
                if(a==null)fail('String is required','System.ArgumentNullException');
                if(!interned){interned=new Set(S.doc.interned);interned.add('')}
                if(name==='Intern')interned.add(a);
                return interned.has(a)?a:null;
            case 'Copy':return a;
            case 'op_Equality':return +(a===b);
            case 'op_Inequality':return +(a!==b);
            case 'Equals':return +(x==null?compare(a,b,mode)===0:compare(x,a,mode)===0);
            case 'CompareTo':return compare(x,a,0);
            case 'CompareOrdinalHelper':return args.length===2?delta(a,b,true):delta(a.slice(b,b+c),d.slice(e,e+f));
            case 'Compare':case 'CompareOrdinal':{
                if(param==='System.ReadOnlySpan`1'){
                    const length=Math.min(a.length,b.length);
                    for(let i=0;i<length;i++){
                        const delta=a.values[a.first+i]-b.values[b.first+i];
                        if(delta)return delta;
                    }
                    return a.length-b.length;
                }
                if(name==='CompareOrdinal')return args.length===2?delta(a,b,true):delta(a?.slice(b,b+e),c?.slice(d,d+e));
                const m=hasMode?mode:how==='System.Boolean'&&args[args.length-1]?1:0;
                if(args.length>=5)return compare(a?.slice(b,b+e),c?.slice(d,d+e),m);
                return compare(a,b,m);
            }
            case 'IsNullOrEmpty':return +!a;
            case 'IsNullOrWhiteSpace':return +(!a||!a.trim());
            case 'get_Length':return x.length;
            case 'get_Chars':range(x.length,a,1);return x.charCodeAt(a);
            case 'Insert':
                range(x.length,a,0);if(b==null)fail('Missing string','System.ArgumentNullException');
                return x.slice(0,a)+b+x.slice(a);
            case 'Remove':
                if(b==null&&a===x.length)fail('Invalid removal range');
                range(x.length,a,b??x.length-a);return x.slice(0,a)+(b==null?'':x.slice(a+b));
            case 'Replace':return replace(x,a==null?null:display(a,param),display(b,sig[1]),hasMode?mode:c?1:0);
            case 'PadLeft':case 'PadRight':
                if(a<0)fail('Negative width');
                return name==='PadLeft'?x.padStart(a,b==null?' ':chr(b)):x.padEnd(a,b==null?' ':chr(b));
            case 'Trim':case 'TrimStart':case 'TrimEnd':{
                const chars=a==null||Array.isArray(a)&&!a.length?null:new Set(Array.isArray(a)?a:[a]);
                const remove=i=>chars?chars.has(x.charCodeAt(i)):/\s/.test(x[i]);
                let first=0,last=x.length;
                if(name!=='TrimEnd')while(first<last&&remove(first))first++;
                if(name!=='TrimStart')while(last>first&&remove(last-1))last--;
                return x.slice(first,last);
            }
            case 'IndexOfAny':case 'LastIndexOfAny':case 'IndexOf':case 'LastIndexOf':{
                const last=name.startsWith('Last'),any=name.endsWith('Any');
                const n=args.length-(hasMode?1:0);
                let from=n>=2?b:last?x.length-1:0;
                let length=n>=3?c:last?from+1:x.length-from;
                if(a==null)fail('A search value is required','System.ArgumentNullException');
                // Mono's reverse character searches skip range validation
                // only on an empty string. The string overload additionally
                // accepts a start one past the end, even on non-empty text.
                if(last){
                    if(any||param==='System.Char'){
                        if(!x.length)return -1;
                        if(from<0||from>=x.length)fail('Invalid search start');
                    }else{
                        if(!x.length&&(from===-1||from===0))return a.length?-1:0;
                        if(from<0||from>x.length)fail('Invalid search start');
                        if(from===x.length){from--;if(length>0)length--}
                    }
                }
                const start=last?from-length+1:from;
                const value=fold(part(x,start,length),mode);
                if(any){
                    const accept=new Set(a);
                    for(let i=0;i<length;i++){
                        const index=last?length-1-i:i;
                        if(accept.has(value.charCodeAt(index)))return start+index;
                    }
                    return -1;
                }
                const needle=fold(display(a,param),mode);
                if(!needle&&last)return Math.max(0,from);
                const hit=last?value.lastIndexOf(needle):value.indexOf(needle);
                return hit<0?-1:hit+start;
            }
            case 'Contains':case 'StartsWith':case 'EndsWith':{
                if(a==null)fail('A search value is required','System.ArgumentNullException');
                const method=name==='Contains'?'includes':name==='StartsWith'?'startsWith':'endsWith';
                const m=hasMode?mode:sig[1]==='System.Boolean'&&b?1:0;
                return +fold(x,m)[method](fold(display(a,param),m));
            }
            case 'ToUpperInvariant':case 'ToUpper':return x.toUpperCase();
            case 'ToLowerInvariant':case 'ToLower':return x.toLowerCase();
            case 'Substring':return part(x,a,b);
        }
        fail('Unsupported string operation '+name,'System.NotSupportedException');
    };
}
