using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Animations;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal void RegisterStateBehaviour(Type type)
        {
            SceneType(type);
            Register(type);
            var hooks=types[TypeKey(type)];
            if(hooks["$state"]!=null)return;
            var boundary=typeof(StateMachineBehaviour);
            // Unity dispatches one override per message, searching derived
            // classes first and using declaration order for overloads.
            var messages=new JObject();
            for(var owner=PlayerType(type);owner!=null&&owner!=boundary;owner=owner.BaseType){
                foreach(var method in owner.GetMethods(Instance|BindingFlags.DeclaredOnly).OrderBy(m=>m.MetadataToken)){
                    if(!method.IsVirtual||method.IsAbstract||method.GetBaseDefinition().DeclaringType!=boundary||
                       !method.Name.StartsWith("OnState",StringComparison.Ordinal)||messages[method.Name]!=null)continue;
                    bool playable=method.GetParameters().Last().ParameterType==typeof(AnimatorControllerPlayable);
                    if(playable)UsesPlayables=true;
                    if(method.Name=="OnStateIK")UsesHumanoidIK=UsesHumanMotion=true;
                    messages[method.Name]=playable;
                    hooks["$"+method.Name]=Id(method);
                }
            }
            hooks["$state"]=messages;
        }
    }

    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<StateMachineBehaviour,int> stateTemplates=new Dictionary<StateMachineBehaviour,int>();

        void StateHandlers(JObject owner,StateMachineBehaviour[] items,string path)
        {
            if(items.Length==0)return;
            var handlers=new JArray();
            owner["handlers"]=handlers;
            var records=(JArray)(data["stateBehaviours"]??(data["stateBehaviours"]=new JArray()));
            foreach(var item in items){
                if(!item){
                    report.Warn("PS136",path,"An Animator state has a missing behaviour script.");
                    continue;
                }
                if(!stateTemplates.TryGetValue(item,out var id)){
                    var type=item.GetType();
                    scripts.RegisterStateBehaviour(type);
                    var template=new JObject{{"type",TypeKey(type)},{"name",item.name}};
                    records.Add(template);
                    stateTemplates.Add(item,id=records.Count-1);
                    if(type.IsDefined(typeof(SharedBetweenAnimatorsAttribute),true))
                        template["shared"]=ScriptableReference(item,path);
                    else template["fields"]=CaptureFields(item,typeof(ScriptableObject),path);
                }
                handlers.Add(id);
            }
        }
    }
}
