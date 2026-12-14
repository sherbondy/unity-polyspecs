using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Utilities;

namespace PolySpecs.Checks
{
    public sealed class PlayerRouteProbe : MonoBehaviour
    {
        public PlayerInput player;
        public PlayerRouteProbe child;
        public string calls="";
        public int command;
        public bool input;
        public string selected;
        public bool device;

        // Used by the Unity tests and by the editor when building the fixture.
        public static PlayerRouteProbe Create(int mode)
        {
            var asset=ScriptableObject.CreateInstance<InputActionAsset>();
            var flight=asset.AddActionMap("Flight");
            flight.AddAction("tilt",InputActionType.Value,expectedControlLayout:"Vector2")
                .AddCompositeBinding("2DVector").With("up","<Keyboard>/w").With("right","<Keyboard>/d");
            flight.AddAction("tap A",InputActionType.Button,"<Keyboard>/space");
            flight.AddAction("drop",InputActionType.Button,"<Keyboard>/r");
            asset.AddActionMap("Chart").AddAction("home",InputActionType.Button,"<Keyboard>/enter");
            var go=new GameObject("Route "+mode);
            go.SetActive(false);
            var p=go.AddComponent<PlayerInput>();
            p.notificationBehavior=(PlayerNotifications)mode;
            p.actions=asset;
            p.defaultActionMap="Flight";
            var root=go.AddComponent<PlayerRouteProbe>();root.player=p;
            var node=new GameObject("Listener "+mode);
            node.transform.SetParent(go.transform,false);
            root.child=node.AddComponent<PlayerRouteProbe>();
#if UNITY_EDITOR
            if(mode==(int)PlayerNotifications.InvokeUnityEvents){
                var list=new List<PlayerInput.ActionEvent>();
                foreach(var action in asset){
                    var signal=new PlayerInput.ActionEvent(action);
                    UnityEditor.Events.UnityEventTools.AddPersistentListener(signal,root.OnRelay);
                    list.Add(signal);
                }
                p.actionEvents=new ReadOnlyArray<PlayerInput.ActionEvent>(list.ToArray());
            }
#endif
            go.SetActive(true);
            return root;
        }
        void OnEnable()
        {
            if(player!=null&&player.notificationBehavior==PlayerNotifications.InvokeCSharpEvents)
                player.onActionTriggered+=OnRelay;
        }
        void OnDisable()
        {
            if(player!=null)player.onActionTriggered-=OnRelay;
        }
        void OnTilt(InputValue value)
        {
            var axis=value.Get<Vector2>();
            calls+=axis.x>.5f?"R":axis.y>.5f?"U":"0";
        }
        void OnTapA(InputValue value){calls+=value.isPressed&&value.Get<float>()>.5f?"T":"!";}
        void OnDrop(){calls+="D";}
        void OnHome(InputValue value){if(value.Get()!=null)calls+="H";}
        public void OnRelay(InputAction.CallbackContext context)
        {
            calls+=context.started?"(":context.canceled?")":"*";
            if(!context.performed)return;
            var name=context.action.name;
            if(name=="tilt")calls+=context.ReadValue<Vector2>().x>.5f?"R":"U";
            else calls+=name=="tap A"?"T":name=="drop"?"D":name=="home"?"H":"!";
        }
        public void Step()
        {
            if(player==null)return;
            if(command==1)player.SwitchCurrentActionMap("Chart");
            if(command==2)player.DeactivateInput();
            if(command==3)player.ActivateInput();
            if(command==4)player.currentActionMap=player.actions.FindActionMap("Flight");
            if(command==5)player.enabled=false;
            if(command==6)player.enabled=true;
            command=0;
            input=player.inputIsActive;
            selected=player.currentActionMap?.name;
            device=player.GetDevice<Keyboard>()!=null;
        }
        void Update(){Step();}
    }
}
