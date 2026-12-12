using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Management;

namespace PolySpecs.XR
{
    /// <summary>Optional explicit hands-only loader. It leaves the display and input backends unchanged.</summary>
    public sealed class SpecsHandsLoader : XRLoaderHelper
    {
        static readonly List<XRHandSubsystemDescriptor> descriptors=new List<XRHandSubsystemDescriptor>();
        public override bool Initialize()
        {
            CreateSubsystem<XRHandSubsystemDescriptor,XRHandSubsystem>(descriptors,SpecsHandSubsystem.Id);
            return GetLoadedSubsystem<XRHandSubsystem>()!=null;
        }
        public override bool Start(){StartSubsystem<XRHandSubsystem>();return true;}
        public override bool Stop(){StopSubsystem<XRHandSubsystem>();return true;}
        public override bool Deinitialize(){DestroySubsystem<XRHandSubsystem>();return true;}
    }
}
