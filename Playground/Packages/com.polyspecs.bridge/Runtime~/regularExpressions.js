// System.Text.RegularExpressions for the standalone player. Parse CLR
// syntax into a closed tree. Patterns never become executable source.
// The matcher uses explicit retry frames, including capture history, and
// bounds each search even when the caller requested an infinite timeout.
function polyRegularExpressions(S){
    const ns='System.Text.RegularExpressions.',regex=ns+'Regex',timeoutType=ns+'RegexMatchTimeoutException';
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const fail=(msg,type='ArgumentException')=>{throw S.exception(msg,'System.'+type)};
    const required=x=>x==null?fail('Value cannot be null','ArgumentNullException'):x;
    const range=()=>fail('Invalid regular expression range','ArgumentOutOfRangeException');
    const cache=new Map();
    let cacheSize=15;
    const I=1,M=2,N=4,SINGLE=16,X=32,RIGHT=64,ECMA=256,INVARIANT=512;
    const letters={i:I,m:M,n:N,s:SINGLE,x:X};
    const categories='Lu Ll Lt Lm Lo Mn Mc Me Nd Nl No Zs Zl Zp Cc Cf Cs Co Pc Pd Ps Pe Pi Pf Po Sm Sc Sk So Cn'.split(' ');
    const blocks={
        IsBasicLatin:[0,127], 'IsLatin-1Supplement':[128,255], 'IsLatinExtended-A':[256,383],'IsLatinExtended-B':[384,591],
        IsIPAExtensions:[592,687],IsSpacingModifierLetters:[688,767],IsCombiningDiacriticalMarks:[768,879],
        IsGreek:[880,1023],IsGreekandCoptic:[880,1023],IsCyrillic:[1024,1279],IsArmenian:[1328,1423],
        IsHebrew:[1424,1535],IsArabic:[1536,1791],IsSyriac:[1792,1871],IsThaana:[1920,1983],
        IsDevanagari:[2304,2431],IsBengali:[2432,2559],IsGurmukhi:[2560,2687],IsGujarati:[2688,2815],
        IsOriya:[2816,2943],IsTamil:[2944,3071],IsTelugu:[3072,3199],IsKannada:[3200,3327],IsMalayalam:[3328,3455],
        IsSinhala:[3456,3583],IsThai:[3584,3711],IsLao:[3712,3839],IsTibetan:[3840,4095],IsMyanmar:[4096,4255],
        IsGeorgian:[4256,4351],IsHangulJamo:[4352,4607],IsEthiopic:[4608,4991],IsCherokee:[5024,5119],
        IsOgham:[5760,5791],IsRunic:[5792,5887],IsKhmer:[6016,6143],IsMongolian:[6144,6319],
        IsLatinExtendedAdditional:[7680,7935],IsGreekExtended:[7936,8191],IsGeneralPunctuation:[8192,8303],
        IsSuperscriptsandSubscripts:[8304,8351],IsCurrencySymbols:[8352,8399],IsLetterlikeSymbols:[8448,8527],
        IsNumberForms:[8528,8591],IsArrows:[8592,8703],IsMathematicalOperators:[8704,8959],
        IsMiscellaneousTechnical:[8960,9215],IsEnclosedAlphanumerics:[9312,9471],IsBoxDrawing:[9472,9599],
        IsBlockElements:[9600,9631],IsGeometricShapes:[9632,9727],IsMiscellaneousSymbols:[9728,9983],
        IsDingbats:[9984,10175],IsBraillePatterns:[10240,10495],IsCJKSymbolsandPunctuation:[12288,12351],
        IsHiragana:[12352,12447],IsKatakana:[12448,12543],IsBopomofo:[12544,12591],
        IsHangulCompatibilityJamo:[12592,12687],IsCJKUnifiedIdeographsExtensionA:[13312,19903],
        IsCJKUnifiedIdeographs:[19968,40959],IsHangulSyllables:[44032,55203],IsHighSurrogates:[55296,56191],
        IsHighPrivateUseSurrogates:[56192,56319],IsLowSurrogates:[56320,57343],
        IsPrivateUse:[57344,63743],IsPrivateUseArea:[57344,63743],IsCJKCompatibilityIdeographs:[63744,64255],
        IsHalfwidthandFullwidthForms:[65280,65519],IsSpecials:[65520,65535]
    };
    const runs=S.doc.categories;
    function category(n){
        if(n<128){
            if(n>=65&&n<=90)return 0;
            if(n>=97&&n<=122)return 1;
            if(n>=48&&n<=57)return 8;
            if(n===95)return 18;
            if(n<32||n===127)return 14;
            if(n===32)return 11;
        }
        if(!runs)return 24;
        let low=0,high=runs.length;
        while(low+1<high){
            const mid=(low+high)>>>1;
            if((runs[mid]>>>5)<=n)low=mid;else high=mid;
        }
        return runs[low]&31;
    }
    function word(n,ecma,boundary=false){
        if(n<0)return false;
        if(ecma)return n===95||n>=65&&n<=90||n>=97&&n<=122||n>=48&&n<=57||n===304;
        const c=category(n);
        return c<=5||c===8||c===18||boundary&&(n===8204||n===8205);
    }
    const space=(n,ecma)=>n>=9&&n<=13||n===32||!ecma&&(n===133||category(n)>=11&&category(n)<=13);
    const decimal=c=>c>='0'&&c<='9';
    const escapeMap={n:10,r:13,b:8,f:12,t:9,v:11,a:7,e:27};
    const escapeString=s=>required(s).replace(/[\\*+?|{[\]()^$.# \n\r\t\f]/g,c=>'\\'+({'\n':'n','\r':'r','\t':'t','\f':'f'}[c]||c));
    function escaped(s,at,ecma){
        const c=s[at++];
        if(!c)fail('Trailing escape');
        if(own(escapeMap,c))return [escapeMap[c],at];
        if(c==='x'||c==='u'){
            const count=c==='u'?4:2,hex=s.slice(at,at+count);
            if(hex.length!==count||!/^[0-9a-f]+$/i.test(hex))fail('Invalid hexadecimal escape');
            return [parseInt(hex,16),at+count];
        }
        if(c==='c'){
            const code=s[at++]?.toUpperCase().charCodeAt(0);
            if(!(code>=64&&code<=95))fail('Invalid control escape');
            return [code-64,at];
        }
        if(c>='0'&&c<='7'){
            let n=+c;
            for(let i=0;i<2&&s[at]>='0'&&s[at]<='7'&&(!ecma||n<32);i++)n=n*8+Number(s[at++]);
            return [n&255,at];
        }
        if(!ecma&&word(c.charCodeAt(0),false))fail('Unknown escape '+c);
        return [c.charCodeAt(0),at];
    }
    function unescapeString(s){
        required(s);
        let result='';
        for(let i=0;i<s.length;){
            if(s[i]!=='\\'){result+=s[i++];continue}
            if(++i===s.length)break;
            const [code,end]=escaped(s,i,false);
            result+=String.fromCharCode(code);i=end;
        }
        return result;
    }

    function compile(pattern,flags,timeout){
        required(pattern);
        if(flags<0||flags&~895||flags&ECMA&&flags&~(ECMA|I|M|8|INVARIANT))range();
        const ticks=timeout?.ticks??-10000,ms=S.i64.value(ticks)/10000;
        if(ms!==-1&&(!(ms>0)||ms>2147483646))range();
        const locale=!(flags&INVARIANT)&&S.civil?S.civil.call('System.Globalization.CultureInfo','get_CurrentCulture',null,[]).culture.lang:'';
        const turkish=locale==='tr'||locale==='az';
        const fold=n=>turkish&&n===73?305:turkish&&n===304?105:S.doc.charLower?.[n]??(n>=65&&n<=90?n+32:n);
        const ecma=!!(flags&ECMA);
        let i=0,options=flags,depth=0,auto=0;
        const names=new Map(),numbered=new Set([0]),refs=[],declared=[];
        const bad=msg=>fail('Pattern at index '+i+' - '+msg);
        const accept=c=>pattern[i]===c?(i++,true):false;
        const need=c=>{if(!accept(c))bad('Expected '+c)};
        function until(delimiter){
            const stop=pattern.indexOf(delimiter,i);
            if(stop<0)bad('Missing '+delimiter);
            const value=pattern.slice(i,stop);i=stop+1;return value;
        }
        function trivia(){
            while(i<pattern.length){
                if(pattern.startsWith('(?#',i)){until(')');continue}
                if(!(options&X))break;
                if(' \n\r\f\t'.includes(pattern[i])){i++;continue}
                if(!accept('#'))break;
                while(i<pattern.length&&pattern[i]!=='\n')i++;
            }
        }
        function tested(fn){return {op:'char',test:fn}}
        function literal(code){
            const match=options&I?fold(code):code,ignore=options&I;
            return {op:'char',unit:code,test:n=>(ignore?fold(n):n)===match};
        }
        function token(inSet=false){
            const c=pattern[i++];
            if(c!=='\\')return literal(c.charCodeAt(0));
            const code=pattern[i];
            if(!code)bad('Incomplete escape');
            if('dDsSwWpP'.includes(code)){
                i++;
                const not=code===code.toUpperCase(),which=code.toLowerCase();
                let test;
                if(which==='p'){
                    need('{');const key=until('}');
                    if(own(blocks,key)){
                        const [a,b]=blocks[key];test=n=>n>=a&&n<=b;
                    }else{
                        const accepted=categories.map(k=>k===key||key.length===1&&k.startsWith(key));
                        if(!accepted.some(Boolean))bad('Unsupported Unicode category '+key);
                        if(options&I&&(accepted[0]||accepted[1]||accepted[2]))accepted[0]=accepted[1]=accepted[2]=true;
                        test=n=>accepted[category(n)];
                    }
                }else if(which==='d')test=n=>ecma?n>=48&&n<=57:category(n)===8;
                else if(which==='w')test=n=>word(n,ecma);
                else test=n=>space(n,ecma);
                return tested(n=>test(n)!==not);
            }
            if(!inSet){
                if('AZzGbB'.includes(code)){i++;return {op:'assert',kind:code}}
                if(code==='k'&&("<'".includes(pattern[i+1]))){
                    i++;const delimiter=pattern[i++]==='<'?'>':"'";
                    return reference('back',until(delimiter));
                }
                if(code>='1'&&code<='9'){
                    const start=i;while(decimal(pattern[i]))i++;
                    const t=reference('back',pattern.slice(start,i));t.digit=true;return t;
                }
            }
            const [unit,next]=escaped(pattern,i,ecma);
            i=next;return literal(unit);
        }
        function characterSet(level=0){
            if(level>64)bad('Excessive class nesting');
            const inverse=accept('^'),parts=[];
            const ignore=options&I;
            let subtract=null;
            while(i<pattern.length&&(!parts.length||pattern[i]!==']')){
                if(parts.length&&pattern.startsWith('-[',i)){
                    i+=2;subtract=characterSet(level+1);break;
                }
                const start=token(true);
                if(pattern[i]==='-'&&pattern[i+1]!==']'&&pattern[i+1]!=='['){
                    if(++i>=pattern.length)bad('Incomplete range');
                    const end=token(true);
                    if(start.unit==null||end.unit==null||start.unit>end.unit)bad('Invalid range');
                    const hit=n=>n>=start.unit&&n<=end.unit;
                    parts.push(ignore?n=>hit(n)||hit(fold(n))||hit(String.fromCharCode(n).toUpperCase().charCodeAt(0)):hit);
                }else parts.push(start.test);
            }
            need(']');
            return tested(n=>parts.some(fn=>fn(n))!==inverse&&(!subtract||!subtract.test(n)));
        }
        function reference(op,name){
            const t={op,name,ignore:!!(options&I)};refs.push(t);return t;
        }
        function capture(name,balance){
            const node={op:'capture',name};
            if(name==null){node.id=++auto;numbered.add(auto)}
            else if(/^\d+$/.test(name)){
                if(+name<1||+name>2147483647)bad('Invalid group number');
                node.id=+name;numbered.add(node.id);
            }else if(name){
                if(decimal(name[0])||!Array.from(name).every(c=>word(c.charCodeAt(0),false)))bad('Invalid group name');
                declared.push(node);
            }else if(!balance)bad('Missing group name');
            if(balance)node.balance=reference('balance',balance);
            return node;
        }
        function group(){
            if(++depth>128)bad('Excessive expression nesting');
            const before=options;
            let node;
            if(!accept('?'))node=options&N?null:capture();
            else if(accept(':'))node=null;
            else if(accept('>'))node={op:'atomic'};
            else if(accept('='))node={op:'look',right:false};
            else if(accept('!'))node={op:'look',right:false,not:true};
            else if(pattern[i]==='<'||pattern[i]==="'"){
                const prefix=pattern[i++];
                if(prefix==='<'&&(pattern[i]==='!'||pattern[i]==='='))node={op:'look',right:true,not:pattern[i++]==='!'};
                else{
                    const spec=until(prefix==='<'?'>':"'").split('-');
                    if(spec.length>2||spec.length===2&&!spec[1])bad('Bad balancing group');
                    node=capture(...spec);
                }
            }else if(accept('(')){
                let predicate;
                if(pattern[i]==='?'){i--;predicate=group()}
                else predicate=reference('defined',until(')'));
                node={op:'if',predicate};
            }else{
                let minus=false,changed=false;
                while(i<pattern.length){
                    if(accept('-')){minus=true;continue}
                    if(accept('+')){minus=false;continue}
                    const key=pattern[i].toLowerCase();
                    if(!own(letters,key))break;
                    changed=true;i++;
                    if(minus)options&=~letters[key];else options|=letters[key];
                }
                if(!changed)bad('Unknown group construct');
                if(accept(')')){depth--;return null}
                need(':');
            }
            const body=alternatives(node?.op==='if');
            need(')');options=before;depth--;
            if(!node)return body;
            node.body=body;return node;
        }
        function quantifier(){
            if(accept('*'))return [0,Infinity];
            if(accept('+'))return [1,Infinity];
            if(accept('?'))return [0,1];
            if(pattern[i]!=='{'||!decimal(pattern[i+1]))return;
            let j=i+1;
            while(decimal(pattern[j]))j++;
            const min=Number(pattern.slice(i+1,j));
            let max=min;
            if(pattern[j]===','){
                const start=++j;while(decimal(pattern[j]))j++;
                max=start===j?Infinity:Number(pattern.slice(start,j));
            }
            if(pattern[j]!=='}')return;
            i=j+1;
            if(min>max||min>2147483647||max!==Infinity&&max>2147483647)bad('Invalid quantifier');
            return [min,max];
        }
        function alternatives(condition=false){
            const branches=[];
            for(;;){
                trivia();
                const list=[];
                while(i<pattern.length&&pattern[i]!==')'&&pattern[i]!=='|'){
                    let node;
                    if(accept('('))node=group();
                    else if(accept('['))node=characterSet();
                    else if(accept('.'))node=tested(options&SINGLE?()=>true:n=>n!==10);
                    else if(accept('^'))node={op:'assert',kind:options&M?'^':'A'};
                    else if(accept('$'))node={op:'assert',kind:options&M?'$':'Z'};
                    else{
                        if(quantifier())bad('Repetition requires an expression');
                        node=token();
                    }
                    trivia();
                    if(!node)continue;
                    const repeat=quantifier();
                    if(repeat){
                        trivia();
                        const lazy=accept('?');
                        node={op:'repeat',body:node,min:repeat[0],max:repeat[1],lazy};
                    }
                    list.push(node);
                    trivia();
                }
                branches.push(list.length===1?list[0]:{op:'sequence',list});
                if(!accept('|'))break;
            }
            if(condition){
                if(branches.length>2)bad('Too many conditional branches');
                return branches;
            }
            return branches.length===1?branches[0]:{op:'or',branches};
        }
        const tree=alternatives();
        if(i!==pattern.length)bad('Unexpected closing parenthesis');
        for(const node of declared){
            if(!names.has(node.name)){
                while(numbered.has(++auto)){}
                names.set(node.name,auto);numbered.add(auto);
            }
            node.id=names.get(node.name);
        }
        const order=Array.from(numbered).sort((a,b)=>a-b);
        const labels=new Map(order.map(n=>[n,String(n)]));
        for(const [key,index] of names)labels.set(index,key);
        const index=name=>names.get(name)??(/^\d+$/.test(name)&&numbered.has(+name)?+name:-1);
        for(const r of refs){
            r.id=index(r.name);
            if(r.id<0){
                if(!r.digit||r.name.length===1&&!ecma)bad('Undefined group '+r.name);
                if(ecma&&r.name[0]>'7')Object.assign(r,literal(r.name.charCodeAt(0)));
                else{
                    const [value,at]=escaped(r.name,0,ecma);
                    Object.assign(r,{op:'sequence',list:[literal(value),...Array.from(r.name.slice(at),c=>literal(c.charCodeAt(0)))]});
                }
            }
        }
        return {$type:regex,pattern,options:flags,labels,index,order,tree,fold,ecma,ms,ticks,right:!!(flags&RIGHT)};
    }
    function cached(pattern,flags,timeout){
        required(pattern);
        const key=(flags||0)+'/'+(timeout?.ticks??-10000)+'/'+(S.civil?.call('System.Globalization.CultureInfo','get_CurrentCulture',null,[]).culture.name||'')+'/'+pattern;
        if(cache.has(key)){
            const r=cache.get(key);cache.delete(key);cache.set(key,r);return r;
        }
        const r=compile(pattern,flags||0,timeout);
        if(cacheSize>0){
            if(cache.size>=cacheSize)cache.delete(cache.keys().next().value);
            cache.set(key,r);
        }
        return r;
    }

    function timed(input,pattern,timeout){
        const e=S.exception('Regular expression match exceeded its time or work limit',timeoutType);
        e.input=input;e.pattern=pattern;e.timeout=timeout;return e;
    }
    function search(r,s,begin,end,start){
        let remaining=1500000;
        const started=Date.now();
        function timedOut(){throw timed(s,r.pattern,S.scheduling.span(r.ticks))}
        function step(){
            if((--remaining&255)===0){
                S.step();
                if(!remaining||r.ms>0&&Date.now()-started>=r.ms)timedOut();
            }
        }
        // Persistent capture stacks allow undo without copying every group
        // at each choice. A balancing group records an explicit pop.
        function captured(caps,id){
            let skip=0;
            for(let c=caps;c;c=c.prev){
                step();
                if(c.id!==id)continue;
                if(c.pop){skip++;continue}
                if(!skip)return c;
                skip--;
            }
            return null;
        }
        const unit=pos=>pos<begin||pos>=end?-1:s.charCodeAt(pos);
        function assertAt(kind,p){
            switch(kind){
                case 'A':return p===begin;
                case 'G':return p===start;
                case 'Z':return p===end||p===end-1&&unit(p)===10;
                case 'z':return p===end;
                case '^':return p===begin||unit(p-1)===10;
                case '$':return p===end||unit(p)===10;
                default:return (word(unit(p-1),r.ecma,true)!==word(unit(p),r.ecma,true))===(kind==='b');
            }
        }
        const frame=(node,next)=>({node,next});
        function execute(root,pos,caps,right,depth=0){
            if(depth>128)timedOut();
            const retry=[],dir=right?-1:1,at=right?-1:0;
            let pc=frame(root,null);
            function runLook(t){
                const value=execute(t.body,pos,caps,t.right,depth+1);
                if(t.not)return !value;
                if(!value)return false;
                caps=value.caps;return true;
            }
            function push(next,resume=pos,history=caps,bound){
                if(retry.length>65536)timedOut();
                retry.push({pc:next,pos:resume,caps:history,bound});
            }
            for(;;){
                if(!pc)return {pos,caps};
                step();
                const t=pc.node;pc=pc.next;
                let ok=true;
                switch(t.op){
                    case 'char':{
                        const n=unit(pos+at);
                        ok=n>=0&&t.test(n);
                        if(ok)pos+=dir;
                        break;
                    }
                    case 'assert':ok=assertAt(t.kind,pos);break;
                    case 'sequence':{
                        if(right)for(let i=0;i<t.list.length;i++)pc=frame(t.list[i],pc);
                        else for(let i=t.list.length-1;i>=0;i--)pc=frame(t.list[i],pc);
                        break;
                    }
                    case 'or':
                        for(let i=t.branches.length-1;i>0;i--)push(frame(t.branches[i],pc));
                        pc=frame(t.branches[0],pc);break;
                    case 'capture':
                        if(t.balance&&!captured(caps,t.balance.id)){ok=false;break}
                        pc=frame(t.body,frame({op:'finish',start:pos,id:t.id,sub:t.balance?.id},pc));
                        break;
                    case 'finish':{
                        let lo=Math.min(t.start,pos),hi=Math.max(t.start,pos);
                        if(t.sub!=null){
                            const last=captured(caps,t.sub);
                            if(!last){ok=false;break}
                            if(lo>=last.hi){hi=lo;lo=last.hi}
                            else if(hi<=last.lo){lo=hi;hi=last.lo}
                            else{lo=Math.max(lo,last.lo);hi=Math.min(hi,last.hi)}
                            caps={id:t.sub,pop:true,prev:caps};
                        }
                        if(t.id!=null)caps={id:t.id,lo,hi,prev:caps};
                        break;
                    }
                    case 'back':{
                        const v=captured(caps,t.id);
                        if(!v){ok=r.ecma;break}
                        const count=v.hi-v.lo,lo=right?pos-count:pos;
                        if(lo<begin||lo+count>end){ok=false;break}
                        for(let i=0;i<count;i++){
                            step();
                            const a=unit(v.lo+i),b=unit(lo+i);
                            if(t.ignore?r.fold(a)!==r.fold(b):a!==b){ok=false;break}
                        }
                        pos+=dir*count;
                        break;
                    }
                    case 'look':ok=runLook(t);break;
                    case 'atomic':{
                        const value=execute(t.body,pos,caps,right,depth+1);
                        if(!value)ok=false;
                        else{pos=value.pos;caps=value.caps}
                        break;
                    }
                    case 'if':{
                        const p=t.predicate;
                        const yes=p.op==='defined'?!!captured(caps,p.id):p.op==='look'?runLook(p):false;
                        if(t.body[yes?0:1])pc=frame(t.body[yes?0:1],pc);
                        break;
                    }
                    case 'repeat':case 'again':{
                        const rule=t.rule||t,count=t.count||0;
                        if(count===rule.max||count>=rule.min&&t.start===pos)break;
                        // A greedy character class needs just one retry
                        // record, even for thousands of matched characters.
                        if(rule.body.op==='char'&&!rule.lazy){
                            let accepted=0;
                            while(accepted<rule.max){
                                step();
                                const n=unit(pos+at);
                                if(n<0||!rule.body.test(n))break;
                                pos+=dir;accepted++;
                            }
                            if(accepted<rule.min)ok=false;
                            else if(accepted>rule.min&&pc)push(pc,pos-dir,caps,pos-dir*(accepted-rule.min));
                            break;
                        }
                        const more=frame(rule.body,frame({op:'again',rule,count:count+1,start:pos},pc));
                        if(count<rule.min)pc=more;
                        else if(rule.lazy)push(more);
                        else{push(pc);pc=more}
                        break;
                    }
                }
                if(ok)continue;
                const resume=retry.pop();
                if(!resume)return null;
                pos=resume.pos;pc=resume.pc;caps=resume.caps;
                if(resume.bound!=null&&resume.bound!==pos)push(pc,pos-dir,caps,resume.bound);
            }
        }
        for(let p=start;p>=begin&&p<=end;p+=r.right?-1:1){
            const hit=execute(r.tree,p,null,r.right);
            if(hit)return match(r,s,begin,end,Math.min(p,hit.pos),Math.max(p,hit.pos),hit.caps);
        }
        return empty;
    }
    const collection=(kind,values)=>({$type:ns+kind+'Collection',values});
    const capture=(s,lo,hi)=>({$type:ns+'Capture',index:lo,length:hi-lo,value:s.slice(lo,hi)});
    const noGroup={$type:ns+'Group',name:'',success:false,index:0,length:0,value:'',captures:collection('Capture',[])};
    const empty={...noGroup,$type:ns+'Match',name:'0'};
    empty.groups={...collection('Group',[empty]),byNumber:new Map([[0,empty]])};
    function match(r,s,begin,end,l,h,caps){
        const history=new Map(),undo=new Map();
        for(let c=caps;c;c=c.prev){
            const n=undo.get(c.id)||0;
            if(c.pop){undo.set(c.id,n+1);continue}
            if(n){undo.set(c.id,n-1);continue}
            let values=history.get(c.id);
            if(!values)history.set(c.id,values=[]);
            values.push(capture(s,c.lo,c.hi));
        }
        const result={...capture(s,l,h),$type:ns+'Match',name:'0',success:true,input:s,begin,end,regex:r};
        result.captures=collection('Capture',[result]);
        const byNumber=new Map([[0,result]]);
        for(const id of r.order){
            if(!id)continue;
            const list=(history.get(id)||[]).reverse();
            const base=list[list.length-1]||noGroup;
            const item={...base,$type:ns+'Group',name:r.labels.get(id),success:list.length>0};
            if(list.length)list[list.length-1]=item;
            item.captures=collection('Capture',list);
            byNumber.set(id,item);
        }
        result.groups={...collection('Group',Array.from(byNumber.values())),byNumber,regex:r};
        return result;
    }
    function next(m){
        if(!m.success)return empty;
        const start=m.regex.right?m.index- +(m.length===0):m.index+(m.length||1);
        if(start<m.begin||start>m.end)return empty;
        return search(m.regex,m.input,m.begin,m.end,start);
    }

    function replacement(m,value){
        const s=m.input,r=m.regex,groups=m.groups;
        if(!m.success)fail('Cannot expand an unsuccessful match','NotSupportedException');
        if(typeof value!=='string')return S.broadcast(value,[m])??'';
        let out='';
        for(let i=0;i<value.length;i++){
            if(value[i]!=='$'||i===value.length-1){out+=value[i];continue}
            let token=value[i+1],j=i+2,sub;
            if(token==='$')sub='$';
            else if(token==='&')sub=m.value;
            else if(token==='_')sub=s;
            else if(token==='+')sub=groups.values[groups.values.length-1].value;
            else if(token==="'")sub=s.slice(m.index+m.length);
            else if(token.charCodeAt(0)===96)sub=s.slice(0,m.index);
            else if(token==='{'){
                const close=value.indexOf('}',j);
                if(close>=0){sub=groups.byNumber.get(r.index(value.slice(j,close)))?.value;j=close+1}
            }else if(decimal(token)){
                while(decimal(value[j]))j++;
                const id=value.slice(i+1,j);
                sub=groups.byNumber.get(Number(id))?.value;
                if(r.ecma)while(sub==null&&j>i+2)sub=groups.byNumber.get(Number(value.slice(i+1,--j)))?.value;
            }
            if(sub==null)out+='$';else{out+=sub;i=j-1}
            if(out.length>16777216)fail('Replacement string is too large','OutOfMemoryException');
        }
        return out;
    }
    function matches(r,name,args){
        const s=required(args[0]),replace=name==='Replace',split=name==='Split';
        let start=r.right?s.length:0,begin=0,end=s.length,count=-1;
        if(replace){required(args[1]);count=args[2]??-1;start=args[3]??start}
        else if(split){count=(args[1]??0)-1;start=args[2]??start}
        else if(args.length===3){
            begin=args[1];end=begin+args[2];start=r.right?end:begin;
        }else start=args[1]??start;
        if(begin<0||end<begin||end>s.length||start<begin||start>end||count< -1)range();
        if(!count)return split?[s]:s;
        const first=search(r,s,begin,end,start);
        if(name==='Match')return first;
        if(name==='IsMatch')return +first.success;
        const list=[];
        for(let m=first;m.success;m=next(m)){
            S.step();
            list.push(replace?{index:m.index,length:m.length,sub:replacement(m,args[1])}:m);
            if(list.length===count)break;
        }
        if(name==='Matches')return collection('Match',list);
        if(r.right)list.reverse();
        const parts=[];
        let at=0;
        for(const m of list){
            parts.push(s.slice(at,m.index));at=m.index+m.length;
            if(replace)parts.push(m.sub);
            else{
                const entries=m.groups.values.slice(1);
                if(r.right)entries.reverse();
                for(const g of entries)if(g.success)parts.push(g.value);
            }
        }
        parts.push(s.slice(at));
        return split?parts:parts.join('');
    }
    function call(type,name,x,args,param){
        const [a,b,c,d,e]=args;
        if(type===timeoutType){
            if(name==='.ctor'){
                const t=timed(args.length===3?a:'',args.length===3?b:'',c||S.scheduling.span(-10000));
                if(args.length!==3&&a!=null)t.message=a;
                if(args.length===2)t.inner=b;
                return t;
            }
            return name==='get_Input'?x.input:name==='get_Pattern'?x.pattern:x.timeout;
        }
        switch(name){
            case 'get_CacheSize':return cacheSize;
            case 'set_CacheSize':
                if(a<0)range();
                cacheSize=a;
                while(cache.size>cacheSize)cache.delete(cache.keys().next().value);
                return;
            case 'Escape':return escapeString(a);
            case 'Unescape':return unescapeString(a);
            case 'get_Empty':return empty;
            case 'Synchronized':return required(a);
            case '.ctor':return compile(a,b||0,c);
            case 'Matches':case 'Match':case 'IsMatch':case 'Replace':case 'Split':{
                if(x)return matches(x,name,args);
                const replace=name==='Replace';
                const r=cached(b,replace?d:c,replace?e:d);
                return matches(r,name,replace?[a,c]:[a]);
            }
        }
        if(!x)fail('Null match object','NullReferenceException');
        switch(name){
            case 'ToString':return x.pattern??x.value;
            case 'get_MatchTimeout':return S.scheduling.span(x.ticks);
            case 'get_Options':return x.options;
            case 'get_RightToLeft':return +x.right;
            case 'GetGroupNames':return x.order.map(i=>x.labels.get(i));
            case 'GetGroupNumbers':return x.order.slice();
            case 'GroupNameFromNumber':return x.labels.get(a)??'';
            case 'GroupNumberFromName':return x.index(required(a));
            case 'get_Index':return x.index;
            case 'get_Length':return x.length;
            case 'get_Value':return x.value;
            case 'get_Name':return x.name;
            case 'get_Success':return +x.success;
            case 'get_Captures':return x.captures;
            case 'get_Groups':return x.groups;
            case 'NextMatch':return next(x);
            case 'Result':return replacement(x,required(a));
            case 'get_IsReadOnly':return 1;
            case 'get_IsSynchronized':return 0;
            case 'get_SyncRoot':return x;
            case 'get_Count':return x.values.length;
            case 'get_Item':
                if(x.byNumber){
                    const id=param==='System.String'||typeof a==='string'?x.regex?.index(required(a)):a;
                    return x.byNumber.get(id)||noGroup;
                }
                if(a<0||a>=x.values.length)range();
                return x.values[a];
            case 'GetEnumerator':return {$enumerator:true,values:x.values,index:-1,version:0};
            case 'CopyTo':
                required(a);
                if(b<0)range();
                if(a.length-b<x.values.length)fail('Destination is too small');
                for(let i=0;i<x.values.length;i++)S.put(a,b+i,x.values[i]);
                return;
        }
        fail('Unsupported regular expression method '+name,'NotSupportedException');
    }
    return {call};
}
