using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.XR.Interaction.Toolkit.UI;

namespace PolySpecs.XR
{
    /// <summary>Register a world-space Canvas for fingertip and ray testing on the SPECS rig.</summary>
    [RequireComponent(typeof(Canvas),typeof(TrackedDeviceGraphicRaycaster))]
    [DisallowMultipleComponent, AddComponentMenu("PolySpecs/Spatial Canvas")]
    public sealed class SpecsCanvas : MonoBehaviour
    {
        internal static readonly List<SpecsCanvas> Active=new List<SpecsCanvas>();
        Canvas panel;
        TrackedDeviceGraphicRaycaster caster;
        void OnEnable()
        {
            panel=GetComponent<Canvas>();
            caster=GetComponent<TrackedDeviceGraphicRaycaster>();
            if(!Active.Contains(this))Active.Add(this);
        }
        void OnDisable()=>Active.Remove(this);
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void Clear()=>Active.Clear();
        // Resolve a near hit before XRI performs selection. This prevents
        // selecting a 3D object behind a UI graphic with the same pinch.
        internal void Query(int mask,bool direct,Vector3 tip,Ray ray,ref float best,
            ref int depth,ref GameObject graphic,ref Ray nearRay)
        {
            if(!panel||!panel.isActiveAndEnabled||!caster||!caster.isActiveAndEnabled||panel.renderMode!=RenderMode.WorldSpace)return;
            var camera=panel.worldCamera;
            if(!camera)return;
            var targets=GraphicRegistry.GetRaycastableGraphicsForCanvas(panel);
            for(int i=0;i<targets.Count;i++)
            {
                var g=targets[i];
                if(!g||!g.isActiveAndEnabled||!g.raycastTarget||g.canvasRenderer.cull||g.depth<0||
                    (mask&(1<<g.gameObject.layer))==0)continue;
                var transform=g.rectTransform;
                Vector3 normal=transform.forward;
                float distance;
                Vector3 hit;
                if(direct)
                {
                    float signed=Vector3.Dot(transform.position-tip,normal);
                    distance=Mathf.Abs(signed);hit=tip+normal*signed;
                }
                else
                {
                    float denominator=Vector3.Dot(ray.direction,normal);
                    if(denominator<.00001f)continue;
                    distance=Vector3.Dot(transform.position-ray.origin,normal)/denominator;
                    if(distance<0)continue;
                    hit=ray.GetPoint(distance);
                }
                if(distance>best+.00001f||Mathf.Abs(distance-best)<.00001f&&g.depth<depth)continue;
                // Match the XRI graphic raycaster for both expanded and
                // inset hit regions, including the direct fingertip prepass.
                var local=transform.InverseTransformPoint(hit);
                var rect=transform.rect;
                var padding=g.raycastPadding;
                if(local.x<rect.xMin+padding.x||local.x>rect.xMax-padding.z||
                   local.y<rect.yMin+padding.y||local.y>rect.yMax-padding.w)continue;
                Vector3 screen=camera.WorldToScreenPoint(hit);
                if(screen.z<=0||!g.Raycast(screen,camera))continue;
                best=distance;graphic=g.gameObject;depth=g.depth;
                if(direct)nearRay=new Ray(hit-normal*.05f,normal);
            }
        }
    }
}
