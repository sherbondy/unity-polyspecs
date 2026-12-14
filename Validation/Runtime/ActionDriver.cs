using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Samples.RebindUI;

namespace PolySpecs.Lab
{
    // Drive the installed sample through its public API. All edits are
    // runtime overrides on the exported copy of the project action graph.
    public sealed class ActionDriver : MonoBehaviour
    {
        public RebindActionUI widget;
        public Text label;
        public InputActionReference original;
        public int command,driven,changes,presses,releases,checks;
        public string saved;
        public string display;
        public int keyCount;
        InputAction jump;
        int slot;
        void OnEnable()
        {
            InputSystem.onActionChange+=Changed;
        }
        void OnDisable()
        {
            InputSystem.onActionChange-=Changed;
        }
        void Changed(object target,InputActionChange change)
        {
            if(change==InputActionChange.BoundControlsChanged)changes++;
        }
        void Start()
        {
            var actions=InputSystem.actions;
            jump=actions.FindAction("Player/Jump");
            if(jump==original.action&&actions==original.asset&&actions.actionMaps.Count==2)checks++;
            var map=jump.actionMap;
            if(map.enabled&&map.asset==actions&&map.actions.Count==9&&map.Contains(jump))checks++;
            if(widget.ResolveActionAndBinding(out var action,out int index)&&action==jump&&index==0)checks++;
            slot=index;
            var binding=jump.bindings[slot];
            if(binding.effectivePath==binding.path&&binding.id.ToString()==widget.bindingId)checks++;
            var id=new Guid(widget.bindingId);
            if(Guid.TryParse(id.ToString("N"),out var read)&&read==id)checks++;
            var copy=binding;
            copy.overridePath="<Keyboard>/escape";
            if(copy.hasOverrides&&copy.effectivePath!=jump.bindings[slot].effectivePath)checks++;
            var listing=new List<InputAction>();
            if(InputSystem.ListEnabledActions(listing)>=19&&listing.Contains(jump))checks++;
            if(actions.FindAction("Player/Move").bindings[1].isComposite)checks++;
            widget.UpdateBindingDisplay();
            display=label.text;
            jump.performed+=OnPress;
            jump.canceled+=OnRelease;
        }
        void OnPress(InputAction.CallbackContext context){if(context.performed)presses++;}
        void OnRelease(InputAction.CallbackContext context){if(context.canceled)releases++;}
        void OnDestroy()
        {
            if(jump==null)return;
            jump.performed-=OnPress;
            jump.canceled-=OnRelease;
        }
        void Update()
        {
            if(Keyboard.current!=null&&Keyboard.current[Key.Q].wasPressedThisFrame)keyCount++;
            if(command==0)return;
            switch(command){
                case 1:widget.StartInteractiveRebind();break;
                case 2:saved=InputSystem.actions.SaveBindingOverridesAsJson();widget.ResetToDefault();break;
                case 3:InputSystem.actions.LoadBindingOverridesFromJson(saved);break;
                case 4:widget.ResetToDefault();break;
                case 5:jump.ApplyBindingOverride(slot,"");break;
                case 6:jump.ApplyBindingOverride(slot,"<Keyboard>/q");break;
                case 7:widget.ongoingRebind?.Cancel();break;
            }
            display=label.text;
            driven++;command=0;
        }
    }
}
