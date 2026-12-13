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
        internal bool hands,touches;
        readonly BuildReport report;
        readonly HashSet<string> optional=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        public ActionCatalog(BuildReport target)=>report=target;
        static readonly Regex HandPath=new Regex(@"^<(XRHandDevice|TrackedDevice|HandInteraction|MetaAimHand|XRController|HoloLensHand|KHRSimpleController|XRHMD|HandheldARInputDevice|EyeGaze|AndroidMouseInteraction)>(?:\{(?:Left|Right)Hand\})?/",RegexOptions.IgnoreCase);
        static readonly Regex OtherPath=new Regex(@"^<(Pointer|Mouse|Touchscreen|Gamepad|Keyboard|Pen|Joystick|TouchscreenGestureInputController)>/",RegexOptions.IgnoreCase);
        static readonly Regex UsagePath=new Regex(@"^\*/\{(Submit|Cancel)\}$",RegexOptions.IgnoreCase);
        static readonly Regex Composite=new Regex(@"^(1DAxis|Axis|2DVector|Dpad|3DVector|Vector3Fallback|QuaternionFallback|ButtonFallback|IntegerFallback|OneModifier|TwoModifiers|ButtonWithOneModifier|ButtonWithTwoModifiers)(\([^()]*\))?$",RegexOptions.IgnoreCase);
        static readonly Regex Processor=new Regex(@"^(AxisDeadzone|StickDeadzone|Clamp|Normalize|NormalizeVector2|NormalizeVector3|Invert|InvertVector2|InvertVector3|Scale|ScaleVector2|ScaleVector3)$",RegexOptions.IgnoreCase);
        static readonly Regex Behavior=new Regex(@"^(Hold|Tap|SlowTap|Press|MultiTap|Sector)$",RegexOptions.IgnoreCase);
        static readonly Regex Entry=new Regex(@"\G\s*([A-Za-z0-9]+)\s*(?:\([^()]*\))?\s*(?:[,;]|$)",RegexOptions.CultureInvariant);
        static bool Known(string text,Regex supported)
        {
            if(string.IsNullOrWhiteSpace(text))return true;
            if(text.Length>4096)return false;
            int next=0;
            while(next<text.Length){
                var m=Entry.Match(text,next);
                if(!m.Success||!supported.IsMatch(m.Groups[1].Value))return false;
                next+=m.Length;
            }
            return true;
        }
        internal static JObject Settings()
        {
            var s=InputSystem.settings;
            return new JObject{{"defaultDeadzoneMin",s.defaultDeadzoneMin},{"defaultDeadzoneMax",s.defaultDeadzoneMax},
                {"defaultButtonPressPoint",s.defaultButtonPressPoint},{"buttonReleaseThreshold",s.buttonReleaseThreshold},
                {"defaultHoldTime",s.defaultHoldTime},{"defaultTapTime",s.defaultTapTime},{"defaultSlowTapTime",s.defaultSlowTapTime},
                {"multiTapDelayTime",s.multiTapDelayTime},{"tapRadius",s.tapRadius},{"shortcutKeysConsumeInput",s.shortcutKeysConsumeInput}};
        }
        void Pipeline(JObject destination,string processors,string interactions,string path)
        {
            if(!string.IsNullOrEmpty(processors)){
                if(!Known(processors,Processor))
                    report.Warn("PS422",path,"Check processor chain "+processors+". Unknown processors are skipped in standalone actions.");
                destination["processors"]=processors;
            }
            if(!string.IsNullOrEmpty(interactions)){
                if(!Known(interactions,Behavior))
                    report.Warn("PS423",path,"Check interaction chain "+interactions+". Unknown interactions are skipped in standalone actions.");
                destination["interaction"]=interactions;
            }
        }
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
            if(!string.IsNullOrEmpty(action.expectedControlType))record["expected"]=action.expectedControlType;
            Pipeline(record,action.processors,action.interactions,path);
            foreach(var binding in action.bindings)
            {
                var control=binding.effectivePath;
                if(string.IsNullOrEmpty(control))continue;
                var b=new JObject();
                if(binding.isComposite){
                    if(!Composite.IsMatch(control))
                        report.Warn("PS420",path,"Unsupported input composite "+control+". Check its other bindings.");
                    b["composite"]=control;
                }else{
                    bool hand=HandPath.IsMatch(control);
                    touches|=control.StartsWith("<Touchscreen>",StringComparison.OrdinalIgnoreCase)||
                        control.StartsWith("<TouchscreenGestureInputController>",StringComparison.OrdinalIgnoreCase);
                    hands|=hand||touches;
                    // Optional channels are disconnected until an extension supplies them.
                    // Report once per layout even if several maps declare the same fallback.
                    if(hand&&(control.StartsWith("<EyeGaze>",StringComparison.OrdinalIgnoreCase)||
                        control.StartsWith("<AndroidMouseInteraction>",StringComparison.OrdinalIgnoreCase))){
                        string layout=control.Substring(1,control.IndexOf('>')-1);
                        if(optional.Add(layout))report.Warn("PS421",path,layout+" needs an explicit Lens adapter. Other bindings and supported fallback composites remain active.");
                    }
                    if(!hand&&!OtherPath.IsMatch(control)&&!UsagePath.IsMatch(control))
                        report.Warn("PS421",path,"No device mapping for "+control+". Other bindings may still drive this action.");
                    b["path"]=control;
                    if(binding.isPartOfComposite)b["part"]=binding.name;
                }
                Pipeline(b,binding.effectiveProcessors,binding.effectiveInteractions,path);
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
