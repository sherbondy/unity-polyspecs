// Typed calls only. The independent player records values, exception
// types and destination buffers before the Simulator gets the same calls.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const scalar={
    Boolean:'true',Char:"'M'",SByte:'(sbyte)31',Byte:'(byte)75',
    Int16:'(short)38',UInt16:'(ushort)91',Int32:'17',UInt32:'83U',
    Int64:'68L',UInt64:'111UL',Single:'90.5f',Double:'93.5',
    Decimal:'64.50m',DateTime:'Stamp',String:'"37"'
};
const integer=['SByte','Byte','Int16','UInt16','Int32','UInt32','Int64','UInt64'];
const radix=['Byte','Int16','Int32','Int64'];
const valid={Boolean:'" True "',Char:'"Ω"',String:'"ñβ"',DateTime:'"2024-02-29 13:17:29"',
    Single:'" 1.25e-2 "',Double:'" -1.5e20 "',Decimal:'"1,236.7500"'};
const operands={String:'"not a number"',Boolean:'"yes"',Char:'"AB"',DateTime:'"2023-02-29"'};
const codes=[...Object.keys(scalar),'Object','Empty','DBNull'];
const options='Base64FormattingOptions';
const script=[];
function add(name,types,parameters,result,expr){
    const id=name+'('+types.join(',')+')->'+result;
    script.push({id,expr:expr??('Convert.'+name+'('+parameters.join(', ')+')')});
}
function convert(to,from,arg,parameter=null){
    add('To'+to,parameter?[from,'IFormatProvider']:[from],parameter?[arg,parameter]:[arg],to);
}
for(const [to] of Object.entries(scalar)){
    for(const [from,seed] of Object.entries(scalar)){
        const value=from==='String'?valid[to]??seed:seed;
        convert(to,from,value);
        if(to==='String'||from==='String')convert(to,from,value,'Inv');
    }
    convert(to,'Object','(object)'+(valid[to]??'25.5'));
    convert(to,'Object','(object)'+(to==='DateTime'?'Stamp':'(short)45'),'Inv');
    if(integer.includes(to))add('To'+to,['String','Int32'],['"0x2d"','16'],to);
    if(radix.includes(to))add('ToString',[to,'Int32'],[scalar[to],'2'],'String');
}
function change(byCode,withProvider,value,dest){
    const params=[value,byCode?'TypeCode.'+dest:'typeof('+dest+')'];
    const types=['Object',byCode?'TypeCode':'Type'];
    if(withProvider){types.push('IFormatProvider');params.push('Inv')}
    add('ChangeType',types,params,'Object');
}
for(const code of codes){
    const value=valid[code]??'42.5';
    change(true,false,value,code);
    change(true,true,'null',code);
    if(code!=='Empty'){
        change(false,false,value,code);
        change(false,true,'null',code);
    }
}
for(const value of [...Object.values(scalar),'null','new object()','DBNull.Value','DayOfWeek.Monday']){
    add('GetTypeCode',['Object'],[value],'TypeCode');
    add('IsDBNull',['Object'],[value],'Boolean');
}
const b64='ToBase64String';
add(b64,['Byte[]'],['payload'],'String');
add(b64,['Byte[]',options],['payload','Breaks'],'String');
add(b64,['Byte[]','Int32','Int32'],['payload','3','9'],'String');
add(b64,['Byte[]','Int32','Int32',options],['payload','1','75','Breaks'],'String');
add(b64,['ReadOnlySpan' + '`' + '1<Byte>',options],['new ReadOnlySpan<byte>(payload,1,60)','Breaks'],'String');
add('FromBase64String',['String'],['" I C A g \\r\\nAA== "'],'Byte[]');
add('FromBase64CharArray',['Char[]','Int32','Int32'],['"!w79d!".ToCharArray()','1','4'],'Byte[]');
for(const flag of [false,true]){
    const types=['Byte[]','Int32','Int32','Char[]','Int32'];
    if(flag)types.push(options);
    add('ToBase64CharArray',types,[],'Int32','WriteChars('+flag+')');
}
for(const kind of ['String','Chars','Encode']){
    const source=kind==='Encode'?'Byte':'Char';
    const target=kind==='Encode'?'Char':'Byte';
    const types=[kind==='String'?'String':'ReadOnlySpan'+'`'+'1<'+source+'>',
        'Span'+'`'+'1<'+target+'>','Int32&'];
    if(kind==='Encode')types.push(options);
    for(const size of [0,2,4,32])add(kind==='Encode'?'TryToBase64Chars':'TryFromBase64'+kind,types,[],
        'Boolean','Try'+kind+'('+size+')');
}
const distinct=()=>new Set(script.map(x=>x.id));
assert.equal(distinct().size,314);
for(const to of Object.keys(scalar)){
    for(const arg of ['null',operands[to]??'"xyz"'])convert(to,'String','(string)'+arg);
    for(const arg of ['null','DBNull.Value','DayOfWeek.Friday'])convert(to,'Object','(object)'+arg,'Inv');
    if(integer.includes(to)){
        for(const arg of ['-1.5','-0.5','0.5','1.5','2.5','Double.PositiveInfinity','Double.NaN','1e38'])
            convert(to,'Double',arg);
        for(const arg of ['-2.5m','-1.5m','0.5000000000000001m','Decimal.MaxValue'])convert(to,'Decimal',arg);
        for(const arg of ['1UL<<63','UInt64.MaxValue'])convert(to,'UInt64',arg);
        for(const arg of ['~0L','Int64.MinValue','Int64.MaxValue'])convert(to,'Int64',arg);
        for(const arg of ['long.MaxValue','int.MinValue','UInt32.MaxValue','7.5m','-1.2f'])
            convert(to,'Object','(object)'+arg);
        for(const [s,base] of [['0xffffffff',16],['ffffffffffffffff',16],['-1',16],['100',8],['-128',10],['1',3],['',10],['101x',2]])
            add('To'+to,['String','Int32'],[JSON.stringify(s),String(base)],to);
    }
}
for(const [k,n] of [['Byte','Byte.MaxValue'],['Int16','(short)-11'],['Int32','-1234'],['Int64','Int64.MinValue']])
    for(const base of [2,8,10,16,7])add('ToString',[k,'Int32'],[n,String(base)],'String');
for(const k of ['Single','Double','Decimal']){
    convert(k,'String','"1.234,50"','German');
    convert('String',k,'-'+scalar[k],'German');
    convert(k,'UInt64','UInt64.MaxValue');
}
for(const x of ['null','""','"AA="','"--"','"abcd"','"1 \\n2\\t3\\r4"','"A==="','"::::::::"'])
    add('FromBase64String',['String'],[x],'Byte[]');
for(const to of ['Boolean','Int64','Double','Decimal','Char','DateTime','String','Object']){
    for(const x of ['(sbyte)-1','-2147483648','45.5','DBNull.Value','DayOfWeek.Tuesday','Stamp','new object()']){
        change(true,true,x,to); change(false,true,x,to);
    }
}
// Erased types, flags, managed conversion methods and fallback order.
for(const seed of ['new Reading(3)','Bits.A|Bits.B','Signed.Loss','new Report()','new Caption()']){
    for(const to of Object.keys(scalar))convert(to,'Object','(object)('+seed+')','Inv');
    add('GetTypeCode',['Object'],[seed],'TypeCode');
    add('IsDBNull',['Object'],[seed],'Boolean');
    change(true,false,seed,'Int32');
    change(false,true,seed,'String');
}
for(const [v,t] of [['new Reading(3)','Version'],['new Reading(4)','Reading'],['new Report()','Report'],
    ['null','Signed'],['null','int?'],['null','Report'],['new Caption()','Object'],['Signed.Loss','SByte'],
    ['Signed.Loss','Signed'],['Bits.A','Enum'],['6','Signed'],['DBNull.Value','DBNull']])change(false,true,v,t);
for(const [v,t] of [['1','Int32'],['Stamp','DateTime'],['"note"','String'],['Signed.Gain','Signed'],
                    ['new Caption()','Caption'],['true','Boolean']])
    add('ChangeType',['Object','Type','IFormatProvider'],[],'Object','Same('+v+',typeof('+t+'))');
add('ToInt32',['Object'],[],'Int32','Box()');
for(const s of ['new Reading(4)','new Report()','new Caption()','(string)null'])
    convert('String','Object','(object)'+s);
export const cases=Object.freeze(script.map(Object.freeze));
export const signatures=[...distinct()].sort();
export function emit(part=24){
    const blocks=[];
    for(let i=0;i<cases.length;i+=part){
        const calls=cases.slice(i,i+part).map((q,j)=>'            case '+(i+j)+': return '+q.expr+';').join('\n');
        blocks.push('    object Group'+blocks.length+'(int index)\n    {\n        switch(index)\n        {\n'+calls+
            '\n            default: throw new ArgumentException();\n        }\n    }');
    }
    return '// Generated by tools/conversion-cases.mjs. Run with --write to refresh.\n'+
        'using System;\n\npublic sealed partial class AlloyTrial\n{\n'+
        '    public const int Count='+cases.length+';\n'+
        '    object Execute(int index)\n    {\n        switch(index/'+part+')\n        {\n'+
        blocks.map((_,i)=>'            case '+i+': return Group'+i+'(index);').join('\n')+
        '\n            default: throw new ArgumentException();\n        }\n    }\n'+blocks.join('\n')+'\n}\n';
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
    assert.deepEqual(process.argv.slice(2),['--write']);
    writeFileSync(new URL('../Validation/Players/Alloy/Runtime/AlloyCalls.cs',import.meta.url),emit());
}
