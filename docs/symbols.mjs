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
        op_Multiply:'operator *',op_Division:'operator /',op_Modulus:'operator %',op_UnaryPlus:'unary +',
        op_LessThan:'operator <',op_LessThanOrEqual:'operator <=',op_GreaterThan:'operator >',op_GreaterThanOrEqual:'operator >=',
        op_RightShift:'operator >>',op_LeftShift:'operator <<',op_Increment:'operator ++',op_Decrement:'operator --',
        op_BitwiseAnd:'operator &',op_BitwiseOr:'operator |',op_ExclusiveOr:'operator ^',op_LogicalNot:'operator !',op_OnesComplement:'operator ~'})[name]||name;
};

// The collector and compiler use the same short type name. Constructors are
// written with two dots, e.g. Vector3..ctor. The first dot separates the type.
export function splitCall(call){
    const dot=call.endsWith('..ctor')?call.length-6:call.lastIndexOf('.');
    return dot<1?[call,'']:[call.slice(0,dot),call.slice(dot+1)];
}
const vendors={addresses:'Addressables',srp:'SRP Core',timeline:'Timeline',navigation:'AI Navigation',burst:'Burst',legacy:'XR Legacy Input Helpers',
    xri:'XRI',xri31:'XRI',xri26:'XRI',urp12:'URP',input:'Input System',hands:'XR Hands',ugui:'uGUI',
    urp:'URP',anim:'2D Animation',coreutils:'XR Core Utilities',cine:'Cinemachine',math:'Mathematics',vfx:'Visual Effect Graph',collections:'Collections'};
export function unityReference(refs,key,name){
    if(!Object.hasOwn(refs.types,key))return;
    const core='https://docs.unity3d.com/'+refs.version+'/Documentation/ScriptReference/';
    const info=refs.types[key];
    if(!info)return;
    const [id,stem,links]=info;
    if(name&&!Object.hasOwn(links,name)){
        // XRI's socket reference lists inherited callbacks on the base page.
        if(key==='XR.Interaction.Toolkit.Interactors.XRSocketInteractor'&&
            ['OnDestroy','OnSelectEntering','OnHoverExited'].includes(name))
            return unityReference(refs,'XR.Interaction.Toolkit.Interactors.XRBaseInteractor',name);
        return;
    }
    const suffix=name?links[name]:'';
    if(id==='core')return ['Unity '+refs.version,core+stem+suffix+'.html'];
    const pkg=refs.packages[id],base='https://docs.unity3d.com/Packages/'+pkg+'/api/'+stem;
    const url=suffix.startsWith('.')?base+suffix+'.html':base+'.html'+(suffix?'#'+stem.replace(/\W/g,'_')+'_'+suffix:'');
    return [vendors[id]+' '+pkg.split('@')[1],url];
}

// Return the actual provider and version. Module pages describe a broader
// Unity assembly, so do not label those links as namespace indexes.
export function namespaceReference(refs,name){
    if(name==='Unity.Jobs')return ['Job system manual','https://docs.unity3d.com/'+refs.version+'/Documentation/Manual/job-system-overview.html'];
    if(/^System(?:\.[A-Za-z]+)*$/.test(name))return ['.NET reference','https://learn.microsoft.com/en-us/dotnet/api/'+name.toLowerCase()+'?view=netstandard-2.1'];
    if(!refs.namespaces||!Object.hasOwn(refs.namespaces,name))return;
    const record=refs.namespaces[name];
    if(!record)return;
    const [id,stem]=record;
    if(id==='core')return ['Unity '+stem.replace(/^UnityEngine\./,'').replace(/Module$/,' module'),
        'https://docs.unity3d.com/'+refs.version+'/Documentation/ScriptReference/'+stem+'.html'];
    const pkg=refs.packages[id];
    return [vendors[id]+' '+pkg.split('@')[1]+' API','https://docs.unity3d.com/Packages/'+pkg+'/api/'+stem+'.html'];
}
