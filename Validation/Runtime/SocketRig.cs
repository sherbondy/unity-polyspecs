using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

namespace PolySpecs.Measurements
{
    public static class SocketRig
    {
        // Construct the example's authoring data through Unity component APIs.
        static void Assign(object owner,string field,object value)=>
            owner.GetType().GetField(field,BindingFlags.NonPublic|BindingFlags.Instance).SetValue(owner,value);

        public static SocketReadout Create(GameObject root,Key good,Key other)
        {
            root.SetActive(false);
            GameObject Child(string name,Vector3 position)
            {
                var go=new GameObject(name);go.transform.SetParent(root.transform,false);
                go.transform.position=position;
                return go;
            }
            var manager=Child("Manager",Vector3.zero).AddComponent<XRInteractionManager>();
            var data=Child("Readout",Vector3.zero).AddComponent<SocketReadout>();
            data.match=good;
            var rule=new UnityEngine.XR.Content.Interaction.Lock();
            Assign(rule,"m_RequiredKeys",new List<Key>{good});
            T Socket<T>(string name,float x) where T:XRSocketInteractor
            {
                var obj=Child(name,new Vector3(x,0,1));
                var trigger=obj.AddComponent<BoxCollider>();trigger.isTrigger=true;
                trigger.center=new Vector3(.2f,.2f,0);
                trigger.size=new Vector3(.82f,.82f,.4f);
                var socket=obj.AddComponent<T>();
                socket.interactionManager=manager;socket.attachTransform=obj.transform;
                socket.recycleDelayTime=0;socket.showInteractableHoverMeshes=false;
                socket.keepSelectedTargetValid=true;
                return socket;
            }
            data.grid=Socket<XRLockGridSocketInteractor>("Grid",0);
            data.grid.gridWidth=2;data.grid.gridHeight=2;data.grid.cellOffset=new Vector2(.4f,.4f);
            data.grid.keychainLock=rule;
            data.single=Socket<XRLockSocketInteractor>("Single",2);data.single.keychainLock=rule;
            XRGrabInteractable Tile(string name,float x,float y,bool valid)
            {
                var obj=Child(name,new Vector3(x,y,1));
                var body=obj.AddComponent<Rigidbody>();
                body.isKinematic=true;body.useGravity=false;
                var collider=obj.AddComponent<SphereCollider>();collider.radius=.021f;
                var tag=obj.AddComponent<Keychain>();
                Assign(tag,"m_Keys",new List<Key>{valid?good:other});
                var target=obj.AddComponent<XRGrabInteractable>();
                target.interactionManager=manager;
                target.colliders.Clear();target.colliders.Add(collider);
                target.useDynamicAttach=false;target.attachEaseInTime=0;
                target.throwOnDetach=false;target.movementType=XRBaseInteractable.MovementType.Instantaneous;
                return target;
            }
            data.tiles=new[]{
                Tile("West",.06f,.05f,true),Tile("East",.38f,.44f,true),
                Tile("Side",.51f,.08f,false),Tile("Extra",-1,.03f,true),
                Tile("Wrong",2,.04f,false),Tile("Right",2.1f,.1f,true)
            };
            root.SetActive(true);
            Physics.SyncTransforms();
            return data;
        }
    }
}
