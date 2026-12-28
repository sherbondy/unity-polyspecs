// Gregorian dates use the player's 100 ns Int64 representation. JavaScript
// Date is a clock and a local-zone database only. Splitting at the start of
// a day avoids silently losing fractional ticks when converting to double.
function polyCivilTime(S){
    const date='System.DateTime',offset='System.DateTimeOffset',span='System.TimeSpan';
    const cultureType='System.Globalization.CultureInfo',data=S.doc.civilTime;
    const math=S.i64,op=math.op,cmp=math.compare;
    const day=864000000000,minute=600000000,second=10000000,ms=10000;
    const units={Days:day,Hours:60*minute,Minutes:minute,Seconds:second,Milliseconds:ms};
    const add=(a,b)=>op('add',a,b),sub=(a,b)=>op('sub',a,b),mul=(a,b)=>op('mul',a,b);
    const unix=mul(719162,day),file=mul(584388,day),oa=mul(693593,day);
    const limit=mul(3652059,day),max=sub(limit,1);
    const fail=(msg,type='ArgumentOutOfRangeException')=>{throw S.exception(msg,'System.'+type)};
    const valid=t=>cmp(t,0)>=0&&cmp(t,limit)<0;
    const bound=(n,l,h)=>Number.isInteger(n)&&n>=l&&n<=h;
    const leap=y=>y%4===0&&(y%100!==0||y%400===0);
    const starts=[0,31,59,90,120,151,181,212,243,273,304,334];
    const months=(y,m)=>m===2?(leap(y)?29:28):[4,6,9,11].includes(m)?30:31;
    function civil(y,m,d,h=0,i=0,s=0,frac=0){
        if(!bound(y,1,9999)||!bound(m,1,12)||!bound(d,1,months(y,m))||
            !bound(h,0,23)||!bound(i,0,59)||!bound(s,0,59)||!bound(frac,0,second-1))return fail('Invalid date or time');
        const z=y-1,days=z*365+Math.floor(z/4)-Math.floor(z/100)+Math.floor(z/400)+starts[m-1]+
            (m>2&&leap(y)?1:0)+d-1;
        return add(mul(days,day),((h*60+i)*60+s)*second+frac);
    }
    function split(t){
        let days=Math.floor(math.value(t)/day);
        let within=sub(t,mul(days,day));
        if(within<0){within+=day;days--}
        const era=Math.floor(days/146097);
        let x=days-era*146097;
        const c=Math.min(3,Math.floor(x/36524));
        x-=c*36524;
        const q=Math.floor(x/1461);
        x-=q*1461;
        const year=Math.min(3,Math.floor(x/365)),y=era*400+c*100+q*4+year+1;
        x-=year*365;
        let m=1,d=x+1;
        while(m<12&&d>months(y,m)){d-=months(y,m);m++}
        return {y,m,d,dayOfWeek:(days+1)%7,dayOfYear:x+1,days,within,
            h:Math.floor(within/units.Hours),i:Math.floor(within/minute)%60,
            s:Math.floor(within/second)%60,frac:within%second};
    }
    function zone(ticks,utc){
        const p=split(ticks);
        const clock=new Date((p.days-719162)*86400000+Math.floor(p.within/ms));
        if(!utc){
            clock.setFullYear(p.y,p.m-1,p.d);
            clock.setHours(p.h,p.i,p.s,Math.floor(p.frac/ms));
        }
        return -clock.getTimezoneOffset()||0;
    }
    function instant(ticks=0,kind=0,fold){
        if(!valid(ticks))return fail('DateTime is outside years 1 through 9999');
        if(!bound(kind,0,2))return fail('Invalid DateTimeKind','ArgumentException');
        return {$type:date,$struct:true,ticks,kind,fold};
    }
    function withOffset(ticks,minutes){
        if(!bound(minutes,-840,840))return fail('Offset must be whole minutes within fourteen hours','ArgumentException');
        if(!valid(ticks)||!valid(sub(ticks,minutes*minute)))return fail('Invalid DateTimeOffset');
        return {$type:offset,$struct:true,ticks,minutes};
    }
    const delta=t=>S.scheduling.span(t);
    const key=x=>x.$type===offset?sub(x.ticks,x.minutes*minute):x.ticks;
    const localZone=x=>x.$type===offset?x.minutes:x.kind===1?0:x.fold??zone(x.ticks,false);
    const clamp=t=>cmp(t,0)<0?0:cmp(t,limit)>=0?max:t;
    function utc(x){
        if(x.$type===offset)return key(x);
        return x.kind===1?x.ticks:clamp(sub(x.ticks,localZone(x)*minute));
    }
    function local(t){
        const z=zone(t,true);
        return instant(clamp(add(t,z*minute)),2,z);
    }
    function clock(){
        return add(unix,mul(Math.trunc(S.adapter.utcMillis?.()??Date.now()),ms));
    }
    function create(tick,minutes){
        if(tick?.$type===date){
            if(minutes==null)minutes=localZone(tick);
            if(tick.kind!==0&&minutes!==localZone(tick))return fail('The supplied offset conflicts with DateTimeKind','ArgumentException');
            tick=tick.ticks;
        }
        return withOffset(tick,minutes);
    }
    function ctor(isOffset,args,signature){
        const a=args.slice();
        const z=isOffset?(a[a.length-1]?.$type===span?math.value(a.pop().ticks)/minute:undefined):0;
        const kind=!isOffset&&signature?.endsWith('DateTimeKind')?a.pop():0;
        if(signature?.includes('System.Globalization.Calendar'))calendars.check(a.pop());
        const t=a.length===1?a[0]:civil(a[0],a[1],a[2],a[3],a[4],a[5],(a[6]??0)*ms);
        return isOffset?create(t,z):instant(t,kind);
    }
    function shift(x,t){
        return x.$type===offset?withOffset(t,x.minutes):instant(t,x.kind);
    }
    function plus(x,name,a){
        if(name==='AddMonths'||name==='AddYears'){
            const n=name==='AddMonths'?a:12*a;
            if(!bound(n,-120000,120000))return fail('Month delta out of range');
            const p=split(x.ticks),count=p.m-1+n,q=Math.floor(count/12),y=p.y+q,m=count-q*12+1;
            return shift(x,add(civil(y,m,Math.min(p.d,months(y,m))),p.within));
        }
        const u=units[name.slice(3)];
        let ticks;
        if(u){
            const amount=a*(u/ms);
            if(!Number.isFinite(amount)||Math.abs(amount)>315537897600000)return fail('Date delta out of range');
            ticks=mul(Math.trunc(amount+(amount>=0?.5:-.5)),ms);
        }else ticks=name==='AddTicks'?a:a.ticks;
        return shift(x,add(x.ticks,ticks));
    }
    const high=math.make(0,0x40000000),low=math.make(0,0x80000000),mask=sub(high,1);
    function binary(x){
        if(x.kind!==2)return x.kind===1?op('or',x.ticks,high):x.ticks;
        let t=sub(x.ticks,localZone(x)*minute);
        if(cmp(t,0)<0)t=add(t,high);
        return op('or',t,low);
    }
    function fromBinary(t){
        let bits=op('and',t,mask);
        if(cmp(t,0)>=0)return instant(bits,+(cmp(t,high)>=0));
        if(cmp(bits,sub(high,day))>0)bits=sub(bits,high);
        const z=zone(clamp(bits),true);
        bits=add(bits,z*minute);
        return instant(cmp(bits,0)<0?add(bits,day):bits,2,z);
    }
    function oaValue(t){
        if(cmp(t,0)===0)return 0;
        if(cmp(t,day)<0)t=add(t,oa);
        if(cmp(t,civil(100,1,1))<0)return fail('Invalid OLE date','OverflowException');
        let value=op('div',sub(t,oa),ms);
        if(value<0&&value%86400000)value-=2*(86400000+value%86400000);
        return value/86400000;
    }
    function fromOa(value){
        if(!(value>-657435&&value<2958466))return fail('Invalid OLE date','ArgumentException');
        let m=Math.trunc(value*86400000+(value>=0?.5:-.5));
        if(m<0)m-=2*(m%86400000);
        return instant(add(oa,mul(m,ms)));
    }
    function constant(type,name){
        const t=name==='UnixEpoch'?unix:name==='MinValue'?0:max;
        return type===offset?withOffset(t,0):instant(t,name==='UnixEpoch'?1:0);
    }
    function unixTime(x,unit){
        return op('div',key(x),unit)-op('div',unix,unit);
    }
    function hash(x){
        const t=key(x);
        return t?.$i64?t.lo^t.hi:(t|0)^Math.floor(t/4294967296);
    }
    // TimeZoneInfo shares the host's historical offset lookup with DateTime.
    // Keep a distinct reference for Local even when it currently observes UTC.
    const zoneType='System.TimeZoneInfo';
    const universal={$type:zoneType,id:'UTC',minutes:0,kind:1,label:'UTC',standard:'UTC'};
    let regional;
    function hostZone(){
        if(!regional){
            let id;
            try{if(typeof Intl!=='undefined')id=Intl.DateTimeFormat().resolvedOptions().timeZone}catch{}
            regional={$type:zoneType,id:id||'Local',kind:2,label:id||'Local',standard:id||'Local'};
        }
        return regional;
    }
    function requiredZone(z){
        if(z==null)fail('Missing time zone','ArgumentNullException');
        return z;
    }
    const offsetAt=(z,t)=>z.minutes??zone(t,true);
    function wallOffsets(t){
        // Resolve both sides of a local rollback and reject a skipped
        // wall-clock interval. Retain any fold from a UTC round trip.
        const usual=zone(t,false);
        const offsets=[zone(clamp(sub(t,day)),true),zone(clamp(add(t,day)),true)];
        if(offsets[0]===offsets[1])return [usual];
        return offsets.filter(m=>zone(clamp(sub(t,m*minute)),true)===m).sort((a,b)=>a-b);
    }
    function zoneId(id){
        if(id==null)fail('Missing time zone name','ArgumentNullException');
        if(id.toUpperCase()==='UTC')return universal;
        const here=hostZone();
        if(id.toUpperCase()===here.id.toUpperCase())return here;
        return fail('Only the host zone and UTC can be looked up by name','TimeZoneNotFoundException');
    }
    function zoneConvert(a,source,dest){
        requiredZone(dest);
        if(a.$type===offset){
            const t=utc(a),z=offsetAt(dest,t),value=add(t,z*minute);
            return valid(value)?withOffset(value,z):withOffset(clamp(value),0);
        }
        requiredZone(source);
        if(a.kind&&a.kind!==source.kind)fail('Source conflicts with DateTimeKind','ArgumentException');
        let mins=source.minutes;
        if(mins==null){
            const offsets=wallOffsets(a.ticks);
            if(!offsets.length)fail('Skipped local time','ArgumentException');
            mins=a.fold??offsets[0];
        }
        if(a.kind&&source===dest)return a;
        const t=sub(a.ticks,mins*minute),z=offsetAt(dest,clamp(t));
        return instant(clamp(add(t,z*minute)),dest.kind,dest.kind===2?z:undefined);
    }
    function zoneCall(name,x,args){
        const [a,b,c,d]=args;
        const localInput=a?.kind===1?universal:hostZone();
        switch(name){
            case 'get_Local':return hostZone();
            case 'get_Utc':return universal;
            case 'ClearCachedData':regional=undefined;return;
            case 'get_Id':return x.id;
            case 'get_DisplayName':case 'ToString':return x.label;
            case 'get_StandardName':return x.standard;
            case 'get_DaylightName':return x.minutes==null?x.standard:'';
            case 'FindSystemTimeZoneById':return zoneId(a);
            case 'GetUtcOffset':{
                if(x.minutes!=null)return delta(x.minutes*minute);
                if(a.$type===date&&a.kind!==1){
                    const minutes=a.fold??wallOffsets(a.ticks)[0]??zone(clamp(sub(a.ticks,day)),true);
                    return delta(minutes*minute);
                }
                return delta(zone(utc(a),true)*minute);
            }
            case 'IsInvalidTime':return +(x.kind===2&&a.kind!==1&&wallOffsets(a.ticks).length===0);
            case 'IsAmbiguousTime':case 'GetAmbiguousTimeOffsets':{
                const wall=a.$type===date&&a.kind!==1?a:local(utc(a));
                const list=x.kind===2?wallOffsets(wall.ticks):[];
                if(name==='IsAmbiguousTime')return +(list.length===2);
                if(list.length!==2)fail('Unambiguous time','ArgumentException');
                return list.map(n=>delta(n*minute));
            }
            case 'CreateCustomTimeZone':{
                if(a==null)fail('Missing time zone name','ArgumentNullException');
                const mins=math.value(b.ticks)/minute;
                if(!a.length||a.includes('\0')||a.length>255||!Number.isInteger(mins))
                    fail('Invalid zone name or precision','ArgumentException');
                if(!bound(mins,-840,840))fail('Time zone offset out of range');
                return {$type:zoneType,id:a,minutes:mins,kind:0,label:c??'',standard:d??''};
            }
            case 'ConvertTimeToUtc':return zoneConvert(a,args.length===1?localInput:b,universal);
            case 'ConvertTimeFromUtc':return zoneConvert(a,universal,b);
            case 'ConvertTime':return args.length===3?zoneConvert(a,b,c):zoneConvert(a,localInput,b);
            case 'ConvertTimeBySystemTimeZoneId':return args.length===3?zoneConvert(a,zoneId(b),zoneId(c)):zoneConvert(a,localInput,zoneId(b));
            case 'HasSameRules':return +(requiredZone(a).minutes===x.minutes);
            case 'Equals':return +(a?.$type===zoneType&&a.id.toUpperCase()===x.id.toUpperCase()&&a.minutes===x.minutes);
        }
        return fail('Unsupported time zone operation '+name,'NotSupportedException');
    }
    function call(type,name,target,args,signature){
        if(type===zoneType)return zoneCall(name,S.get(target),args);
        const x=S.get(target),[a,b,c]=args,off=type===offset;
        if(type==='System.Globalization.TextInfo')return textCall(name,x,args);
        if(type===cultureType)return culture(name,x,args);
        if(type==='System.Globalization.DateTimeFormatInfo')return calendars.info(name,x,args);
        if(type==='System.Globalization.Calendar'||type==='System.Globalization.GregorianCalendar')return calendars.greg(name,x,args);
        if(name==='.ctor'){
            const result=ctor(off,args,signature);
            if(target?.$ref)S.write(target,result);
            return result;
        }
        if(name.startsWith('Add'))return plus(x,name,a);
        switch(name){
            case 'get_Now':case 'get_UtcNow':case 'get_Today':{
                const t=clock(),now=name==='get_UtcNow'?instant(t,1):local(t);
                if(name==='get_Today')return instant(sub(now.ticks,split(now.ticks).within),2);
                return off?create(now):now;
            }
            case 'IsLeapYear':case 'DaysInMonth':
                if(!bound(a,1,9999)||b!=null&&!bound(b,1,12))return fail('Invalid year or month');
                return name==='IsLeapYear'?+leap(a):months(a,b);
            case 'SpecifyKind':return instant(a.ticks,b);
            case 'get_Kind':return x.kind;
            case 'get_DateTime':return instant(x.ticks);
            case 'get_LocalDateTime':return local(key(x));
            case 'get_UtcDateTime':return instant(key(x),1);
            case 'get_UtcTicks':return key(x);
            case 'get_Ticks':return x.ticks;
            case 'get_Offset':return delta(x.minutes*minute);
            case 'get_TimeOfDay':return delta(split(x.ticks).within);
            case 'get_Date':return instant(sub(x.ticks,split(x.ticks).within),off?0:x.kind);
            case 'GetTypeCode':return 16;
            case 'GetHashCode':return hash(x);
            case 'IsDaylightSavingTime':{
                if(x.kind===1)return 0;
                const year=split(x.ticks).y;
                return +(localZone(x)>Math.min(zone(civil(year,1,1),false),zone(civil(year,7,1),false)));
            }
            case 'ToLocalTime':return off?create(local(key(x))):x.kind===2?x:local(x.ticks);
            case 'ToUniversalTime':return off?withOffset(key(x),0):instant(utc(x),1);
            case 'ToOffset':{
                const z=math.value(a.ticks)/minute;
                return withOffset(add(key(x),z*minute),z);
            }
            case 'op_Implicit':return create(a);
            case 'op_Addition':return plus(a,'Add',b);
            case 'op_Subtraction':case 'Subtract':{
                const left=x||a,right=x?a:b;
                return right.$type===span?shift(left,sub(left.ticks,right.ticks)):delta(sub(key(left),key(right)));
            }
            case 'EqualsExact':return +(x.minutes===a.minutes&&cmp(x.ticks,a.ticks)===0);
            case 'ToBinary':return binary(x);
            case 'FromBinary':return fromBinary(a);
            case 'ToOADate':return oaValue(x.ticks);
            case 'FromOADate':return fromOa(a);
            case 'FromFileTime':case 'FromFileTimeUtc':{
                if(cmp(a,0)<0||cmp(a,sub(max,file))>0)return fail('Invalid file time');
                const t=add(file,a);
                return off?create(local(t)):name==='FromFileTime'?local(t):instant(t,1);
            }
            case 'ToFileTime':case 'ToFileTimeUtc':{
                const t=off?key(x):name==='ToFileTimeUtc'&&x.kind===0?x.ticks:utc(x);
                if(cmp(t,file)<0)return fail('Date predates file time epoch');
                return sub(t,file);
            }
            case 'ToUnixTimeSeconds':return unixTime(x,second);
            case 'ToUnixTimeMilliseconds':return unixTime(x,ms);
            case 'FromUnixTimeSeconds':case 'FromUnixTimeMilliseconds':{
                const unit=name==='FromUnixTimeSeconds'?second:ms;
                if(cmp(a,-op('div',unix,unit))<0||cmp(a,op('div',sub(max,unix),unit))>0)
                    return fail('Invalid Unix time');
                return withOffset(add(unix,mul(a,unit)),0);
            }
            case 'Compare':case 'CompareTo':case 'Equals':case 'op_Equality':case 'op_Inequality':
            case 'op_LessThan':case 'op_LessThanOrEqual':case 'op_GreaterThan':case 'op_GreaterThanOrEqual':{
                const left=x||a,arg=x?a:b,right=arg?.$box?arg.value:arg;
                if(!right||right.$type!==type){
                    if(name==='Equals')return 0;
                    if(right==null)return 1;
                    return fail('Incompatible temporal value','ArgumentException');
                }
                const result=cmp(key(left),key(right));
                if(name.startsWith('Compare'))return result;
                return +(name==='Equals'||name==='op_Equality'?result===0:name==='op_Inequality'?result!==0:
                    name==='op_GreaterThan'?result>0:name==='op_LessThan'?result<0:name==='op_GreaterThanOrEqual'?result>=0:result<=0);
            }
            case 'ToShortDateString':return format(x,'d');
            case 'ToLongDateString':return format(x,'D');
            case 'ToShortTimeString':return format(x,'t');
            case 'ToLongTimeString':return format(x,'T');
            case 'ToString':return format(x,typeof a==='string'?a:null,b||a);
            case 'GetDateTimeFormats':return formats(x,typeof a==='number'?String.fromCharCode(a):'',b||a);
            case 'TryFormat':return tryFormat(x,args);
            case 'Parse':case 'TryParse':case 'ParseExact':case 'TryParseExact':return parse(type,name,args,signature);
        }
        if(name.startsWith('get_')){
            const p=split(x.ticks);
            const v={Year:p.y,Month:p.m,Day:p.d,DayOfWeek:p.dayOfWeek,DayOfYear:p.dayOfYear,
                Hour:p.h,Minute:p.i,Second:p.s,Millisecond:Math.floor(p.frac/ms)}[name.slice(4)];
            if(v!=null)return v;
        }
        return fail('Unsupported clock operation '+name,'NotSupportedException');
    }
    const invariant={
        name:'',lang:'iv',iso:'ivl',english:'Invariant Language (Invariant Country)',native:'Invariant Language (Invariant Country)',lcid:127,
        era:'A.D.',am:'AM',pm:'PM',twoDigitYearMax:2029,dateSeparator:'/',timeSeparator:':',
        months:'January February March April May June July August September October November December'.split(' '),
        week:'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' '),
        patterns:{d:['MM/dd/yyyy'],D:['dddd, dd MMMM yyyy'],t:['HH:mm'],T:['HH:mm:ss'],M:['MMMM dd'],Y:['yyyy MMMM']}
    };
    invariant.shortMonths=invariant.months.map(s=>s.slice(0,3));
    invariant.shortWeek=invariant.week.map(s=>s.slice(0,3));
    const cultures=data.cultures||{'':invariant},base=cultures['']||invariant;
    const initial=cultures[data.current]||base;
    let current=initial,ui=current;
    const wrapped=new Map();
    const calendars=data.providers?polyCalendars(S,{base,current:()=>language(current),
        checkCalendar,split,instant,plus,civil,leap,months,patterns,max,bound,fail}):null;
    const dateLocale=x=>calendars?calendars.pick(x?.culture?x:language(current)):x?.culture||current;
    function language(c,readOnly=true){
        if(readOnly&&wrapped.has(c))return wrapped.get(c);
        const value={$type:cultureType,culture:readOnly?c:{...c,numbers:{...c.numbers}},readOnly};
        if(readOnly)wrapped.set(c,value);
        return value;
    }
    // Mono keeps InvariantCulture separate from the object cached by
    // GetCultureInfo(""). Parent instances belong to the child culture.
    const invariantInfo={$type:cultureType,culture:base,readOnly:true};
    function copyCulture(x,readOnly){
        if(!x)fail('Missing culture','ArgumentNullException');
        if(readOnly&&x.readOnly)return x;
        const copy=language(x.culture,false);
        copy.readOnly=readOnly;
        if(x.textInfo)copy.textInfo={...x.textInfo,readOnly};
        if(x.dateFormat)copy.dateFormat=calendars.clone(x.dateFormat,readOnly);
        return copy;
    }
    function checkCalendar(c){
        if(c.gregorian===false)fail('Choose a Gregorian culture for date conversion','NotSupportedException');
    }
    function lookup(name){
        const found=typeof name==='number'?Object.values(cultures).find(x=>x.lcid===name):
            typeof name==='string'&&Object.prototype.hasOwnProperty.call(cultures,name.toLowerCase())?cultures[name.toLowerCase()]:null;
        if(!found)return fail('The requested culture was not retained','Globalization.CultureNotFoundException');
        return found;
    }
    function textInfo(c,readOnly){
        return {$type:'System.Globalization.TextInfo',profile:c.text,readOnly,list:c.text.listSeparator};
    }
    function textCall(name,x,[a]){
        if(name==='ReadOnly'){
            if(!a)fail('Missing text information','ArgumentNullException');
            return a.readOnly?a:{...a,readOnly:true};
        }
        const t=x.profile;
        switch(name){
            case 'get_CultureName':return t.cultureName;
            case 'get_ANSICodePage':case 'get_EBCDICCodePage':case 'get_MacCodePage':
            case 'get_OEMCodePage':case 'get_LCID':return t[name.slice(4)];
            case 'get_IsReadOnly':return +!!x.readOnly;
            case 'get_IsRightToLeft':return +!!t.IsRightToLeft;
            case 'get_ListSeparator':return x.list;
            case 'set_ListSeparator':
                if(a==null)fail('Missing list separator','ArgumentNullException');
                if(x.readOnly)fail('The TextInfo is read only','InvalidOperationException');
                x.list=a;return;
            case 'Clone':return {...x,readOnly:false};
            case 'Equals':return +(t.cultureName===a?.profile?.cultureName);
            case 'GetHashCode':return S.boxes.hash(t.cultureName);
            case 'ToString':return 'TextInfo - '+t.cultureName;
            case 'ToLower':case 'ToUpper':{
                if(a==null)fail('The string is null','ArgumentNullException');
                const upper=name==='ToUpper';
                const local=upper?t.upper:t.lower,invariant=upper?S.doc.charUpper:S.doc.charLower;
                if(typeof a==='number')return local[a]??invariant?.[a]??a;
                let s='';
                for(let i=0;i<a.length;i++){
                    const code=a.charCodeAt(i);
                    s+=String.fromCharCode(local[code]??invariant?.[code]??code);
                }
                return s;
            }
        }
        fail('Unknown TextInfo operation '+name,'NotSupportedException');
    }
    function culture(name,x,[a]){
        const c=x?.culture;
        switch(name){
            case 'GetCultures':
                return S.boxes.tag(data.cultureGroups[a&3].map(id=>language(lookup(id),false)),cultureType+'[]');
            case '.ctor':case 'GetCultureInfo':
                if(a==null)fail('Missing culture name','ArgumentNullException');
                if(typeof a==='number'&&a<0)fail('Negative culture ID','ArgumentOutOfRangeException');
                return language(lookup(a),name!=='.ctor');
            case 'get_InvariantCulture':return invariantInfo;
            case 'get_DateTimeFormat':case 'set_DateTimeFormat':case 'get_Calendar':
            case 'get_OptionalCalendars':case 'GetFormat':return calendars.culture(x,name,a);
            case 'get_NumberFormat':return S.numbers.cultureFormat(x);
            case 'set_NumberFormat':return S.numbers.setCultureFormat(x,a);
            case 'get_CurrentCulture':return language(current);
            case 'get_CurrentUICulture':return language(ui);
            case 'set_CurrentCulture':case 'set_CurrentUICulture':
                if(!a?.culture)fail('Expected culture','ArgumentNullException');
                wrapped.set(a.culture,a);
                if(name==='set_CurrentCulture')current=a.culture;else ui=a.culture;
                return;
            case 'get_TextInfo':return x.textInfo||(x.textInfo=textInfo(c,c.lcid!==127&&x.readOnly));
            case 'get_Parent':
                if(c.lcid===127)return x;
                if(!c.parent)return invariantInfo;
                return x.parent||(x.parent=language(lookup(c.parent),false));
            case 'get_IsNeutralCulture':return +!!c.neutral;
            case 'get_IsReadOnly':return +!!x.readOnly;
            case 'get_Name':case 'ToString':return c.name;
            case 'get_LCID':return c.lcid;
            case 'get_EnglishName':return c.english;
            case 'get_NativeName':return c.native;
            case 'get_TwoLetterISOLanguageName':return c.lang;
            case 'get_ThreeLetterISOLanguageName':return c.iso;
            case 'Equals':return +(a?.culture?.name===c.name);
            case 'Clone':return copyCulture(x,false);
            case 'ReadOnly':return copyCulture(a,true);
            default:return fail('Unknown culture property '+name,'NotSupportedException');
        }
    }
    const badFormat=()=>fail('Invalid date format or input','FormatException');
    const pad=(num,n=2)=>String(num).padStart(n,'0');
    function patterns(fmt,c,off=false){
        if(fmt.length!==1)return [fmt];
        const p=c.patterns;
        if(p[fmt])return p[fmt];
        if(fmt==='y'||fmt==='m')return p[fmt.toUpperCase()];
        if(fmt==='u')return ["yyyy'-'MM'-'dd HH':'mm':'ss'Z'"];
        if(fmt==='s')return ["yyyy'-'MM'-'dd'T'HH':'mm':'ss"];
        if(fmt==='O'||fmt==='o')return ["yyyy'-'MM'-'dd'T'HH':'mm':'ss.fffffff"+(off?'zzz':'K')];
        if(fmt==='R'||fmt==='r')return ["ddd, dd MMM yyyy HH':'mm':'ss 'GMT'"];
        if('fFgGU'.includes(fmt)){
            const days='fFU'.includes(fmt)?p.D:p.d,times='fg'.includes(fmt)?p.t:p.T;
            const out=[];
            for(const day of days)for(const time of times)out.push(day+' '+time);
            return out;
        }
        return badFormat();
    }
    function formats(x,fmt,provider){
        const c=dateLocale(provider),list=[];
        for(const key of fmt||'dDfFgGmMoOrRstTuUyY'){
            for(const item of patterns(key,c))list.push(format(x,key,provider,item));
        }
        return list;
    }
    // Parse both format and input as bounded token streams. Quoted and
    // escaped literals never become a regular expression.
    function tokens(pattern){
        const out=[];
        for(let i=0;i<pattern.length;){
            let t=pattern[i++],n=1;
            if(t==='%'){
                if(i===pattern.length||pattern[i]==='%')badFormat();
                t=pattern[i++];
            }else if(t==='"'||t==="'"){
                let str='';
                while(i<pattern.length&&pattern[i]!==t){
                    if(pattern[i]==='\\')i++;
                    if(i>=pattern.length)badFormat();
                    str+=pattern[i++];
                }
                if(pattern[i++]!==t)badFormat();
                out.push(['',str]);continue;
            }else if(t==='\\'){
                if(i===pattern.length)badFormat();
                out.push(['',pattern[i++]]);continue;
            }else if('ydMhHmsftFzg'.includes(t)){
                while(pattern[i]===t){n++;i++}
            }
            if((t==='F'||t==='f')&&n>7)badFormat();
            out.push([t,n]);
        }
        return out;
    }
    function format(x,fmt,provider,override){
        const off=x.$type===offset;
        let c=dateLocale(provider);
        if(!fmt)fmt=off?c.patterns.d[0]+' '+c.patterns.T[0]+' zzz':'G';
        if(fmt.length===1){
            if(off&&fmt==='U')badFormat();
            if('OoRrsu'.includes(fmt))c=base;
            if(fmt==='U'||off&&'uRr'.includes(fmt))x=instant(utc(x),1);
        }
        checkCalendar(c);
        const p=split(x.ticks),pattern=override??((fmt==='F'||fmt==='U')&&c.fullPattern!=null?c.fullPattern:patterns(fmt,c,off)[0]);
        const items=tokens(pattern),genitive=items.some(([t,n])=>t==='d'&&n<3);
        let out='';
        for(const [t,n] of items){
            switch(t){
                case '':out+=n;break;
                case 'd':out+=n<=2?pad(p.d,n):n===3?c.shortWeek[p.dayOfWeek]:c.week[p.dayOfWeek];break;
                case 'M':{
                    const months=n===3?(genitive&&c.shortGenitive||c.shortMonths):(genitive&&c.genitive||c.months);
                    out+=n<=2?pad(p.m,n):months[p.m-1];break;
                }
                case 'y':out+=pad(n<=2?p.y%100:p.y,n);break;
                case 'g':out+=c.era;break;
                case 't':{const value=p.h<12?c.am:c.pm;out+=n===1?value.slice(0,1):value;break}
                case 'H':out+=pad(p.h,Math.min(n,2));break;
                case 'h':out+=pad(p.h%12||12,Math.min(n,2));break;
                case 'm':out+=pad(p.i,Math.min(n,2));break;
                case 's':out+=pad(p.s,Math.min(n,2));break;
                case 'F':case 'f':{
                    let value=pad(p.frac,7).slice(0,n);
                    if(t==='F'){
                        value=value.replace(/0+$/,'');
                        if(!value&&out.endsWith('.'))out=out.slice(0,-1);
                    }
                    out+=value;break;
                }
                case 'z':case 'K':{
                    if(t==='K'&&!off&&x.kind!==2){if(x.kind===1)out+='Z';break}
                    const z=localZone(x),hours=Math.floor(Math.abs(z)/60);
                    out+=(z<0?'-':'+')+pad(hours,t==='z'&&n===1?1:2);
                    if(n>=3||t==='K')out+=':'+pad(Math.abs(z)%60);
                    break;
                }
                case ':':out+=c.timeSeparator;break;
                case '/':out+=c.dateSeparator;break;
                default:out+=t;
            }
        }
        return out;
    }
    const str=x=>typeof x==='string'?x:x?.values?
        Array.from(x.values.slice(x.first,x.first+x.length),n=>String.fromCharCode(n)).join(''):'';
    function tryFormat(x,[dst,written,fmt,provider]){
        const value=format(x,str(fmt),provider);
        if(dst.length<value.length){S.write(written,0);return 0}
        for(let i=0;i<value.length;i++)S.put(dst.values,dst.first+i,value.charCodeAt(i));
        S.write(written,value.length);return 1;
    }
    function readDate(type,input,form,c,style){
        const off=type===offset,standard=form.length===1;
        if(standard&&'OoRrsu'.includes(form))c=base;
        if(standard&&form==='U'&&off)return null;
        const items=tokens(patterns(form,c,off)[0]);
        let at=0,y,m,d,h=0,i=0,s=0,frac=0,dow,ampm,twelve=false,minutes;
        let zulu=standard&&form==='U';
        if(zulu||standard&&off&&'uRr'.includes(form))minutes=0;
        const digits=(min,max)=>{
            const from=at;
            while(at-from<max&&at<input.length&&input.charCodeAt(at)>=48&&input.charCodeAt(at)<=57)at++;
            return at-from>=min?Number(input.slice(from,at)):NaN;
        };
        const literal=str=>{
            if(input.slice(at,at+str.length)!==str)return false;
            at+=str.length;
            return true;
        };
        function word(list){
            let k=-1,length=0;
            for(let j=0;j<list.length;j++){
                const text=list[j];
                if(text?.length>length&&input.slice(at,at+text.length).toLowerCase()===text.toLowerCase()){
                    length=text.length;k=j;
                }
            }
            at+=length;return k;
        }
        for(let j=0;j<items.length;j++){
            const [t,n]=items[j];
            if(style&4&&t!==' ')while(at<input.length&&/\s/.test(input[at]))at++;
            const number=()=>digits(n===1?1:2,2);
            switch(t){
                case '':if(!literal(n))return null;break;
                case 'd':
                    if(n<=2)d=number();
                    else if((dow=word(n===3?c.shortWeek:c.week))<0)return null;
                    break;
                case 'M':
                    if(n<=2)m=number();
                    else{
                        const full=n>3,gen=full?c.genitive:c.shortGenitive;
                        m=word(full?c.months:c.shortMonths)+1;
                        if(!m&&gen)m=word(gen)+1;
                        if(!m)return null;
                    }
                    break;
                case 'y':
                    y=digits(n,n===1?2:n);
                    if(n<=2){const max=c.cal?.cutoff??c.twoDigitYearMax;y+=100*Math.floor((max-y)/100)}
                    break;
                case 't':ampm=word(n===1?[c.am.slice(0,1),c.pm.slice(0,1)]:[c.am,c.pm]);
                    if(ampm<0&&(c.am&&c.pm))return null;break;
                case 'g':if(word([c.era])<0)return null;break;
                case 'h':case 'H':h=number();twelve=t==='h';break;
                case 'm':i=number();break;
                case 's':s=number();break;
                case '.':if(!literal('.')&&items[j+1]?.[0]!=='F')return null;break;
                case 'F':case 'f':{
                    const p=at,v=digits(t==='F'?0:n,n);
                    frac=v*Math.pow(10,7-at+p);
                    break;
                }
                case 'K':case 'z':{
                    if(t==='K'&&literal('Z')){zulu=true;minutes=0;break}
                    const sign=literal('-')?-1:literal('+')?1:0;
                    if(!sign){
                        if(t==='K')break;
                        return null;
                    }
                    const hh=digits(t==='z'&&n===1?1:2,2);
                    let mm=0;
                    if(t==='K'||n>=3){
                        literal(':');mm=digits(2,2);
                    }
                    if(!bound(mm,0,59)||!bound(hh,0,14))return null;
                    minutes=sign*(hh*60+mm);
                    if(Math.abs(minutes)>840)return null;
                    break;
                }
                case 'Z':if(!literal('Z'))return null;minutes=0;zulu=true;break;
                case ':':if(!literal(c.timeSeparator))return null;break;
                case '/':if(!literal(c.dateSeparator))return null;break;
                default:if(!literal(t))return null;
            }
        }
        if(at!==input.length)return null;
        if(twelve){
            if(h>12)return null;
            h=h%12+(ampm===1?12:0);
        }else if(ampm!=null&&ampm!==+(h>=12))return null;
        if(y==null){
            const today=split(local(clock()).ticks);
            if(m==null&&d==null){
                if(style&8){y=1;m=1;d=1}
                else {m=today.m;d=today.d}
            }
            if(y==null)y=today.y;
        }
        m=m??1;d=d??1;
        if(!bound(y,1,9999)||!bound(m,1,12)||!bound(d,1,months(y,m))||!bound(h,0,23)||
            !bound(i,0,59)||!bound(s,0,59)||!bound(frac,0,9999999))return null;
        const t=civil(y,m,d,h,i,s,frac);
        if(dow!=null&&dow!==split(t).dayOfWeek)return null;
        if(minutes==null){
            if(style&64)minutes=0;
            else if(off||style&16)minutes=zone(t,false);
            else return instant(t,style&32?2:0);
        }
        const absolute=sub(t,minutes*minute);
        if(!valid(absolute))return null;
        if(off)return style&16?withOffset(absolute,0):withOffset(t,minutes);
        return style&16||zulu&&style&128?instant(absolute,1):local(absolute);
    }
    function parse(type,name,args,signature){
        const exact=name.endsWith('Exact'),attempt=name.startsWith('Try');
        const a=args.slice(),output=attempt?a.pop():null;
        const raw=a.shift(),value=exact?a.shift():null;
        const c=dateLocale(a.shift()),flags=a.shift()||0;
        checkCalendar(c);
        if(!bound(flags,0,255)||(flags&96)===96||flags&128&&flags&112||type===offset&&flags&8)
            return fail('Conflicting DateTimeStyles','ArgumentException');
        if(!attempt&&(raw==null||exact&&value==null))return fail('Null date input','ArgumentNullException');
        let input=str(raw),forms=[];
        let style=flags;
        if(!exact)style|=7;
        if(style&1)input=input.trimStart();
        if(style&2)input=input.trimEnd();
        if(exact)forms=Array.isArray(value)?value:[str(value)];
        else if(input){
            const iso="yyyy'-'MM'-'dd";
            for(const prefix of [iso+"'T'",iso+' ','']){
                for(const ending of ['H:mm:ss.FFFFFFF','H:mm:ss','H:mm']){
                    forms.push(prefix+ending+'K',prefix+ending);
                }
            }
            forms.push(iso,"ddd, dd MMM yyyy HH':'mm':'ss 'GMT'",'ddd, d MMM yyyy H:mm:ss Z');
            const days=new Set([...c.patterns.d,...c.patterns.D,'d MMM yyyy','MMMM d, yyyy',c.patterns.d[0].replace(/MM|dd/g,x=>x[0])]);
            for(const date of days){
                forms.push(date);
                for(const time of ['H:mm:ss.FFFFFFF','H:mm:ss','H:mm','h:mm:ss tt','h:mm tt']){
                    forms.push(date+' '+time+'K',date+' '+time);
                }
            }
            forms.push('h:mm:ss tt','h:mm tt','y','M');
            if(input.endsWith(' GMT'))input=input.slice(0,-3)+'Z';
        }
        let result=null;
        if(input)for(const part of forms){
            if(!part)continue;
            try{result=readDate(type,input,part,c,style)}
            catch(e){if(!attempt||!S.catchable(e))throw e}
            if(result)break;
        }
        if(attempt){
            S.write(output,result||constant(type,'MinValue'));
            return +!!result;
        }
        return result||badFormat();
    }
    function threadCulture(value){
        if(value)[current,ui]=value;
        return [current,ui];
    }
    return {call,constant,format,key,hash,threadCulture,defaults:()=>[initial,initial],utcMillis:x=>unixTime(instant(utc(x),1),ms)};
}
