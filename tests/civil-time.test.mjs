import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

const D='System.DateTime',O=D+'Offset',T='System.TimeSpan';
const text=n=>n.toString();
function sample(instant=0){
    const s=polyScene({v:1,nodes:[],scheduling:true,int64:true,civilTime:{}},[],{utcMillis:()=>instant});
    const get=(target,method,...args)=>s.call(typeof target==='string'?target:target.$type,method,
        typeof target==='string'?null:target,args);
    const ticks=x=>s.i64.string(x);
    const iso=x=>get(x,'ToString','O');
    return {s,get,iso,ticks};
}
test('the same calendar test exercises C# overloads and the signed Lens, including culture and Span<Char>',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/calendar.json'));
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.signatureVerified,true);
    assert.equal(proof.errors,0);
    assert(proof.checkpoints.includes('Calendar contracts | 49 checks, ticks, calendars, timestamps, culture and offsets PASS'));
});
test('clock instant and positive and negative Unix timestamps keep the seventh fractional digit',()=>{
    const {get,iso,ticks}=sample(1234567890123);
    const t=get(D,'get_UtcNow');
    assert.equal(iso(t),'2009-02-13T23:31:30.1230000Z');
    assert.equal(ticks(t.ticks),'633701646901230000');
    const x=get(O,'FromUnixTimeMilliseconds',0);
    for(const delta of [-10000001,-10000000,-10001,-10000,-9999,-1,0,1,9999,10000,10000001]){
        const result=get(x,'AddTicks',delta);
        assert.equal(get(result,'ToUnixTimeMilliseconds'),Math.floor(delta/10000));
        assert.equal(get(result,'ToUnixTimeSeconds'),Math.floor(delta/1e7));
        assert.equal(get(result,'Subtract',x).ticks,delta);
    }
    assert.equal(iso(get(x,'AddTicks',-1)),'1969-12-31T23:59:59.9999999+00:00');
    assert.throws(()=>get(O,'FromUnixTimeMilliseconds',253402300800000));
});
test('Gregorian boundaries cycle through the full supported year range',()=>{
    const {s,get,iso,ticks}=sample();
    for(let y=1;y<10000;y+=19)for(const m of [1,2,3,6,10,12]){
        const date=new Date(0);
        date.setUTCFullYear(y,m,0);
        const d=date.getUTCDate();
        assert.equal(get(D,'DaysInMonth',y,m),d);
        const last=get(D,'.ctor',y,m,d,23,59,59,999);
        const value=get(last,'AddTicks',9999);
        assert.equal(get(value,'get_Year'),y);
        assert.equal(get(value,'get_Month'),m);
        assert.equal(get(value,'get_Day'),d);
        assert.equal(get(value,'get_DayOfWeek'),date.getUTCDay());
        assert.equal(iso(value),date.toISOString().slice(0,10)+'T23:59:59.9999999');
        const expected=(BigInt(date.getTime())+86400000n)*10000n+621355968000000000n-1n;
        assert.equal(ticks(value.ticks),text(expected));
    }
    const max=s.civil.constant(D,'MaxValue');
    assert.equal(iso(max),'9999-12-31T23:59:59.9999999');
    assert.equal(iso(get(D,'.ctor',0)),'0001-01-01T00:00:00.0000000');
    for(const f of [()=>get(max,'AddTicks',1),()=>get(D,'.ctor',1900,2,29),()=>get(D,'.ctor',1,1,1,24,0,0)])
        assert.throws(f,e=>e.$type==='System.ArgumentOutOfRangeException');
});
test('different offsets compare and hash by instant and round trip through local file time and binary',()=>{
    const {s,get,iso,ticks}=sample();
    const utc=get(O,'FromUnixTimeMilliseconds',1710062289123);
    for(const minutes of [-840,-480,-210,0,60,330,345,570,840]){
        const t=get(utc,'ToOffset',get(T,'FromMinutes',minutes));
        assert(get(t,'Equals',utc));
        assert.equal(get(utc,'GetHashCode'),get(t,'GetHashCode'));
        assert.equal(get(t,'EqualsExact',utc),+(minutes===0));
        const parsed=get(O,'ParseExact',iso(t),'O',null);
        assert.equal(iso(parsed),iso(t));
        assert.equal(ticks(get(t,'get_UtcTicks')),ticks(utc.ticks));
        const local=get(t,'get_LocalDateTime');
        const restored=get(D,'FromBinary',get(local,'ToBinary'));
        assert.equal(ticks(get(restored,'ToUniversalTime').ticks),ticks(utc.ticks));
        assert.equal(get(t,'ToFileTime').toString(),get(local,'ToFileTime').toString());
        assert.equal(s.civil.hash(utc),s.civil.hash(t));
    }
    assert.throws(()=>get(utc,'ToOffset',get(T,'FromSeconds',30)));
    assert.throws(()=>get(utc,'ToOffset',get(T,'FromHours',15)));
});
test('custom and standard parsing reject overflow and trailing text without leaving stale out values',()=>{
    const {get,s,iso}=sample();
    const holder=[get(D,'get_UtcNow')],out=s.ref(holder,0);
    for(const input of ['2000-02-30','2023-02-29','0000-01-01','2010-01-01x','x','','2020-01-01T24:30']){
        assert.equal(get(D,'TryParse',input,out),0,input);
        assert.equal(holder[0].ticks,0);
    }
    const t=get(D,'ParseExact','2024.02.29 10:24:19 PM','yyyy.MM.dd hh:mm:ss tt',null);
    assert.equal(iso(t),'2024-02-29T22:24:19.0000000');
    assert.equal(get(t,'ToString',"ddd, dd MMM yyyy 'at' HH:mm:ss.FFF"),'Thu, 29 Feb 2024 at 22:24:19');
    assert.equal(iso(get(D,'Parse','2020-01-01T04:00:00.0123+04:00',null,16)),'2020-01-01T00:00:00.0123000Z');
    assert.equal(iso(get(D,'ParseExact','19991231','yyyyMMdd',null)),'1999-12-31T00:00:00.0000000');
    assert.throws(()=>get(D,'Parse','2024-02-30'),e=>e.$type==='System.FormatException');
    assert.throws(()=>get(D,'TryParse','1999-03-31',null,96,out),e=>e.$type==='System.ArgumentException');
});
test('months clamp at leap boundaries and OLE dates preserve the special negative fraction rule',()=>{
    const {get,iso}=sample();
    const leap=get(D,'.ctor',2000,2,29);
    assert.equal(iso(get(leap,'AddMonths',-13)).slice(0,10),'1999-01-29');
    assert.equal(iso(get(leap,'AddYears',100)).slice(0,10),'2100-02-28');
    for(const d of [-100001.875,-1234.5,-2.25,-1,0,.125,1,100000.25])
        assert.equal(get(get(D,'FromOADate',d),'ToOADate'),d);
});
