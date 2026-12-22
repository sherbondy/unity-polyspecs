using System;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Interactions;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesInputInteractions { get; private set; }
        static readonly Type[] StandardInteractions={
            typeof(PressInteraction),typeof(HoldInteraction),typeof(TapInteraction),typeof(SlowTapInteraction),typeof(MultiTapInteraction)
        };

        // XRI is optional. A sector is a regular Unity interaction, including
        // when the same binding also runs a timed interaction.
        const string XriInputs="UnityEngine.XR.Interaction.Toolkit.Inputs.";
        static readonly Type SectorType=Type.GetType(XriInputs+"Interactions.SectorInteraction, Unity.XR.Interaction.Toolkit");
        static readonly Type CardinalUtilityType=SectorType?.Assembly.GetType(XriInputs+"CardinalUtility");

        static bool StandardInteraction(Type type)=>type==SectorType||
            type.Assembly==typeof(InputSystem).Assembly&&Array.IndexOf(StandardInteractions,type)>=0;

        // Mixed chains must run all Process callbacks on the same trigger.
        // The installed Input System owns the tap, hold and press policies.
        internal void RequireInteractionContext()
        {
            if(UsesInputInteractions)return;
            UsesInputInteractions=UsesInput=UsesInputProcessors=UsesValueContracts=true;
            foreach(var type in StandardInteractions)InputInteractionType(type);
            if(SectorType!=null)InputInteractionType(SectorType);
        }

        void InputInteractionType(Type type)
        {
            if(type.IsAbstract||type.ContainsGenericParameters||ResolveContract(type,typeof(IInputInteraction))==null)return;
            bool standard=StandardInteraction(EditorType(type));
            if(!standard&&!scripts.Contains(type.Assembly))return;
            RequireInteractionContext();
            type=PlayerType(type);
            var key=TypeKey(type);
            if(types["$interactions"]?[key]!=null)return;
            var ctor=type.GetConstructor(Type.EmptyTypes);
            var contract=ResolveContract(type,typeof(IInputInteraction));
            if(contract==null)throw new NotSupportedException(type.Name+" does not implement IInputInteraction in the player.");
            var map=type.GetInterfaceMap(contract);
            MethodInfo Body(string name)=>map.TargetMethods[Array.FindIndex(map.InterfaceMethods,m=>m.Name==name)];
            var process=Body("Process");
            var reset=Body("Reset");
            if(ctor==null&&!type.IsValueType||!Compiles(process.DeclaringType)||!Compiles(reset.DeclaringType))
                throw new NotSupportedException(type.Name+" requires a public parameterless constructor and player Process and Reset callbacks.");
            var arg=type.GetInterfaces().FirstOrDefault(i=>i.IsGenericType&&EditorType(i.GetGenericTypeDefinition())==typeof(IInputInteraction<>));
            var row=new JObject{{"name",type.Name},{"parameters",InputParameterFields(type,typeof(object),null)}};
            if(standard)row["builtin"]=type.Name.Substring(0,type.Name.Length-"Interaction".Length);
            if(arg!=null)row["value"]=TypeKey(arg.GetGenericArguments()[0]);
            types["$interactions"]??=new JObject();
            types["$interactions"][key]=row;
            Observe(type);
            if(type.IsValueType)row["struct"]=true;
            if(ctor!=null)row["ctor"]=Id(ctor);
            row["process"]=Id(process);
            row["reset"]=Id(reset);
        }
    }
}
