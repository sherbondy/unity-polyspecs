using System;
using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Measurements
{
    public class ControlReadout:MonoBehaviour
    {
        public XRBaseInteractable[] controls;
        public Transform[] handles;
        public XRSlider slider;
        public XRLever lever;
        public XRKnob knob;
        public XRJoystick joystick;
        public XRGripButton grip;
        public XRPushButton push;
        [NonSerialized] public int pressed,released,changes,activated,deactivated;
        [NonSerialized] public float[] values;
        void OnEnable()
        {
            grip.onPress.AddListener(Press);grip.onRelease.AddListener(Release);
            push.onPress.AddListener(Press);push.onRelease.AddListener(Release);
            lever.onLeverActivate.AddListener(Activate);lever.onLeverDeactivate.AddListener(Deactivate);
            slider.onValueChange.AddListener(Change);knob.onValueChange.AddListener(Change);
            joystick.onValueChangeX.AddListener(Change);joystick.onValueChangeY.AddListener(Change);
            push.onValueChange.AddListener(Change);
        }
        void OnDisable()
        {
            grip.onPress.RemoveListener(Press);grip.onRelease.RemoveListener(Release);
            push.onPress.RemoveListener(Press);push.onRelease.RemoveListener(Release);
            lever.onLeverActivate.RemoveListener(Activate);lever.onLeverDeactivate.RemoveListener(Deactivate);
            slider.onValueChange.RemoveListener(Change);knob.onValueChange.RemoveListener(Change);
            joystick.onValueChangeX.RemoveListener(Change);joystick.onValueChangeY.RemoveListener(Change);
            push.onValueChange.RemoveListener(Change);
        }
        void Press()=>pressed++;
        void Release()=>released++;
        void Activate()=>activated++;
        void Deactivate()=>deactivated++;
        void Change(float amount)=>changes++;

        void LateUpdate()
        {
            if(values==null)values=new float[59];
            int i=0;
            values[i++]=slider.value;values[i++]=lever.value?1:0;values[i++]=knob.value;
            values[i++]=joystick.value.x;values[i++]=joystick.value.y;values[i++]=push.value;
            values[i++]=pressed;values[i++]=released;values[i++]=activated;values[i++]=deactivated;
            values[i++]=changes>0?1:0;
            for(int k=0;k<6;k++){
                var p=handles[k].localPosition;
                var d=handles[k].localRotation*(k==2?Vector3.forward:Vector3.up);
                values[i++]=controls[k].isHovered?1:0;values[i++]=controls[k].isSelected?1:0;
                values[i++]=p.x;values[i++]=p.y;values[i++]=p.z;
                values[i++]=d.x;values[i++]=d.y;values[i++]=d.z;
            }
        }
    }
}
