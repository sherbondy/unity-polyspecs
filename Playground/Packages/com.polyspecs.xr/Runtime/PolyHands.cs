using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Hands;
namespace PolySpecs.XR
{
    /// <summary>Start and drive the PolySpecs XR Hands subsystem in Unity Play Mode. One owner per rig.</summary>
    [AddComponentMenu("PolySpecs/XR Hands"),DisallowMultipleComponent,DefaultExecutionOrder(-31900)]
    public sealed class PolyHands : MonoBehaviour
    {
        [Tooltip("Optional XR Origin used to express joint poses in tracking space. Leave empty for Unity world coordinates.")]
        public Transform trackingOrigin;
        [Tooltip("Query real surfaces in the standalone Lens. Requires a compatible device.")]
        public bool worldQueries;
        /// <summary>Running subsystem managed by this component, or null if a different provider is active.</summary>
        public XRHandSubsystem Subsystem {get;private set;}
        static PolyHands owner;
        bool created,started;
        void OnEnable()
        {
            if(owner&&owner!=this){Debug.LogWarning("Only one PolyHands driver may run.",this);return;}
            var systems=new List<XRHandSubsystem>();SubsystemManager.GetSubsystems(systems);
            if(systems.Exists(s=>s.running&&!(s is SpecsHandSubsystem)))
            {Debug.LogWarning("An XR Hands provider is already running. PolySpecs will not replace it.",this);return;}
            Subsystem=systems.Find(s=>s is SpecsHandSubsystem);
            if(Subsystem==null)
            {
                var descriptors=new List<XRHandSubsystemDescriptor>();
                SubsystemManager.GetSubsystemDescriptors(descriptors);
                Subsystem=descriptors.Find(x=>x.id==SpecsHandSubsystem.Id)?.Create();
                created=true;
            }
            if(Subsystem==null){Debug.LogError("PolySpecs XR Hands subsystem is unavailable.",this);return;}
            owner=this;SpecsHandSubsystem.origin=trackingOrigin;
            if(!Subsystem.running){Subsystem.Start();started=true;}
        }
        void OnDisable()
        {
            if(owner!=this)return;
            if(started&&Subsystem?.running==true)Subsystem.Stop();
            if(created&&Subsystem!=null)Subsystem.Destroy();
            started=created=false;Subsystem=null;SpecsHandSubsystem.origin=null;owner=null;
        }
    }
}
