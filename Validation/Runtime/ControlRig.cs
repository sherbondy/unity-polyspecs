using System.Reflection;
using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;

namespace PolySpecs.Measurements
{
    // Only used to construct a temporary scene in SampleLab and in Play Mode.
    public static class ControlRig
    {
        public static ControlReadout Create(GameObject root)
        {
            root.SetActive(false);
            GameObject Child(string name)
            {
                var item=new GameObject(name);
                item.transform.SetParent(root.transform,false);
                return item;
            }
            var manager=Child("Manager").AddComponent<XRInteractionManager>();
            Child("Hands").AddComponent<PolyHands>();
            var right=Child("Right").AddComponent<SpecsInteractor>();
            right.interactionManager=manager;right.source=SpatialSource.Right;
            right.targeting=TargetMode.DirectOnly;right.pokeButtons=false;
            var logger=Child("Readout").AddComponent<ControlReadout>();
            logger.controls=new XRBaseInteractable[6];
            logger.handles=new Transform[6];
            T Add<T>(string name,int i) where T:XRBaseInteractable
            {
                var item=Child(name);
                item.transform.position=new Vector3((i-2.5f)*1.2f,0,1);
                var box=item.AddComponent<BoxCollider>();
                box.size=new Vector3(.74f,.74f,.74f);
                var handle=new GameObject(name+" handle").transform;
                handle.SetParent(item.transform,false);
                var component=item.AddComponent<T>();
                // In a prefab Unity's serializer supplies these empty event
                // instances. AddComponent alone leaves some fields null.
                foreach(var field in typeof(T).GetFields(BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.DeclaredOnly)){
                    if(field.IsDefined(typeof(SerializeField),true)&&field.GetValue(component)==null&&
                        typeof(UnityEngine.Events.UnityEventBase).IsAssignableFrom(field.FieldType))
                        field.SetValue(component,System.Activator.CreateInstance(field.FieldType));
                }
                component.interactionManager=manager;
                component.colliders.Clear();component.colliders.Add(box);
                logger.controls[i]=component;logger.handles[i]=handle;
                return component;
            }
            logger.slider=Add<XRSlider>("Slider",0);
            typeof(XRSlider).GetField("m_Handle",BindingFlags.Instance|BindingFlags.NonPublic).SetValue(logger.slider,logger.handles[0]);
            logger.lever=Add<XRLever>("Lever",1);logger.lever.handle=logger.handles[1];
            logger.knob=Add<XRKnob>("Knob",2);logger.knob.handle=logger.handles[2];
            logger.joystick=Add<XRJoystick>("Stick",3);logger.joystick.handle=logger.handles[3];
            // Match the example Joystick prefab. The field initializer (60°)
            // exceeds the domain of the example's tangent-based height.
            logger.joystick.maxAngle=40;logger.joystick.deadZoneAngle=3.6f;
            logger.grip=Add<XRGripButton>("Grip",4);logger.grip.button=logger.handles[4];
            logger.push=Add<XRPushButton>("Press",5);logger.push.button=logger.handles[5];
            root.SetActive(true);
            Physics.SyncTransforms();
            return logger;
        }
    }
}
