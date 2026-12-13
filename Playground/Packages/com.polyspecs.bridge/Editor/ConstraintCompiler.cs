using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Animations;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        void CaptureConstraint(IConstraint c,JObject node,string path)
        {
            if(!Standalone)return;
            var type=c.GetType();
            var sources=new JArray();
            var value=new JObject{
                {"type",TypeKey(type)},{"enabled",((Behaviour)c).enabled},{"constraintActive",c.constraintActive},
                {"weight",c.weight},{"locked",c.locked},{"sources",sources}
            };
            for(int i=0;i<c.sourceCount;i++){
                ConstraintSource s=c.GetSource(i);
                var source=new JObject{{"sourceTransform",Reference(s.sourceTransform,path+".source")},{"weight",s.weight}};
                if(c is ParentConstraint parent){
                    source["translationOffset"]=V(parent.GetTranslationOffset(i));
                    source["rotationOffset"]=V(parent.GetRotationOffset(i));
                }
                sources.Add(source);
            }
            void Position(Vector3 rest,Axis axes){
                value["translationAtRest"]=V(rest);
                value["translationAxis"]=(int)axes;
            }
            void Rotation(Vector3 rest,Axis axes){
                value["rotationAtRest"]=V(rest);
                value["rotationAxis"]=(int)axes;
            }
            switch(c){
                case PositionConstraint pos:
                    Position(pos.translationAtRest,pos.translationAxis);
                    value["translationOffset"]=V(pos.translationOffset);
                    break;
                case RotationConstraint rot:
                    Rotation(rot.rotationAtRest,rot.rotationAxis);
                    value["rotationOffset"]=V(rot.rotationOffset);
                    break;
                case ScaleConstraint size:
                    value["scaleAtRest"]=V(size.scaleAtRest);
                    value["scalingAxis"]=(int)size.scalingAxis;
                    value["scaleOffset"]=V(size.scaleOffset);
                    break;
                case ParentConstraint link:
                    Position(link.translationAtRest,link.translationAxis);
                    Rotation(link.rotationAtRest,link.rotationAxis);
                    break;
                case AimConstraint aim:
                    Rotation(aim.rotationAtRest,aim.rotationAxis);
                    value["rotationOffset"]=V(aim.rotationOffset);
                    value["aimVector"]=V(aim.aimVector);
                    value["upVector"]=V(aim.upVector);
                    value["worldUpType"]=(int)aim.worldUpType;
                    value["worldUpVector"]=V(aim.worldUpVector);
                    value["worldUpObject"]=Reference(aim.worldUpObject,path+".worldUpObject");
                    break;
                case LookAtConstraint look:
                    Rotation(look.rotationAtRest,Axis.X|Axis.Y|Axis.Z);
                    value["rotationOffset"]=V(look.rotationOffset);
                    value["worldUpObject"]=Reference(look.worldUpObject,path+".worldUpObject");
                    value["useUpObject"]=look.useUpObject;
                    value["roll"]=look.roll;
                    break;
                default:
                    report.Warn("PS161",path,"Unrecognized constraint "+type.Name+". Check the authored pose.");
                    return;
            }
            data["constraints"]=true;
            if(node["constraints"]==null)node["constraints"]=new JArray();
            ((JArray)node["constraints"]).Add(value);
        }
    }
}
