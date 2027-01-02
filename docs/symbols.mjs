import {textSources} from './textcore-sources.mjs';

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
const vendors={addresses:'Addressables',srp:'SRP Core',srp175:'SRP Core',timeline:'Timeline',navigation:'AI Navigation',burst:'Burst',legacy:'XR Legacy Input Helpers',
    ar:'AR Foundation',xri:'XRI',xri31:'XRI',xri26:'XRI',urp12:'URP',input:'Input System',hands:'XR Hands',ugui:'uGUI',
    urp:'URP',anim:'2D Animation',coreutils:'XR Core Utilities',cine:'Cinemachine',math:'Mathematics',vfx:'Visual Effect Graph',collections:'Collections'};
export const unityLabel=version=>version==='6000.7'?'Unity 6.7 LTS':'Unity '+version.replace(/^6000\./,'6.');
// Some public contracts only have entries in Unity's reference source.
// Pin line anchors to the same revision as the binding directory.
export const sourceRoot='https://github.com/Unity-Technologies/UnityCsReference/blob/5806a4be2e81a3112ff65fa25835b23efbd4d0a8/';
const sourceOnly={
    ResourcesAPIInternal:['Runtime/Export/Resources/Resources.bindings.cs',45,
        {FindObjectsOfTypeAll:50,FindShaderByName:53,Load:57,LoadAll:60,LoadAsyncInternal:66,UnloadAsset:69}],
    'UIElements.IDragAndDropData':['Modules/UIElements/Core/DragAndDrop/IDragAndDrop.cs',19,
        {GetGenericData:21,userData:22,unityObjectReferences:23,entityIds:24,paths:25}],
    'Animations.AnimationPlayableExtensions':['Modules/Animation/ScriptBindings/AnimationPlayableExtensions.bindings.cs',17,{SetAnimatedProperties:20}],
    'IntegratedSubsystemDescriptor\x601':['Modules/Subsystems/IntegratedSubsystemDescriptor.bindings.cs',43,{Create:53}],
    'InputForUI.PointerEvent':['Modules/InputForUI/Events/PointerEvent.cs',14,{eventSource:227}],
    'InputForUI.Event':['Modules/InputForUI/Events/Event.cs',20,{From:141}],
    'InputForUI.EventProvider':['Modules/InputForUI/Provider/EventProvider.cs',18,{Dispatch:84}],
    'SubsystemsImplementation.SubsystemDescriptorWithProvider\x602':['Modules/Subsystems/SubsystemDescriptorWithProvider.cs',25,{Create:32}],
    'UIElements.PointerDeviceState':['Modules/UIElements/Core/Events/PointerDeviceState.cs',13,{GetTrackedState:317}],
    'UIElements.WorldSpaceInput':['Modules/UIElements/Core/GameObjects/WorldSpaceInput.cs',17,
        {Pick3D:65,PickAll3D:78,PickElement3D:176,PickDocument3D:279}],
    'UIElements.UQueryState\x601+Enumerator':['Modules/UIElements/Core/UQuery.cs',437,{Current:452,MoveNext:458,Reset:464,Dispose:470}],
    'GUI+Scope':['Modules/IMGUI/GUI.cs',6416,{Dispose:6439}],
    'GUI+ClipScope':['Modules/IMGUI/GUI.cs',6650,{'.ctor':6653}],
    'SubsystemsImplementation.SubsystemWithProvider\x603':['Modules/Subsystems/SubsystemWithProvider.cs',87,{subsystemDescriptor:96}],
    TrackedReference:['Runtime/Export/Scripting/TrackedReference.cs',18,
        {op_Equality:25,op_Inequality:36,Equals:38,GetHashCode:39,op_Implicit:41}],
    UnityException:['Runtime/Export/Scripting/StackTrace.cs',55,{'.ctor':62}],
    MissingComponentException:['Runtime/Export/Scripting/StackTrace.cs',88,{'.ctor':95}],
    'Experimental.Rendering.GraphicsDeviceSettings':['Runtime/Export/Graphics/Graphics.bindings.cs',1691,{waitForPresentSyncPoint:1694}],
    'ParticleSystemJobs.IParticleSystemJobExtensions':['Modules/ParticleSystem/Managed/IJobParticleSystem.cs',868,{ScheduleBatch:924}]
};
function sourceReference(key,name){
    if(Object.hasOwn(textSources,key)){
        const [file,type,members]=textSources[key];
        if(name&&!Object.hasOwn(members,name))return;
        const line=name?members[name]:type;
        return ['Unity C# reference',sourceRoot+'Modules/TextCoreTextEngine/Managed/'+file+'#L'+line];
    }
    if(!Object.hasOwn(sourceOnly,key))return;
    const [file,definition,members]=sourceOnly[key];
    if(name&&!Object.hasOwn(members,name))return;
    return ['Unity C# reference',sourceRoot+file+'#L'+(name?members[name]:definition)];
}
export function unityReference(refs,key,name){
    if(!Object.hasOwn(refs.types,key))return sourceReference(key,name);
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
    if(id==='core'||id==='6000.5'){
        const version=id==='core'?refs.version:id;
        const page=Array.isArray(suffix)?suffix[0]:stem+suffix;
        return [unityLabel(version),'https://docs.unity3d.com/'+version+'/Documentation/ScriptReference/'+page+'.html'];
    }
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
