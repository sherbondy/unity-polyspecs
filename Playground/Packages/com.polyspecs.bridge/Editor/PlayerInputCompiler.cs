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
            if(receiver.GetComponentInParent<PlayerInputManager>(true)){
                scripts.PlayerReceiver(receiver.GetType(),"OnPlayerJoined",typeof(PlayerInput));
                scripts.PlayerReceiver(receiver.GetType(),"OnPlayerLeft",typeof(PlayerInput));
            }
            foreach(var source in receiver.GetComponentsInParent<PlayerInput>(true)){
                // Notification mode may change after Awake. Root only the
                // specific messages from the authored asset and player events.
                foreach(string name in new[]{"OnDeviceLost","OnDeviceRegained","OnControlsChanged"})
                    scripts.PlayerReceiver(receiver.GetType(),name,typeof(PlayerInput));
                if(source.actions)foreach(var message in PlayerNames(source.actions).Properties())
                    scripts.PlayerReceiver(receiver.GetType(),(string)message.Value);
            }
        }

        void CaptureManager(PlayerInputManager manager,JObject node,string path)
        {
            scripts.RequirePlayerManager();
            var area=manager.splitScreenArea;
            var record=new JObject{
                {"enabled",manager.enabled},{"joining",manager.joiningEnabled},{"behavior",(int)manager.joinBehavior},
                {"mode",(int)manager.notificationBehavior},{"limit",manager.maxPlayerCount},
                {"split",manager.splitScreen},{"maintain",manager.maintainAspectRatioInSplitScreen},
                {"screens",manager.fixedNumberOfSplitScreens},{"area",new JArray(area.x,area.y,area.width,area.height)}
            };
            if(manager.playerPrefab)record["prefab"]=Reference(manager.playerPrefab,path);
            if(manager.joinAction.action!=null)record["action"]=inputs.Reference(manager.joinAction,path);
            if(manager.playerJoinedEvent.GetPersistentEventCount()!=0)
                record["joined"]=Callbacks(path+".playerJoinedEvent",manager.playerJoinedEvent,manager,"m_PlayerJoinedEvent");
            if(manager.playerLeftEvent.GetPersistentEventCount()!=0)
                record["left"]=Callbacks(path+".playerLeftEvent",manager.playerLeftEvent,manager,"m_PlayerLeftEvent");
            InputParticipantOrder(manager,record);
            node["playerManager"]=record;
        }

        void InputParticipantOrder(MonoBehaviour source,JObject record)
        {
            record["order"]=ScriptOrder(source);
            if(Standalone&&HasSceneId(source)&&!string.IsNullOrEmpty(source.gameObject.scene.path))
                sceneScripts.Add((source,source.gameObject.scene,record));
        }

        void CapturePlayer(PlayerInput player,JObject node,string path)
        {
            var asset=player.actions;
            if(!asset)report.Warn("PS424",path,"Assign an InputActionAsset before activating player actions.");
            playerMaps.Add(asset);
            var record=new JObject{{"asset",asset?new JValue(inputs.Asset(asset)):JValue.CreateNull()},{"defaultMap",player.defaultActionMap},
                {"enabled",player.enabled},{"neverAuto",player.neverAutoSwitchControlSchemes},{"scheme",player.defaultControlScheme},{"notifications",(int)player.notificationBehavior}};
            if(player.camera)record["camera"]=Reference(player.camera,path);
            if(player.uiInputModule)record["uiInputModule"]=Reference(player.uiInputModule,path);
            void Save(string key,UnityEngine.Events.UnityEventBase evt,string property){
                if(evt!=null&&evt.GetPersistentEventCount()!=0)
                    record[key]=Callbacks(path+"."+key,evt,player,property);
            }
            Save("deviceLostEvent",player.deviceLostEvent,"m_DeviceLostEvent");
            Save("deviceRegainedEvent",player.deviceRegainedEvent,"m_DeviceRegainedEvent");
            Save("controlsChangedEvent",player.controlsChangedEvent,"m_ControlsChangedEvent");
            if(asset){
                record["messages"]=PlayerNames(asset);
                var events=new JArray();
                var items=player.actionEvents;
                for(int i=0;i<items.Count;i++){
                    var ev=items[i];
                    if(ev==null)continue;
                    var a=asset.FindAction(ev.actionId);
                    if(a==null){report.Warn("PS425",path,"Missing PlayerInput action for "+ev.actionName+".");continue;}
                    events.Add(new JObject{{"id",a.id.ToString()},{"name",ev.actionName},
                        {"calls",Callbacks(path,ev,player,"m_ActionEvents.Array.data["+i+"]")}});
                }
                if(events.Count!=0)record["events"]=events;
            }
            InputParticipantOrder(player,record);
            node["player"]=record;
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal bool UsesPlayerManager {get;private set;}

        void RequireUnpairedEvents()
        {
            UsesInput=UsesInputUsers=UsesBindingDetails=true;
            RequireEventQueue();
        }

        internal void RequirePlayerManager()
        {
            RequireUnpairedEvents();
            UsesPlayers=UsesPlayerManager=true;
            RecordCopy(typeof(GameObject));
        }

        internal void PlayerReceiver(Type type,string name,Type argument=null)
        {
            if(types[TypeKey(type)] is not JObject hooks||hooks["$input"]?[name]!=null)return;
            foreach(var owner in Parents(type)){
                var flags=Instance|BindingFlags.DeclaredOnly;
                var method=owner.GetMethod(name,flags,null,new[]{argument??typeof(InputValue)},null)??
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
