using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Layouts;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Resolve the installed package's inherited control names, variants,
        // usages and aliases. Never query a paired device or add a device to
        // the active input manager. Keep the metadata out of unrelated Lenses.
        static readonly string[] ControlDevices={
            "Gamepad","Keyboard","Mouse","Pen","Touchscreen","XRHMD","XRHandDevice",
            "XRController","MetaAimHand","HandInteraction","DualShock3GamepadHID",
            "DualShock4GamepadHID","DualSenseGamepadHID","XInputController","SwitchProControllerHID"
        };

        internal static JObject ControlCatalog(bool includeState=false)
        {
            var controlFlags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
            var linked=typeof(InputControl).GetProperty("usesStateFromOtherControl",controlFlags);
            var button=typeof(InputControl).GetProperty("isButton",controlFlags);
            var available=new HashSet<string>(InputSystem.ListLayouts(),StringComparer.OrdinalIgnoreCase);
            var methods=typeof(InputDevice).GetMethods(BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public);
            var signature=new[]{typeof(string),typeof(string),typeof(InputDeviceDescription),typeof(bool)};
            var build=methods.SingleOrDefault(m=>m.Name=="Build"&&m.IsGenericMethodDefinition&&
                m.GetGenericArguments().Length==1&&m.GetParameters().Select(p=>p.ParameterType).SequenceEqual(signature));
            if(build==null)throw new NotSupportedException("Cannot construct detached controls in the installed Input System.");
            var create=build.MakeGenericMethod(typeof(InputDevice));
            var layouts=new JObject();
            foreach(string label in ControlDevices){
                if(!available.Contains(label))continue;
                var device=(InputDevice)create.Invoke(null,new object[]{label,null,null,false});
                if(device==null||device.added)throw new InvalidOperationException("Expected a detached "+label+" layout.");
                var all=new InputControl[]{device}.Concat(device.allControls).ToArray();
                var index=all.Select((item,i)=>(item,i)).ToDictionary(pair=>pair.item,pair=>pair.i);
                var rows=new JArray();
                foreach(var control in all){
                    var aliases=new JArray(control.aliases.Select(n=>n.ToString()));
                    var usages=new JArray(control.usages.Select(n=>n.ToString()));
                    int flags=(control.noisy?1:0)|(control.synthetic?2:0);
                    if(includeState){
                        if(linked?.GetValue(control) is true)flags|=4;
                        if(button?.GetValue(control) is true||control is UnityEngine.InputSystem.Controls.ButtonControl)flags|=8;
                    }
                    rows.Add(new JArray(control.parent==null?-1:index[control.parent],
                        control.name,control.layout,control.displayName,control.shortDisplayName,
                        aliases,usages,TypeKey(control.GetType()),control.valueSizeInBytes,flags,
                        control.variants,TypeKey(control.valueType)));
                    if(includeState){
                        var block=control.stateBlock;
                        ((JArray)rows.Last).Add(new JArray(block.byteOffset,block.bitOffset,block.sizeInBits,block.format.ToString()));
                    }
                }
                layouts[label]=rows;
            }
            // Display strings and TryGetControlLayout use declarations, where
            // e.g. a touch array is one item and a stick's child is simply X.
            // Exclude unrelated custom project layouts and device descriptions.
            var types=new SortedSet<string>(StringComparer.Ordinal);
            foreach(var property in layouts.Properties())
                foreach(JArray row in property.Value)
                    types.Add((string)row[2]);
            foreach(string type in types.ToArray()){
                var current=type;
                while(!string.IsNullOrEmpty(current=InputSystem.GetNameOfBaseLayout(current))){
                    if(!types.Add(current))break;
                }
            }
            var definitions=new JObject();
            var display=typeof(InputControlLayout).GetField("m_DisplayName",BindingFlags.Instance|BindingFlags.NonPublic);
            foreach(var type in types){
                var layout=InputSystem.LoadLayout(type);
                if(layout==null)continue;
                var items=new JArray();
                foreach(var item in layout.controls)
                    items.Add(new JArray(item.name.ToString(),item.layout.ToString(),item.displayName,item.shortDisplayName,
                        item.arraySize,new JArray(item.usages.Select(n=>n.ToString()))));
                string title=display!=null?(string)display.GetValue(layout):layout.displayName;
                definitions[type]=new JArray(title,items);
            }
            layouts["$items"]=definitions;
            return layouts;
        }

        void CollectControlPaths(bool includeState)
        {
            try{
                data["inputPaths"]=ControlCatalog(includeState);
            }catch(Exception ex){
                report.Error("PS481","Input control paths","Cannot read the installed control layouts. "+
                    ex.GetBaseException().Message+" Check the Input System package and registered layout overrides.");
            }
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal bool UsesInputPaths {get;private set;}
        void ControlPathCall(string type,string name)
        {
            if(type=="InputSystem.InputSystem"&&name is "FindControl" or "FindControls" or "GetDevice" or
                "GetDeviceById" or "AddDeviceUsage" or "RemoveDeviceUsage" or "SetDeviceUsage"||
                type=="InputSystem.InputAction"&&name is ".ctor" or "get_controls"||
                type=="InputSystem.InputControl"&&name is "GetChildControl" or "TryGetChildControl" or
                "get_children" or "get_Item" or "get_aliases" or "get_usages" or "get_synthetic" or "get_noisy" or
                "get_variants" or "get_valueSizeInBytes" or "ToString"||
                type=="InputSystem.InputDevice"&&name is "get_allControls" or "get_added" or "get_all"||
                type=="InputSystem.Utilities.InternedString"||type.StartsWith("InputSystem.InputControlPath",StringComparison.Ordinal)){
                UsesInputPaths=UsesInputLayouts=UsesValueContracts=UsesCollections=true;
                if(name=="FindControls"||name=="TryFindControls")UsesInputUsers=UsesBindingDetails=true;
                if(type=="InputSystem.InputSystem"||type.StartsWith("InputSystem.InputControlPath",StringComparison.Ordinal))
                    UsesHands=UsesTouches=true;
            }
        }
    }
}
