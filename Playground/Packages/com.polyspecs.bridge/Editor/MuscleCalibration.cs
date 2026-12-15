using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        sealed partial class PreviewHuman
        {
            // Local rotations are swing, then twist. A single muscle can
            // drive more than one joint. Measure the frame and the limits
            // separately on each side of neutral, including redistributed
            // twist and missing joints. Never modify an imported Avatar.
            public JObject Calibrate()
            {
                int count=HumanTrait.MuscleCount;
                var map=links.ToObject<int[]>();
                var pose=new HumanPose{bodyPosition=Vector3.zero,bodyRotation=Quaternion.identity,muscles=new float[count]};
                var check=new HumanPose();
                using var human=new HumanPoseHandler(player.avatar,root.transform);
                human.SetHumanPose(ref pose);
                human.GetHumanPose(ref check);
                var rest=bones.Select(b=>b.localRotation).ToArray();
                var joints=new JArray();
                var byIndex=map.Select((node,i)=>(node,i)).Where(t=>t.node>=0).ToDictionary(t=>t.node,t=>t.i);
                for(int i=0;i<bones.Count;i++){
                    int index=byIndex.TryGetValue(i,out int id)?id:-1;
                    var axes=new JArray();
                    if(index>=0)
                        for(int k=0;k<3;k++)axes.Add(HumanTrait.MuscleFromBone(index,k));
                    var bone=bones[i];
                    joints.Add(new JObject{
                        {"parent",bones.IndexOf(bone.parent)},{"index",index},{"axes",axes},
                        {"p",V(bone.localPosition)},{"q",V(rest[i])},{"s",V(bone.localScale)},{"channels",new JArray()}
                    });
                }

                // HumanPose IK goals are normalized by humanScale and
                // expressed in the body frame. Keep both rotation conventions.
                var goals=new JArray();
                for(int i=0;i<Ends.Length;i++){
                    int j=map[(int)Ends[i]];
                    if(j<0){goals.Add(JValue.CreateNull());continue;}
                    var bone=bones[j];
                    var inverse=Quaternion.Inverse(bone.rotation);
                    var basis=inverse*check.bodyRotation;
                    var pos=(check.bodyPosition+check.bodyRotation*check.ikGoalPositions[i])*player.humanScale;
                    goals.Add(new JObject{{"node",j},{"offset",V(inverse*(pos-bone.position))},
                        {"q",V(basis*check.ikGoalRotations[i])},{"internal",V(basis*check.internalIkGoalRotations[i])}});
                }

                const float extent=.75f;
                for(int i=0;i<count;i++){
                    int source=HumanTrait.BoneFromMuscle(i);
                    int axis=Enumerable.Range(0,3).First(k=>HumanTrait.MuscleFromBone(source,k)==i);
                    pose.muscles[i]=extent;
                    human.SetHumanPose(ref pose);
                    var plus=bones.Select(b=>b.localRotation).ToArray();
                    pose.muscles[i]=-extent;
                    human.SetHumanPose(ref pose);
                    pose.muscles[i]=0;
                    for(int j=0;j<bones.Count;j++){
                        int target=(int)joints[j]["index"];
                        if(target<=0)continue;
                        var inverse=Quaternion.Inverse(rest[j]);
                        var positive=HalfAngle(inverse*plus[j])/extent;
                        var negative=-HalfAngle(inverse*bones[j].localRotation)/extent;
                        if(Math.Max(positive.sqrMagnitude,negative.sqrMagnitude)<1e-10f)continue;
                        var dir=(positive.sqrMagnitude>=negative.sqrMagnitude?positive:negative).normalized;
                        bool carry=source!=target&&map[source]>=0;
                        ((JArray)joints[j]["channels"]).Add(new JArray(i,carry?-1:axis,dir.x,dir.y,dir.z,
                            Vector3.Dot(dir,positive),Vector3.Dot(dir,negative)));
                    }
                }

                var weights=CenterWeights(human,ref pose,map);
                return new JObject{
                    {"count",count},{"joints",joints},{"weights",weights},{"goals",goals},
                    {"hips",map[(int)HumanBodyBones.Hips]},
                    {"basis",new JArray(map[(int)HumanBodyBones.LeftUpperLeg],map[(int)HumanBodyBones.RightUpperLeg],
                        map[(int)HumanBodyBones.LeftUpperArm],map[(int)HumanBodyBones.RightUpperArm])}
                };
            }

            static Vector3 HalfAngle(Quaternion q)
            {
                var v=new Vector3(q.x,q.y,q.z);
                if(q.w<0)v=-v;
                float r=v.magnitude;
                return r<1e-8f?v:v*(Mathf.Atan2(r,Mathf.Abs(q.w))/r);
            }

            // Unity positions the root from a weighted centre, with masses
            // redistributed across missing joints. Identify the weights on
            // this Avatar with independent, bounded joint displacements.
            // Solve sum(w p)=0 and sum(w)=1. A small diagonal regularizer
            // resolves coincident joints without amplifying float noise.
            JArray CenterWeights(HumanPoseHandler handler,ref HumanPose pose,int[] map)
            {
                var indices=map.Where((index,bone)=>index>=0&&HumanTrait.GetBoneDefaultHierarchyMass(bone)>0).ToArray();
                int n=indices.Length;
                var normal=new double[n,n+1];
                var rng=new System.Random(612419);
                var row=new Vector3[n];
                for(int sample=0;sample<96;sample++){
                    for(int k=0;k<pose.muscles.Length;k++)pose.muscles[k]=(float)(1.7*rng.NextDouble()-.85);
                    handler.SetHumanPose(ref pose);
                    for(int i=0;i<n;i++)row[i]=bones[indices[i]].position/player.humanScale;
                    for(int i=0;i<n;i++)
                        for(int j=0;j<=i;j++){
                            var a=row[i];var b=row[j];
                            normal[i,j]+=(double)a.x*b.x+(double)a.y*b.y+(double)a.z*b.z;
                        }
                }
                for(int i=0;i<n;i++){
                    for(int j=0;j<=i;j++)normal[j,i]=normal[i,j]+=1+(i==j?1e-9:0);
                    normal[i,n]=1;
                }
                for(int i=0;i<n;i++){
                    double scale=normal[i,i];
                    if(!(scale>0))throw new InvalidOperationException("Cannot determine the Avatar body centre.");
                    for(int j=i;j<=n;j++)normal[i,j]/=scale;
                    for(int k=0;k<n;k++){
                        if(k==i)continue;
                        double f=normal[k,i];
                        for(int j=i;j<=n;j++)normal[k,j]-=f*normal[i,j];
                    }
                }
                var result=new JArray();
                for(int i=0;i<n;i++)result.Add(new JArray(indices[i],(float)normal[i,n]));
                return result;
            }
        }
    }
}
