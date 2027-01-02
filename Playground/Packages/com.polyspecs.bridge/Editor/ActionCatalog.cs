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
        internal bool hands,touches,lookups,aimDevice;
        internal Action RetainInteractions;
        internal Func<string,bool> RetainDevicePath;
        readonly BuildReport report;
        readonly HashSet<string> optional=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        public ActionCatalog(BuildReport target)=>report=target;
        static readonly Regex HandPath=new Regex(@"^<(XRHandDevice|TrackedDevice|HandInteraction|HandInteractionPoses|MetaAimHand|XRController|HoloLensHand|KHRSimpleController|XRHMD|HandheldARInputDevice|EyeGaze|AndroidMouseInteraction)>(?:\{(?:Left|Right)Hand\})?/",RegexOptions.IgnoreCase);
        static readonly Regex OtherPath=new Regex(@"^<(Pointer|Mouse|Touchscreen|Gamepad|Keyboard|Pen|Joystick|TouchscreenGestureInputController)>/",RegexOptions.IgnoreCase);
        static readonly Regex SearchPath=new Regex(@"^(?:\*|<(?:Gamepad|Mouse|Pen|Keyboard|Touchscreen|Pointer|XInputController|SwitchProControllerHID|DualShock(?:3|4)?Gamepad(?:HID)?|DualSenseGamepadHID)>)(?:\{[^}]+\})*/",RegexOptions.IgnoreCase);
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
        // Unity 6.7 can resolve shortcuts by action priority. Projects
        // pinned to earlier Input System versions only expose complexity.
        static readonly System.Reflection.PropertyInfo ActionPriority=typeof(InputAction).GetProperty("Priority");
        static readonly System.Reflection.PropertyInfo PriorityMode=typeof(InputSettings).GetProperty("shortcutKeysUseActionPriority");
        internal static JObject Settings()
        {
            var s=InputSystem.settings;
            var settings=new JObject{{"updateMode",(int)s.updateMode},{"backgroundBehavior",(int)s.backgroundBehavior},
                {"scrollDeltaBehavior",(int)s.scrollDeltaBehavior},
                {"maxEventBytesPerUpdate",s.maxEventBytesPerUpdate},{"maxQueuedEventsPerUpdate",s.maxQueuedEventsPerUpdate},
                {"defaultDeadzoneMin",s.defaultDeadzoneMin},{"defaultDeadzoneMax",s.defaultDeadzoneMax},
                {"defaultButtonPressPoint",s.defaultButtonPressPoint},{"buttonReleaseThreshold",s.buttonReleaseThreshold},
                {"defaultHoldTime",s.defaultHoldTime},{"defaultTapTime",s.defaultTapTime},{"defaultSlowTapTime",s.defaultSlowTapTime},
                {"multiTapDelayTime",s.multiTapDelayTime},{"tapRadius",s.tapRadius},{"shortcutKeysConsumeInput",s.shortcutKeysConsumeInput}};
            if(typeof(InputSettings).GetProperty("locationAccuracy")?.GetValue(s) is float accuracy&&accuracy!=10f)
                settings["locationAccuracy"]=accuracy;
            if(typeof(InputSettings).GetProperty("locationDistanceThreshold")?.GetValue(s) is float distance&&distance!=10f)
                settings["locationDistanceThreshold"]=distance;
            if(!s.compensateForScreenOrientation)settings["compensateForScreenOrientation"]=false;
            if(PriorityMode?.GetValue(s) is true)settings["shortcutKeysUseActionPriority"]=true;
            return settings;
        }
        void Pipeline(JObject destination,string processors,string interactions,string path)
        {
            if(!string.IsNullOrEmpty(processors)){
                if(!Known(processors,Processor))
                    report.Warn("PS422",path,"Check processor chain "+processors+". Register custom processors in player code before enabling the action.");
                destination["processors"]=processors;
            }
            if(!string.IsNullOrEmpty(interactions)){
                RetainInteractions?.Invoke();
                if(!Known(interactions,Behavior))
                    report.Warn("PS423",path,"Check interaction chain "+interactions+". Register custom interactions in player code before enabling the action.");
                destination["interaction"]=interactions;
            }
        }
        int Add(object source,JObject record)
        {
            int index=data.Count;
            data.Add(record);ids.Add(source,index);return index;
        }
        // Unity enables all maps on the project asset before Awake, including
        // actions reached only through a serialized InputActionProperty. Keep
        // independent assets (including copies with the same IDs) opt-in.
        internal bool References(InputActionAsset asset)=>
            asset&&(ids.ContainsKey(asset)||asset.actionMaps.Any(map=>ids.ContainsKey(map)));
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
            if(ActionPriority?.GetValue(action) is int priority&&priority!=0)record["priority"]=priority;
            if(action.wantsInitialStateCheck!=(action.type==InputActionType.Value))record["wantsInitialStateCheck"]=action.wantsInitialStateCheck;
            if(!string.IsNullOrEmpty(action.expectedControlType))record["expected"]=action.expectedControlType;
            Pipeline(record,action.processors,action.interactions,path);
            foreach(var binding in action.bindings)
            {
                var control=binding.effectivePath;
                if(string.IsNullOrEmpty(control))continue;
                var b=new JObject();
                if(binding.isComposite){
                    if(!Composite.IsMatch(control))
                        report.Warn("PS420",path,"Check input composite "+control+". Register custom composites in player code before enabling the action.");
                    b["composite"]=control;
                }else{
                    bool hand=HandPath.IsMatch(control);
                    bool search=SearchPath.IsMatch(control);
                    if(!hand&&!search&&!OtherPath.IsMatch(control)&&RetainDevicePath?.Invoke(control)==true)
                        search=true;
                    lookups|=search||control.Contains("*")||control.Contains("/<")||control.Contains("/#(")||control.Contains("/{");
                    touches|=control.StartsWith("<Touchscreen>",StringComparison.OrdinalIgnoreCase)||
                        control.StartsWith("<TouchscreenGestureInputController>",StringComparison.OrdinalIgnoreCase);
                    hands|=hand||touches;
                    aimDevice|=control.StartsWith("<MetaAimHand>",StringComparison.OrdinalIgnoreCase);
                    // Optional channels are disconnected until an extension supplies them.
                    // Report once per layout even if several maps declare the same fallback.
                    if(hand&&(control.StartsWith("<EyeGaze>",StringComparison.OrdinalIgnoreCase)||
                        control.StartsWith("<AndroidMouseInteraction>",StringComparison.OrdinalIgnoreCase))){
                        string layout=control.Substring(1,control.IndexOf('>')-1);
                        if(optional.Add(layout))report.Warn("PS421",path,layout+" needs an explicit Lens adapter. Other bindings and supported fallback composites remain active.");
                    }
                    if(!hand&&!OtherPath.IsMatch(control)&&!search)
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
        // Iterate over a copy. Including a referenced map's parent asset can
        // add actions from sibling maps which no scene field named directly.
        internal void Details()
        {
            foreach(var map in ids.Keys.OfType<InputActionMap>().ToArray())if(map.asset)Asset(map.asset);
            foreach(var pair in ids){
                if(pair.Key is InputActionAsset asset){
                    var schemes=new JArray();
                    foreach(var scheme in asset.controlSchemes){
                        var requirements=new JArray();
                        foreach(var requirement in scheme.deviceRequirements)
                            requirements.Add(new JObject{{"controlPath",requirement.controlPath},
                                {"isOptional",requirement.isOptional},{"isOR",requirement.isOR}});
                        schemes.Add(new JObject{{"name",scheme.name},{"bindingGroup",scheme.bindingGroup},{"requirements",requirements}});
                    }
                    if(schemes.Count!=0)data[pair.Value]["schemes"]=schemes;
                    continue;
                }
                if(pair.Key is InputActionMap map){
                    // Unity stores bindings on the map. It permits bindings
                    // for different actions to be interleaved. Keep that order
                    // for map indices, but omit an unnecessary permutation.
                    var order=map.bindings.Select(b=>b.id.ToString()).ToArray();
                    if(!order.SequenceEqual(map.actions.SelectMany(a=>a.bindings).Select(b=>b.id.ToString())))
                        data[pair.Value]["order"]=new JArray(order);
                    continue;
                }
                if(pair.Key is not InputAction action)continue;
                var record=(JObject)data[pair.Value];
                var bindings=(JArray)record["bindings"];
                int j=0;
                for(int i=0;i<action.bindings.Count;i++){
                    var binding=action.bindings[i];
                    JObject b;
                    if(string.IsNullOrEmpty(binding.effectivePath)){
                        b=new JObject();
                        if(binding.isComposite)b["composite"]="";
                        else{
                            b["path"]=binding.effectivePath;
                            if(binding.isPartOfComposite)b["part"]=binding.name;
                        }
                        Pipeline(b,binding.effectiveProcessors,binding.effectiveInteractions,action.name);
                        bindings.Insert(j,b);
                    }else b=(JObject)bindings[j];
                    j++;
                    b["id"]=binding.id.ToString();
                    if(!string.IsNullOrEmpty(binding.name))b["name"]=binding.name;
                    if(!string.IsNullOrEmpty(binding.groups))b["groups"]=binding.groups;
                    if(!string.IsNullOrEmpty(binding.action))b["action"]=binding.action;
                    if(binding.overridePath!=null)b["originalPath"]=binding.path;
                    if(binding.overrideProcessors!=null)b["originalProcessors"]=binding.processors;
                    if(binding.overrideInteractions!=null)b["originalInteractions"]=binding.interactions;
                    if(binding.isComposite||string.IsNullOrEmpty(binding.effectivePath)||binding.hasOverrides)continue;
                    b["display"]=action.GetBindingDisplayString(i,out var layout,out var path);
                    if(layout!=null)b["layout"]=layout;
                    if(path!=null)b["control"]=path;
                }
            }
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
    }
}
