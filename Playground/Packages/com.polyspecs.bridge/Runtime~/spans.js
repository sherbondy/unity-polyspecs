// Array-backed views. Span copies share their backing storage. Writes use
// the same checked reference and numeric conversions as array access.
function polySpans(M,S){
    function range(size,first,length){
        if(!Number.isInteger(first)||!Number.isInteger(length)||first<0||length<0||first>size-length)
            throw S.exception('Span range outside array');
    }
    function view(type,values,first,length,source){
        return {$type:type,$struct:true,values,first,length,source:source??values};
    }
    function item(view,i){
        range(view.length,i,1);
        return S.ref(view.values,view.first+i);
    }
    function move(src,dst){
        if(src.length>dst.length)return 0;
        const reverse=src.values===dst.values&&dst.first>src.first;
        for(let i=0;i<src.length;i++){
            S.step();
            const j=reverse?src.length-1-i:i;
            S.put(dst.values,dst.first+j,src.values[src.first+j]);
        }
        return 1;
    }
    return function(type,name,target,args,element,zero){
        const x=S.get(target),[a,b,c]=args;
        switch(name){
            case 'get_Empty':return view(type,null,0,0);
            case '.ctor':case 'AsSpan':case 'op_Implicit':{
                if(a?.$type&&a.$type.startsWith('System.Span'))return view(type,a.values,a.first,a.length,a.source);
                if(a!=null&&!Array.isArray(a)&&typeof a!=='string')throw S.exception('Managed span storage required');
                const n=a?.length||0,first=b??0,length=c??n-first;
                range(n,first,length);
                let values=a;
                if(typeof a==='string'){
                    values=S.array(n,0);
                    for(let i=0;i<n;i++){S.step();values[i]=a.charCodeAt(i)}
                }
                const value=view(type,values,first,length,a);
                if(target?.$ref)S.write(target,value);
                else if(x)Object.assign(x,value);
                return value;
            }
            case 'get_Length':return x.length;
            case 'get_IsEmpty':return +!x.length;
            case 'op_Equality':case 'op_Inequality':{
                const same=(a.source??a.values)===(b.source??b.values)&&a.first===b.first&&a.length===b.length;
                return +(same===(name==='op_Equality'));
            }
            case 'get_Item':return item(x,a);
            case 'Slice':{
                const length=b??x.length-a;
                range(x.length,a,length);return view(type,x.values,x.first+a,length,x.source);
            }
            case 'ToArray':{
                const result=S.array(x.length,null);
                for(let i=0;i<x.length;i++){S.step();result[i]=M.copy(x.values[x.first+i])}
                return result;
            }
            case 'CopyTo':if(!move(x,a))throw S.exception('Span destination too short');return;
            case 'TryCopyTo':return move(x,a);
            case 'Fill':case 'Clear':
                for(let i=0;i<x.length;i++){S.step();S.put(x.values,x.first+i,name==='Fill'?a:zero)}
                return;
            case 'GetEnumerator':return {$type:type+'+Enumerator',$struct:true,span:x,index:-1};
            case 'MoveNext':return +(++x.index<x.span.length);
            case 'get_Current':return item(x.span,x.index);
            case 'ToString':{
                if(element!=='System.Char')return type.slice(0,-2)+'<'+element+'>['+x.length+']';
                let s='';
                for(let i=0;i<x.length;i++){S.step();s+=String.fromCharCode(x.values[x.first+i])}
                return s;
            }
        }
        throw S.exception('Unsupported span call '+name);
    };
}
