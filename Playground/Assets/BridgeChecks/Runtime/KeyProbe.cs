using UnityEngine;
using UnityEngine.Pool;
using UnityEngine.InputSystem;
using TMPro;
using UnityEngine.XR;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Configuration;
using System.Collections.Generic;

namespace PolySpecs.Checks
{
    public class KeyProbe : MonoBehaviour
    {
        class Letter { public string label; }
        public KeyButton key;
        public TMP_InputField field;
        public Animation dial;
        public int received,created,recycled,priorClicks;
        public bool eye,hand,changed,icon,colors;
        public float time;
        readonly LinkedPool<Letter> letters=new LinkedPool<Letter>(()=>new Letter(),collectionCheck:true);
        ObjectPool<Letter> spare;
        void Start()
        {
            spare=new ObjectPool<Letter>(()=>{created++;return new Letter();},null,item=>recycled++,null,true,2,4);
            field.shouldHideSoftKeyboard=true;
            field.resetOnDeActivation=false;
            field.text="UX";field.stringPosition=1;
            key.onClick.AddListener(Press);
            foreach(var device in InputSystem.devices)if(device.layout=="EyeGaze")eye=true;
            var list=new List<UnityEngine.XR.InputDevice>();
            InputDevices.GetDevicesWithCharacteristics(InputDeviceCharacteristics.EyeTracking,list);
            if(list.Count>0)eye=true;
            InputDevices.deviceConnected+=Added;
            dial.Play();
            var state=dial[dial.clip.name];
            state.normalizedTime=1f;
            state.speed=-1.5f;
            dial.Play();
        }
        void Added(UnityEngine.XR.InputDevice device)
        {
            if((device.characteristics&InputDeviceCharacteristics.HandTracking)!=0)hand=true;
        }
        void Update()
        {
            time=dial[dial.clip.name].normalizedTime;
        }
        void Press()
        {
            received++;
            icon=key.image.sprite==key.selected;
            colors=key.colors.colorMultiplier==.8f&&key.colors.normalColor.g>.79f;
            priorClicks=key.clicked;
            using(letters.Get(out var letter)){
                letter.label=key.caption.Trim();
                int n=field.stringPosition;
                field.text=field.text.Insert(n,letter.label);
                field.stringPosition=n+letter.label.Length;
                var echo=spare.Get();
                echo.label=field.text.Remove(n,letter.label.Length);
                changed=echo.label.Length==field.text.Length-1&&field.text[n]==letter.label[0];
                spare.Release(echo);
            }
            Canvas.ForceUpdateCanvases();
        }
        void OnDestroy()
        {
            InputDevices.deviceConnected-=Added;
            letters.Clear();
            spare?.Dispose();
        }
    }
}
