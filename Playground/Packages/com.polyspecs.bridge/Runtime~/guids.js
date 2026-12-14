// Canonical 128-bit values for Unity asset metadata and saved overrides.
// No source of randomness is needed for an authored action or binding ID.
function polyGuids(S){
    const empty='00000000-0000-0000-0000-000000000000';
    const value=id=>({$type:'System.Guid',$struct:true,id:id||empty});
    function parse(text,required){
        if(typeof text!=='string')return null;
        let input=text.trim().toLowerCase(),style=input.includes('-')?'d':'n';
        if(input[0]==='{'&&input.endsWith('}')){style='b';input=input.slice(1,-1)}
        if(input[0]==='('&&input.endsWith(')')){style='p';input=input.slice(1,-1)}
        if(required&&style!==required.toLowerCase())return null;
        if(style==='n'&&/^[0-9a-f]{32}$/.test(input))
            input=[input.slice(0,8),input.slice(8,12),input.slice(12,16),input.slice(16,20),input.slice(20)].join('-');
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input))return null;
        return value(input);
    }
    function format(x,style){
        const id=x.id;
        switch((style||'d').toLowerCase()){
            case 'd':return id;
            case 'n':return id.replace(/-/g,'');
            case 'b':return '{'+id+'}';
            case 'p':return '('+id+')';
            case 'x':{
                const parts=id.split('-'),bytes=(parts[3]+parts[4]).match(/../g);
                return '{0x'+parts.slice(0,3).join(',0x')+',{0x'+bytes.join(',0x')+'}}';
            }
        }
        throw S.exception('Unknown Guid format');
    }
    function call(name,target,args){
        const [a,b]=args,x=S.get(target);
        if(name==='ToString')return format(x,a);
        if(name==='op_Equality'||name==='op_Inequality')return +((a.id===b.id)===(name==='op_Equality'));
        if(name==='Equals')return +(a?.$type===x.$type&&a?.id===x.id);
        const item=parse(a,name==='ParseExact'?b:null);
        if(name==='TryParse'){S.write(b,item||value());return +!!item}
        if(!item)throw S.exception('Invalid Guid. Use a D, N, B or P string.');
        if(target?.$ref)S.write(target,item);
        return item;
    }
    return {call,value,parse,format};
}
