// Runtime keys are emitted by the compiler without a UnityEngine prefix.
// Keep the original key for lookups, including nested types and generic arity.
export const qualified=key=>/^(Unity|UnityEngine|UnityEditor|PolySpecs|System|TMPro)\./.test(key)?key:'UnityEngine.'+key;
export const namespace=key=>qualified(key).slice(0,qualified(key).lastIndexOf('.'));
export const namespacePath=ns=>'/bindings/'+ns.toLowerCase().replaceAll('.','-')+'/';
export const memberName=key=>key.replace(/^(get|set|add|remove)_/,'');
export const display=key=>key.replaceAll('+','.').replace(/\x60(\d+)/g,(_,n)=>'<'+Array.from({length:+n},(_,i)=>n==='1'?'T':'T'+(i+1)).join(', ')+'>');
export const typeLabel=key=>display(key.slice(key.lastIndexOf('.')+1));
export const memberLabel=(key,name)=>{
    if(name==='.ctor')return 'new '+typeLabel(key).split('.').at(-1);
    if(name==='Item')return 'this[…]';
    return ({op_Equality:'operator ==',op_Inequality:'operator !=',op_Implicit:'implicit',op_Explicit:'explicit',
        op_UnaryNegation:'unary −',op_Subtraction:'operator −',op_Addition:'operator +',
        op_Multiply:'operator *',op_Division:'operator /'})[name]||name;
};
