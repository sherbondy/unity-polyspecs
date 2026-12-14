using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Utilities;

namespace PolySpecs.Checks
{
    // The same component runs in the isolated Unity input runtime and the
    // standalone Lens. Only the keyboard/gamepad event producer changes.
    public sealed class ControlMapProbe : MonoBehaviour
    {
        public InputActionAsset profile;
        public int used;
        public string[] text=new string[48];
        public int[] facts=new int[48];
        public int count;
        public int presses,releases,mapEvents,complete,abort,global;
        public int command;
        public string saved;
        InputAction launch;
        InputActionMap play;
        InputActionRebindingExtensions.RebindingOperation operation;

        public static InputActionAsset CreateProfile()
        {
            var asset=ScriptableObject.CreateInstance<InputActionAsset>();
            asset.AddControlScheme("Desktop").WithRequiredDevice("<Keyboard>").WithOptionalDevice("<Mouse>");
            asset.AddControlScheme("Pad").WithRequiredDevice("<Gamepad>");
            var map=asset.AddActionMap("Play");
            var primary=map.AddAction("Launch",InputActionType.Button,expectedControlLayout:"Button");
            primary.AddBinding("<Keyboard>/space",groups:"Desktop");
            primary.AddBinding("<Gamepad>/buttonSouth",groups:"Pad");
            var axes=map.AddAction("Move",InputActionType.Value,expectedControlLayout:"Vector2");
            axes.AddCompositeBinding("2DVector")
                .With("up","<Keyboard>/w").With("left","<Keyboard>/a")
                .With("down","<Keyboard>/s").With("right","<Keyboard>/d");
            axes.AddBinding("<Gamepad>/leftStick");
            map.AddAction("Wait",InputActionType.Button,"<Keyboard>/enter",interactions:"Hold");
            asset.AddActionMap("Pause").AddAction("Resume",InputActionType.Button,"<Keyboard>/escape");
            return asset;
        }
        void Tell(string value){text[used++]=value;}
        void Check(bool success){facts[count++]=success?1:0;}
        void Applied(InputActionRebindingExtensions.RebindingOperation op)
        {
            if(op.completed&&op.selectedControl!=null)complete++;
            op.Dispose();operation=null;launch.Enable();
        }
        void Aborted(InputActionRebindingExtensions.RebindingOperation op)
        {
            if(op.canceled)abort++;
            op.Dispose();operation=null;launch.Enable();
        }
        void OnActionChange(object receiver, InputActionChange kind)
        {
            if(ReferenceEquals(receiver,launch)&&kind==InputActionChange.ActionPerformed)global++;
        }
        void OnLaunch(InputAction.CallbackContext ctx)
        {
            if(ctx.performed)presses++;
            if(ctx.canceled)releases++;
        }
        void OnMap(InputAction.CallbackContext ctx){if(ctx.action==launch)mapEvents++;}
        void OnEnable()
        {
            if(profile==null)return;
            play=profile.FindActionMap("Play",true);
            launch=play.FindAction("Launch",true);
            InputSystem.onActionChange+=OnActionChange;
            play.actionTriggered+=OnMap;
            launch.performed+=OnLaunch;
            launch.canceled+=OnLaunch;
            play.Enable();
        }
        void OnDisable()
        {
            if(launch==null)return;
            operation?.Cancel();
            play.actionTriggered-=OnMap;
            launch.performed-=OnLaunch;
            launch.canceled-=OnLaunch;
            InputSystem.onActionChange-=OnActionChange;
            play.Disable();
        }
        public void Inspect()
        {
            var move=play["Move"];
            Check(profile.enabled&&profile.actionMaps.Count==2&&profile.Contains(launch));
            Check(profile.actionMaps.ContainsReference(play)&&play.actions.IndexOfReference(launch)==0);
            Check(launch.id!=Guid.Empty&&play.id!=Guid.Empty&&play.asset==profile);
            Check(Guid.ParseExact(launch.id.ToString("B"),"B")==launch.id);
            Check(Guid.Parse(play.id.ToString("N"))==play.id);
            Check(!Guid.TryParse("invalid",out var fail)&&fail==Guid.Empty);
            Check(move.wantsInitialStateCheck&&!launch.wantsInitialStateCheck);
            Check(launch.GetBindingIndex(group:"desktop")==0);
            Check(launch.GetBindingIndex(group:"pad")==1);
            Check(launch.GetBindingIndex(InputBinding.MaskByGroups("Pad","Travel"))==1);
            Check(launch.GetBindingIndex(path:"<Gamepad>/buttonNorth")==-1);
            var slot=launch.bindings[0];
            var mask=InputBinding.MaskByGroup("desktop");
            Check(mask.Matches(slot)&&!mask.Matches(launch.bindings[1]));
            Check(slot.id!=Guid.Empty&&!slot.hasOverrides&&slot.path==slot.effectivePath);
            var copies=launch.bindings.ToArray();
            copies[0].overridePath="<Keyboard>/q";
            Check(!launch.bindings[0].hasOverrides&&copies[0].hasOverrides);
            Check(copies[0]!=slot&&copies[1].Equals(launch.bindings[1]));
            Check(move.bindings[0].GetNameOfComposite()=="2DVector"&&slot.GetNameOfComposite()==null);
            Tell(launch.GetBindingDisplayString());
            Tell(launch.GetBindingDisplayString(group:"Desktop"));
            Tell(launch.GetBindingDisplayString(InputBinding.MaskByGroup("pad")));
            Tell(launch.GetBindingDisplayString(0,out var device,out var button));
            Tell(device);Tell(button);
            Tell(launch.GetBindingDisplayString(1,InputBinding.DisplayStringOptions.DontOmitDevice));
            Tell(launch.GetBindingDisplayString(1,InputBinding.DisplayStringOptions.DontUseShortDisplayNames));
            Tell(play["Wait"].GetBindingDisplayString(0));
            Tell(move.GetBindingDisplayString());
            Tell(move.GetBindingDisplayString(0));
            Tell(move.bindings[1].ToDisplayString());
            Tell(launch.bindings[1].ToDisplayString());
            var keyboard=Keyboard.current;
            Check(keyboard[Key.Space]==keyboard.spaceKey);
            Check(launch.GetBindingIndexForControl(keyboard.spaceKey)==0);
            Check(InputSystem.FindControl("<Keyboard>/space")==keyboard.spaceKey);
            Check(launch.controls.ContainsReference(keyboard.spaceKey));
            Tell(keyboard.spaceKey.displayName);
            Tell(keyboard[Key.Q].displayName);
            Tell(keyboard[Key.Q].path);
            Tell(keyboard[Key.Q].name);
            Tell(keyboard[Key.Q].layout);
            Tell(Gamepad.current.buttonNorth.displayName);
            Tell(Gamepad.current.leftStick.shortDisplayName);
            var over=new InputBinding{overridePath="<Keyboard>/q",overrideProcessors="scale(factor=1)"};
            launch.ApplyBindingOverride(0,over);
            Check(launch.bindings[0].effectiveProcessors=="scale(factor=1)"&&launch.bindings[0].hasOverrides);
            Tell(launch.GetBindingDisplayString(0));
            Tell(launch.GetBindingDisplayString(0,InputBinding.DisplayStringOptions.IgnoreBindingOverrides));
            saved=profile.SaveBindingOverridesAsJson();
            profile.RemoveAllBindingOverrides();
            Tell(launch.GetBindingDisplayString(0));
            profile.LoadBindingOverridesFromJson(saved);
            Check(launch.GetBindingIndexForControl(keyboard[Key.Q])==0);
            Tell(launch.GetBindingDisplayString(0));
            launch.RemoveBindingOverride(0);
            launch.ApplyBindingOverride("<Keyboard>/g",group:"Desktop");
            Tell(launch.GetBindingDisplayString());
            launch.RemoveAllBindingOverrides();
            move.ApplyBindingOverride(1,"<Keyboard>/upArrow");
            Tell(move.GetBindingDisplayString(0));
            move.RemoveAllBindingOverrides();
            Check(profile.SaveBindingOverridesAsJson()=="");
            Check(keyboard.digit1Key.keyCode==Key.Digit1&&keyboard.digit2Key==keyboard[Key.Digit2]);
            Check(profile.controlSchemes.Count==2&&play.controlSchemes.Count==2);
            var desktop=profile.FindControlScheme("Desktop");
            Check(desktop.HasValue&&desktop.Value.bindingGroup=="Desktop"&&desktop.Value.SupportsDevice(keyboard));
            Check(!profile.FindControlScheme("Missing").HasValue&&profile.FindControlSchemeIndex("pad")==1);
            var needs=desktop.Value.deviceRequirements;
            Check(needs.Count==2&&!needs[0].isOptional&&needs[1].isOptional&&needs[0].controlPath=="<Keyboard>");
            Check(profile.IsUsableWithDevice(keyboard)&&play.IsUsableWithDevice(Gamepad.current));
            profile.bindingMask=mask;
            Check(profile.bindingMask.HasValue&&launch.controls.Count==1&&launch.controls[0]==keyboard.spaceKey);
            Tell(launch.GetBindingDisplayString());
            play.bindingMask=InputBinding.MaskByGroup("Pad");
            Check(launch.controls.Count==0);
            profile.bindingMask=null;
            Check(launch.controls.Count==1&&launch.controls[0]==Gamepad.current.buttonSouth);
            play.bindingMask=null;
            launch.bindingMask=mask;
            Check(launch.controls.Count==1&&launch.GetBindingForControl(keyboard.spaceKey).HasValue);
            launch.bindingMask=null;
            Check(!launch.GetBindingForControl(keyboard.qKey).HasValue&&launch.controls.Count==2);
            InspectSetup();
        }
        void InspectSetup()
        {
            var asset=ScriptableObject.CreateInstance<InputActionAsset>();
            var track=new InputActionMap("Track");
            asset.AddActionMap(track);
            var open=track.AddAction("Open",InputActionType.Button,"<Keyboard>/g",groups:"Desktop");
            var next=track.AddAction("Next",InputActionType.Button);
            next.AddBinding(new InputBinding("<Keyboard>/n",groups:"Desktop"));
            var pad=open.AddBinding("<Gamepad>/buttonEast").WithGroup("Pad").WithName("Travel");
            // AddBinding returns an index on the map. ChangeBinding scoped
            // to an action returns a local index even on interleaved maps.
            Check(pad.valid&&pad.bindingIndex==2&&pad.binding.name=="Travel");
            Check(open.bindings.Count==2&&track.bindings.Count==3);
            Check(track.bindings[1].action=="Next"&&track.bindings[2].action=="Open");
            Check(open.ChangeBindingWithGroup("Pad").bindingIndex==1);
            open.ChangeBinding("Travel").WithPath("<Gamepad>/buttonNorth");
            Check(open.ChangeBindingWithPath("<Gamepad>/buttonNorth").valid);
            open.ChangeBindingWithId(open.bindings[0].id).WithPath("<Keyboard>/o");
            Tell(open.GetBindingDisplayString());
            open.Rename("Launch");
            Check(track.FindAction("Open")==null&&track["Launch"]==open);
            Check(track.bindings[0].action=="Launch"&&track.bindings[2].action=="Launch");
            var nav=asset.AddActionMap("Nav");
            Check(nav.asset==asset&&asset.actionMaps.Count==2);
            open.ChangeBinding(1).Erase();
            Check(open.bindings.Count==1&&track.bindings.Count==2);
            track.Enable();Check(open.enabled&&next.enabled);
            track.Disable();Check(!open.enabled);
            Destroy(asset);
        }
        public void Step()
        {
            if(command==1||command==3){
                launch.Disable();
                operation=launch.PerformInteractiveRebinding(0)
                    .WithControlsHavingToMatchPath("<Keyboard>")
                    .WithControlsExcluding("<Keyboard>/enter")
                    .WithControlsExcluding("<Keyboard>/anyKey")
                    .WithCancelingThrough("<Keyboard>/escape")
                    .OnComplete(Applied).OnCancel(Aborted);
                if(command==3)operation.WithTimeout(.1f);
                operation.Start();
            }
            if(command==2)operation?.Cancel();
            if(command==4)launch.RemoveAllBindingOverrides();
            command=0;
        }
        void Start(){Inspect();}
        void Update(){if(command!=0)Step();}
    }
}
