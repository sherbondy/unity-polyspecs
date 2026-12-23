// Optional Gregorian calendar and culture-specific format providers. Use the
// same tick math, locale tables and date parser as DateTime/DateTimeOffset.
function polyCalendars(S,tools){
    const {base,current,checkCalendar,split,instant,plus,civil,leap,months,patterns,max,bound,fail}=tools;
    const prefix='System.Globalization.',gregorian=prefix+'GregorianCalendar',dtf=prefix+'DateTimeFormatInfo';
    const argument=(msg,type='ArgumentException')=>fail(msg,type);
    const ensure=a=>{if(a==null)argument('Missing argument','ArgumentNullException');return a};
    function edit(o){
        if(o.readOnly)argument('The instance is read-only','InvalidOperationException');
    }
    function range(n,lo,hi){
        if(!bound(n,lo,hi))fail('Value outside '+lo+'..'+hi);
        return n;
    }
    function calendar(id=1,cutoff=2029,readOnly=false){
        if(![1,2,9,10,11,12].includes(id))fail('Unknown Gregorian calendar type');
        return {$type:gregorian,id,cutoff,readOnly};
    }
    function check(cal){
        if(ensure(cal).$type!==gregorian)argument('A Gregorian calendar is required','NotSupportedException');
        return cal;
    }
    function week(p,rule,first){
        range(rule,0,2);range(first,0,6);
        // Work in zero-based day-of-year space. Full/four-day weeks can
        // start in the prior Gregorian year, even at the DateTime minimum.
        const origin=(p.dayOfWeek-(p.dayOfYear-1)%7+7)%7;
        const previous=(origin-first+7)%7;
        const start=rule===0||!previous||rule===2&&previous<=3?-previous:7-previous;
        if(p.dayOfYear>start)return 1+Math.floor((p.dayOfYear-1-start)/7);
        return week({y:p.y-1,dayOfWeek:(origin+6)%7,dayOfYear:leap(p.y-1)?366:365},rule,first);
    }
    function greg(name,x,args){
        const [a,b,d,e]=args;
        switch(name){
            case '.ctor':return calendar(a);
            case 'get_CalendarType':return x.id;
            case 'set_CalendarType':edit(x);x.id=calendar(a).id;return;
            case 'get_MinSupportedDateTime':return instant();
            case 'get_MaxSupportedDateTime':return instant(max);
            case 'get_AlgorithmType':return 1; // SolarCalendar
            case 'get_IsReadOnly':return +x.readOnly;
            case 'ReadOnly':return check(a).readOnly?a:{...a,readOnly:true};
            case 'Clone':return {...x,readOnly:false};
            case 'get_Eras':return [1];
            case 'get_TwoDigitYearMax':return x.cutoff;
            case 'set_TwoDigitYearMax':edit(x);x.cutoff=range(a,99,9999);return;
            case 'ToFourDigitYear':
                range(a,0,9999);
                return a>=100?a:a+100*Math.floor((x.cutoff-a)/100);
            case 'ToDateTime':
                range(args[7]??1,0,1);
                return instant(civil(a,b,d,e,args[4],args[5],range(args[6],0,999)*10000));
        }
        if(name.startsWith('Add')){
            const value=plus(a,name==='AddWeeks'?'AddDays':name,name==='AddWeeks'?7*b:b);
            return instant(value.ticks);
        }
        if(a?.ticks!==undefined){
            const p=split(a.ticks);
            switch(name){
                case 'GetEra':return 1;
                case 'GetDayOfWeek':return p.dayOfWeek;
                case 'GetDayOfYear':return p.dayOfYear;
                case 'GetDayOfMonth':return p.d;
                case 'GetMonth':return p.m;
                case 'GetYear':return p.y;
                case 'GetHour':return p.h;
                case 'GetMinute':return p.i;
                case 'GetSecond':return p.s;
                case 'GetMilliseconds':return Math.floor(p.frac/10000);
                case 'GetWeekOfYear':return week(p,b,d);
            }
        }
        range(a,1,9999);
        if(name==='IsLeapDay'){
            range(e??1,0,1);range(b,1,12);range(d,1,months(a,b));
            return +(b===2&&d===29);
        }
        if(name==='IsLeapMonth'||name==='GetDaysInMonth'){
            range(d??1,0,1);range(b,1,12);
            return name==='GetDaysInMonth'?months(a,b):0;
        }
        range(b??1,0,1);
        switch(name){
            case 'GetLeapMonth':return 0;
            case 'IsLeapYear':return +leap(a);
            case 'GetDaysInYear':return leap(a)?366:365;
            case 'GetMonthsInYear':return 12;
        }
        argument('Unsupported calendar method '+name,'NotSupportedException');
    }
    const dayFields={DayNames:'week',AbbreviatedDayNames:'shortWeek',ShortestDayNames:'minWeek'};
    const monthFields={AbbreviatedMonthNames:'shortMonths',MonthNames:'months',
        MonthGenitiveNames:'genitive',AbbreviatedMonthGenitiveNames:'shortGenitive'};
    const patternFields={LongDatePattern:'D',ShortDatePattern:'d',LongTimePattern:'T',ShortTimePattern:'t',
        MonthDayPattern:'M',YearMonthPattern:'Y',RFC1123Pattern:'R',SortableDateTimePattern:'s',UniversalSortableDateTimePattern:'u'};
    const fields={AMDesignator:'am',PMDesignator:'pm',DateSeparator:'dateSeparator',
        TimeSeparator:'timeSeparator',FirstDayOfWeek:'firstDay',CalendarWeekRule:'weekRule',NativeCalendarName:'calendarName'};
    const copyNames=(a,count)=>{
        if(ensure(a).length!==count)argument('Expected '+count+' names');
        if(a.some((item,i)=>item==null&&(i<12||count!==13)))argument('Missing localized name','ArgumentNullException');
        return a.slice();
    };
    function dates(c,readOnly,old){
        checkCalendar(c);
        const cal=old?{...old,readOnly}:calendar(c.calendarId,c.twoDigitYearMax,readOnly);
        const patterns={...c.patterns};
        return {$type:dtf,readOnly,culture:{...c,patterns,cal,
            minWeek:c.minWeek||c.week.map(s=>s.slice(0,2)),firstDay:c.firstDay??0,weekRule:c.weekRule??0,
            calendarName:c.calendarName??'Gregorian Calendar',abbrevEra:c.abbrevEra??'AD'}};
    }
    const invariant=dates(base,true);
    function from(c){
        if(c?.$type===dtf)return c;
        if(!c?.culture)c=current();
        return c.dateFormat||(c.dateFormat=dates(c.culture,c.readOnly));
    }
    function clone(x,ro=false){return dates(x.culture,ro,x.culture.cal)}
    function culture(x,name,a){
        if(name==='get_DateTimeFormat')return from(x);
        if(name==='get_Calendar')return from(x).culture.cal;
        if(name==='get_OptionalCalendars')return [greg('Clone',from(x).culture.cal,[])];
        if(name==='GetFormat')return a===dtf?from(x):a===prefix+'NumberFormatInfo'?S.numbers?.cultureFormat(x)||null:null;
        edit(x);
        if(ensure(a).$type!==dtf)argument('Expected a DateTimeFormatInfo');
        x.dateFormat=a;
    }
    const pick=c=>c.dateFormat?.culture||c.culture;
    function info(name,x,args){
        const [a,b]=args,c=x?.culture;
        switch(name){
            case '.ctor':return dates(base,false);
            case 'get_IsReadOnly':return +x.readOnly;
            case 'ReadOnly':return ensure(a).readOnly?a:clone(a,true);
            case 'get_CurrentInfo':return from(current());
            case 'get_InvariantInfo':return invariant;
            case 'GetInstance':return from(a);
            case 'GetFormat':return a===dtf?x:null;
            case 'Clone':return clone(x);
            case 'get_FullTimeSpanPositivePattern':case 'get_FullTimeSpanNegativePattern':
                return (name==='get_FullTimeSpanNegativePattern'?"'-'":"")+"d':'h':'mm':'ss'"+c.decimal+"'FFFFFFF";
            case 'get_Calendar':return c.cal;
            case 'set_Calendar':
                edit(x);check(a);
                if(a.id!==(c.calendarId??1))fail('Calendar is not optional for this culture');
                c.cal=a;return;
            case 'GetDayName':return c.week[range(a,0,6)];
            case 'GetShortestDayName':return c.minWeek[range(a,0,6)];
            case 'GetAbbreviatedDayName':return c.shortWeek[range(a,0,6)];
            case 'GetMonthName':return c.months[range(a,1,13)-1]??'';
            case 'GetAbbreviatedMonthName':return c.shortMonths[range(a,1,13)-1]??'';
            case 'GetAbbreviatedEraName':range(a,0,1);return c.abbrevEra;
            case 'GetEraName':range(a,0,1);return c.era;
            case 'GetEra':return [c.era,c.abbrevEra,'AD'].some(k=>k&&k.toLowerCase()===ensure(a).toLowerCase())?1:-1;
            case 'GetAllDateTimePatterns':{
                const keys='dDfFgGmMoOrRstTuUyY',key=a==null?keys:String.fromCharCode(a),out=[];
                if(!keys.includes(key))argument('Invalid date format');
                for(const k of key)out.push(...patterns(k,c));
                return out;
            }
            case 'SetAllDateTimePatterns':{
                edit(x);const key=String.fromCharCode(b);
                if(!ensure(a).length||a.some(x=>x==null)||!'dDtTyY'.includes(key))argument('Invalid pattern list');
                c.patterns[key==='y'?'Y':key]=a.slice();
                if(key==='y'||key==='Y')c.patterns.y=a.slice();
                if(key==='D'||key==='T')delete c.fullPattern;
                return;
            }
            case 'get_FullDateTimePattern':return c.fullPattern??c.patterns.D[0]+' '+c.patterns.T[0];
            case 'set_FullDateTimePattern':edit(x);c.fullPattern=ensure(a);return;
        }
        const k=name.slice(4),set=name.startsWith('set_');
        if(set)edit(x);
        if(dayFields[k]||monthFields[k]){
            const f=dayFields[k]||monthFields[k];
            if(!set)return (c[f]||c[f==='genitive'?'months':'shortMonths']).slice();
            c[f]=copyNames(a,dayFields[k]?7:13);return;
        }
        if(patternFields[k]){
            const key=patternFields[k];
            if(!set)return patterns(key,c)[0];
            ensure(a);
            const list=c.patterns[key].slice(),pos=list.indexOf(a);
            if(pos>=0)[list[pos],list[0]]=[list[0],a];else list.unshift(a);
            c.patterns[key]=key==='M'?[a]:list;
            if(key==='Y')c.patterns.y=list;
            if(key==='D'||key==='T')delete c.fullPattern;
            return;
        }
        const f=fields[k];
        if(!f)argument('Unknown date property '+name,'NotSupportedException');
        if(!set)return c[f];
        c[f]=f==='weekRule'?range(a,0,2):f==='firstDay'?range(a,0,6):ensure(a);
    }
    return {info,greg,check,culture,pick,clone};
}
