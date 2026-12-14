using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly HashSet<InputActionAsset> playerMaps=new HashSet<InputActionAsset>();
        readonly Dictionary<InputActionAsset,JObject> playerNames=new Dictionary<InputActionAsset,JObject>();

        // Unity derives a method name from the action name, without the map.
        // Emit the dispatch table in the editor. User input cannot turn into
        // a method name or broaden the set of callable methods at runtime.
        JObject PlayerNames(InputActionAsset asset)
        {
            if(playerNames.TryGetValue(asset,out var table))return table;
            table=new JObject();
            foreach(var map in asset.actionMaps)foreach(var action in map.actions){
                var raw=action.name;
                if(string.IsNullOrEmpty(raw))continue;
                string id=new string(raw.Where(c=>char.IsLetterOrDigit(c)||c=='_').ToArray());
                if(id.Length==0)continue;
                if(char.IsDigit(raw[0]))id="_"+id;
                table[action.id.ToString()]="On"+char.ToUpperInvariant(id[0])+id.Substring(1);
            }
            return playerNames[asset]=table;
        }

        void RegisterInputMessages(MonoBehaviour receiver)
        {
            foreach(var source in receiver.GetComponentsInParent<PlayerInput>(true)){
                if(!source.actions)continue;
                if(source.gameObject!=receiver.gameObject&&source.notificationBehavior!=PlayerNotifications.BroadcastMessages)
                    continue;
                if(source.notificationBehavior!=PlayerNotifications.SendMessages&&
                    source.notificationBehavior!=PlayerNotifications.BroadcastMessages)continue;
                foreach(var message in PlayerNames(source.actions).Properties())
                    scripts.PlayerReceiver(receiver.GetType(),(string)message.Value);
            }
        }

        void CapturePlayer(PlayerInput player,JObject node,string path)
        {
            var asset=player.actions;
            if(!asset){report.Warn("PS424",path,"Assign an InputActionAsset to PlayerInput.");return;}
            if(!playerMaps.Add(asset))
                report.Warn("PS425",path,"PlayerInput components share an action asset. Standalone uses one input user. Use separate assets for independent state.");
            var record=new JObject{{"asset",inputs.Asset(asset)},{"defaultMap",player.defaultActionMap},
                {"enabled",player.enabled},{"scheme",player.defaultControlScheme},{"notifications",(int)player.notificationBehavior}};
            if(player.notificationBehavior==PlayerNotifications.InvokeUnityEvents){
                var events=new JObject();
                var items=player.actionEvents;
                for(int i=0;i<items.Count;i++){
                    var ev=items[i];
                    if(ev==null||ev.GetPersistentEventCount()==0)continue;
                    var a=asset.FindAction(ev.actionId);
                    if(a==null){report.Warn("PS425",path,"Missing PlayerInput action for "+ev.actionName+".");continue;}
                    events[a.id.ToString()]=Callbacks(path,ev,player,"m_ActionEvents.Array.data["+i+"]");
                }
                if(events.Count!=0)record["events"]=events;
            }else if(player.notificationBehavior==PlayerNotifications.SendMessages||
                player.notificationBehavior==PlayerNotifications.BroadcastMessages)
                record["messages"]=PlayerNames(asset);
            node["player"]=record;
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal void PlayerReceiver(Type type,string name)
        {
            if(types[TypeKey(type)] is not JObject hooks||hooks["$input"]?[name]!=null)return;
            foreach(var owner in Parents(type)){
                var flags=Instance|BindingFlags.DeclaredOnly;
                var method=owner.GetMethod(name,flags,null,new[]{typeof(InputValue)},null)??
                    owner.GetMethod(name,flags,null,Type.EmptyTypes,null);
                if(method==null||method.IsAbstract||method.IsGenericMethod)continue;
                if(method.ReturnType!=typeof(void))continue;
                if(hooks["$input"]==null)hooks["$input"]=new JObject();
                hooks["$input"][name]=new JArray(Id(method),method.GetParameters().Length);
                return;
            }
            IEnumerable<Type> Parents(Type first)
            {
                for(var t=first;t!=null&&scripts.Contains(t.Assembly);t=t.BaseType)yield return t;
            }
        }
    }
}
