using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.XR.Hands;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        // Explicit node references make the local presentation independent of
        // hierarchy names. These are data only. Unity retains all XRI events.
        static bool CaptureLiveVisual(Component component,JObject node,SceneCompiler scene)
        {
            int Id(Transform t)=>t?scene.Id(t):0;
            int Visual(Renderer r)=>r?Id(r.transform):0;
            JArray Tint(Material m)=>Format.V(m&&m.HasProperty("_BaseColor")?m.GetColor("_BaseColor"):
                m&&m.HasProperty("_Color")?m.GetColor("_Color"):Color.white);
            if(component is SpecsPointerVisual p){
                if(p.enabled&&p.interactor&&p.interactor.enabled&&p.interactor.source!=SpatialSource.Touch){
                    Xr(scene);
                    scene.liveOptions[Id(p.transform)]=()=>p?new JArray(p.enabled&&p.interactor&&p.interactor.enabled,p.showBeam,p.showRing,p.showFingertips,p.diameter,p.beamWidth,p.idleDepth):new JArray(false);
                    node["livePointer"]=new JObject{
                        {"hand",(int)p.interactor.source},{"interactor",Id(p.interactor.transform)},
                        {"art",Id(p.art)},{"beam",Id(p.beam)},{"reticle",Id(p.reticle)},{"ring",Visual(p.ring)},
                        {"dot",Id(p.dot)},{"index",Id(p.index)},{"thumb",Id(p.thumb)},{"view",Id(p.view)},
                        {"depth",p.idleDepth},{"diameter",p.diameter},{"width",p.beamWidth},
                        {"drawBeam",p.showBeam},{"drawRing",p.showRing},{"drawTips",p.showFingertips},
                        {"idle",Tint(p.idle)},{"hover",Tint(p.hover)},{"pressed",Tint(p.pressed)},
                        {"rayIdle",Tint(p.rayIdle)},{"rayHover",Tint(p.rayHover)},{"rayPressed",Tint(p.rayPressed)}
                    };
                }
                return true;
            }
            if(component is SpecsHandVisual h){
                if(h.enabled&&h.provider&&h.provider.enabled&&h.joints?.Length==26&&h.bones?.Length==28&&
                   (h.handedness==Handedness.Left||h.handedness==Handedness.Right)){
                    Xr(scene);
                    var joints=new JArray();var bones=new JArray();
                    foreach(var j in h.joints)joints.Add(Id(j));
                    foreach(var b in h.bones)bones.Add(Id(b));
                    scene.liveOptions[Id(h.transform)]=()=>h?new JArray(h.enabled&&h.provider&&h.provider.enabled,h.showBones,h.showJoints,h.showEstimates,h.thickness):new JArray(false);
                    node["liveHand"]=new JObject{
                        {"hand",h.handedness==Handedness.Left?1:2},{"joints",joints},{"bones",bones},
                        {"measured",Tint(h.measured)},{"estimated",Tint(h.inferred)},
                        {"drawJoints",h.showJoints},{"drawBones",h.showBones},{"drawEstimates",h.showEstimates},
                        {"width",h.thickness}
                    };
                }
                return true;
            }
            return false;
        }
    }
}
