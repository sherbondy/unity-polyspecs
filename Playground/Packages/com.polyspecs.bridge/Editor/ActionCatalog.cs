using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.InputSystem;

namespace PolySpecs.Editor
{
    // Preserve action identity across PlayerInput, InputActionReference, embedded
    // properties and action assets. Runtime bindings never contain executable code.
    internal sealed class ActionCatalog
    {
        readonly Dictionary<object,int> ids=new Dictionary<object,int>();
        internal readonly JArray data=new JArray();
        internal bool hands;
        readonly BuildReport report;
        public ActionCatalog(BuildReport target)=>report=target;
        static readonly Regex HandPath=new Regex(@"^<(XRHandDevice|TrackedDevice|HandInteraction|MetaAimHand|XRController)>(?:\{(?:Left|Right)Hand\})?/",RegexOptions.IgnoreCase);
        static readonly Regex OtherPath=new Regex(@"^<(Pointer|Mouse|Touchscreen|Gamepad|Keyboard)>/",RegexOptions.IgnoreCase);
        int Add(object source,JObject record)
        {
            int index=data.Count;
            data.Add(record);ids.Add(source,index);return index;
        }
        internal int Asset(InputActionAsset asset)
        {
            if(!asset)return -1;
            if(ids.TryGetValue(asset,out var found))return found;
            var maps=new JArray();
            var id=Add(asset,new JObject{{"type","asset"},{"name",asset.name},{"maps",maps}});
            foreach(var map in asset.actionMaps)maps.Add(Map(map));
            return id;
        }
        int Map(InputActionMap map)
        {
            if(map==null)return -1;
            if(ids.TryGetValue(map,out var found))return found;
            var list=new JArray();
            var id=Add(map,new JObject{{"type","map"},{"name",map.name},{"guid",map.id.ToString()},{"actions",list}});
            foreach(var action in map.actions)list.Add(Action(action,map.name+"/"+action.name));
            return id;
        }
        int Action(InputAction action,string path)
        {
            if(action==null)return -1;
            if(ids.TryGetValue(action,out var found))return found;
            var list=new JArray();
            var record=new JObject{{"type","action"},{"name",action.name},{"kind",(int)action.type},
                {"guid",action.id.ToString()},{"bindings",list}};
            int id=Add(action,record);
            foreach(var binding in action.bindings)
            {
                var control=binding.effectivePath;
                if(string.IsNullOrEmpty(control))continue;
                if(binding.isComposite){
                    if(!control.StartsWith("2DVector",StringComparison.OrdinalIgnoreCase)&&
                       !control.StartsWith("1DAxis",StringComparison.OrdinalIgnoreCase))
                        report.Warn("PS420",path,"Only axis and 2D vector composites are mapped. Check "+control+".");
                    list.Add(new JObject{{"composite",control}});continue;
                }
                bool hand=HandPath.IsMatch(control);
                hands|=hand;
                if(!hand&&!OtherPath.IsMatch(control))
                    report.Warn("PS421",path,"No device mapping for "+control+". Other bindings may still drive this action.");
                if(!string.IsNullOrEmpty(binding.effectiveProcessors)||!string.IsNullOrEmpty(action.processors))
                    report.Warn("PS422",path,"Standalone actions use raw values without custom processors.");
                var interaction=binding.effectiveInteractions;
                if(string.IsNullOrEmpty(interaction))interaction=action.interactions;
                if(!string.IsNullOrEmpty(interaction)&&!Regex.IsMatch(interaction,@"^(Hold|Tap|Press)(\(duration=[\d.]+\))?$",RegexOptions.IgnoreCase))
                    report.Warn("PS423",path,"Only default Press, Hold and Tap are mapped. Check "+interaction+".");
                var b=new JObject{{"path",control}};
                if(binding.isPartOfComposite)b["part"]=binding.name;
                if(!string.IsNullOrEmpty(interaction))b["interaction"]=interaction;
                list.Add(b);
            }
            if(action.actionMap!=null)record["map"]=Map(action.actionMap);
            return id;
        }
        internal JToken Reference(object value,string path)
        {
            int id;
            if(value is InputActionAsset asset)id=Asset(asset);
            else if(value is InputActionMap map)id=Map(map);
            else if(value is InputAction action)id=Action(action,path);
            else if(value is InputActionReference reference)
            {
                if(!reference||reference.action==null)return JValue.CreateNull();
                if(!ids.TryGetValue(reference,out id))
                    id=Add(reference,new JObject{{"type","reference"},{"action",Action(reference.action,path)}});
            }
            else if(value is InputActionProperty prop)
            {
                id=Add(new object(),new JObject{{"type","property"},{"action",Action(prop.action,path)},
                    {"reference",prop.reference?Reference(prop.reference,path)["$action"]:null}});
            }
            else return null;
            return id<0?JValue.CreateNull():new JObject{{"$action",id}};
        }
        internal void Player(PlayerInput player,JObject node,string path)
        {
            if(!player.actions){report.Warn("PS424",path,"Assign an InputActionAsset to PlayerInput.");return;}
            node["player"]=new JObject{{"asset",Asset(player.actions)},{"defaultMap",player.defaultActionMap},
                {"enabled",player.enabled}};
            report.Warn("PS425",path,"PlayerInput supports actions and map switching. Use action callbacks for messages. Local multiplayer pairing and automatic control schemes require Unity.");
        }
    }
}
