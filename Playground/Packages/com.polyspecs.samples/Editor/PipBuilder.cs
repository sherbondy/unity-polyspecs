using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        const string Russet="FF7234",Fur="FF9B41",Mask="FFF3D9",Paws="522D46",Eye="241F39";
        static Transform Plum(Transform parent,string name,string color,float x,float y,float z,
            float w,float h,float d,bool lit=true)
        {
            var t=Orb(parent,name,color,x,y,z,w,lit);
            t.localScale=new Vector3(w,h,d);return t;
        }
        static void MakePip(Transform root)
        {
            var body=Group("Model",root);
            Plum(body,"Belly",Russet,0,.109f,-.021f,.166f,.17f,.176f);
            Plum(body,"Bib",Mask,0,.097f,.022f,.145f,.135f,.115f);
            Plum(body,"Scarf","2DBAA4",0,.158f,.005f,.186f,.049f,.158f);
            Plum(body,"Knot","5EE9AF",.082f,.152f,.047f,.046f,.041f,.039f);
            var head=Group("Head",body,0,.234f,.035f);
            Plum(head,"Coat",Fur,0,.008f,0,.25f,.194f,.212f);
            Plum(head,"Muzzle",Mask,0,-.024f,.068f,.184f,.093f,.105f);
            Plum(head,"Nose",Eye,0,-.007f,.122f,.035f,.027f,.023f,false);
            for(int side=-1;side<=1;side+=2){
                var ear=Group(side<0?"Left ear":"Right ear",head,.079f*side,.061f,-.014f);
                ear.localRotation=Quaternion.Euler(-6,0,-30*side);
                Plum(ear,"Ear",Paws,0,.029f,0,.081f,.132f,.055f);
                Plum(ear,"Inside","F48570",0,.027f,.014f,.06f,.104f,.044f,false);
                Plum(head,"Cheek",Mask,.069f*side,-.024f,.052f,.119f,.086f,.093f);
                Plum(head,"Ink",Eye,.058f*side,.013f,.096f,.027f,.038f,.018f,false);
                Orb(head,"Catchlight","FFFFFF",.058f*side-.004f,.021f,.106f,.008f);
                Plum(head,"Blush","FFA192",.085f*side,-.012f,.091f,.034f,.015f,.012f,false);
                var foot=Group(side<0?"Left foot":"Right foot",body,.047f*side,.066f,.026f);
                Plum(foot,"Boot",Paws,0,-.036f,.022f,.064f,.065f,.068f);
                Plum(foot,"Leg",Fur,0,-.003f,.012f,.06f,.093f,.057f);
                Plum(body,"Back paw",Paws,.058f*side,.032f,-.066f,.066f,.062f,.068f);
            }
            MakeTail(body);
        }
        static void MakeTail(Transform parent)
        {
            var tail=Group("Tail",parent,.041f,.081f,-.062f);
            var bones=new Transform[6];
            Vector3 Along(float t)=>new Vector3(.173f*t, .16f*t*t-.027f*Mathf.Sin(t*Mathf.PI),-.245f*t+.032f*t*t);
            for(int i=0;i<bones.Length;i++){
                var p=i==0?Along(0):Along(.2f*i)-Along(.2f*(i-1));
                bones[i]=Group("Bone "+i,i==0?tail:bones[i-1],p.x,p.y,p.z);
            }
            var mesh=new Mesh{name="Brush"};
            var points=new List<Vector3>();var weights=new List<BoneWeight>();var uv=new List<Vector2>();
            var orange=new List<int>();var cream=new List<int>();
            const int segments=24,sides=12;
            for(int i=0;i<=segments;i++){
                float t=(float)i/segments;
                var center=Along(t);
                var axis=(Along(t+.001f)-Along(t-.001f)).normalized;
                var right=Vector3.Cross(Vector3.up,axis).normalized;
                var up=Vector3.Cross(axis,right);
                float radius=.008f+.064f*Mathf.Pow(Mathf.Max(0,Mathf.Sin(Mathf.PI*t)),.67f)*(.65f+.62f*t);
                for(int j=0;j<sides;j++){
                    float a=j*2*Mathf.PI/sides;
                    points.Add(center+radius*(right*Mathf.Cos(a)+up*Mathf.Sin(a)));
                    int k=Mathf.Min(4,(int)(5*t));
                    weights.Add(new BoneWeight{boneIndex0=k,boneIndex1=k+1,weight0=1-(5*t-k),weight1=5*t-k});
                    uv.Add(new Vector2(t,(float)j/sides));
                    if(i==0)continue;
                    int p=i*sides+j,q=i*sides+(j+1)%sides;
                    var band=i>=17+(j%2)?cream:orange;
                    band.AddRange(new[]{p-sides,q-sides,p,q-sides,q,p});
                }
            }
            mesh.SetVertices(points);mesh.SetUVs(0,uv);mesh.subMeshCount=2;
            mesh.SetTriangles(orange,0);mesh.SetTriangles(cream,1);
            mesh.RecalculateBounds();mesh.RecalculateNormals();
            mesh.bindposes=bones.Select(b=>b.worldToLocalMatrix*tail.localToWorldMatrix).ToArray();
            mesh.boneWeights=weights.ToArray();
            AssetDatabase.CreateAsset(mesh,dir+"/Brush.asset");
            var renderer=tail.gameObject.AddComponent<SkinnedMeshRenderer>();
            renderer.sharedMesh=mesh;renderer.bones=bones;renderer.rootBone=bones[0];renderer.updateWhenOffscreen=true;
            renderer.sharedMaterials=new[]{Paint(Russet,true),Paint(Mask,true)};
        }
        static Animator PipController(Transform traveler)
        {
            var animator=traveler.gameObject.AddComponent<Animator>();
            animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            var graph=AnimatorController.CreateAnimatorControllerAtPath(dir+"/Pip.controller");
            graph.AddParameter("Jump",AnimatorControllerParameterType.Trigger);
            graph.AddParameter("Chirp",AnimatorControllerParameterType.Trigger);
            var machine=graph.layers[0].stateMachine;
            AnimatorState State(string name,float length,float amplitude,bool loop)
            {
                var clip=new AnimationClip{name=name,frameRate=60};
                void Track(string path,string key,float a,float b,float c,float d)
                {
                    var curve=new AnimationCurve(new Keyframe(0,a),new Keyframe(length*.24f,b),new Keyframe(length*.52f,c),
                        new Keyframe(length*.78f,d),new Keyframe(length,a));
                    AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve(path,typeof(Transform),key),curve);
                }
                bool jump=name=="Hop";
                Track("Model","m_LocalPosition.y",0,.004f*amplitude,.009f*amplitude,.004f*amplitude);
                Track("Model/Head","localEulerAnglesRaw.z",0,-4*amplitude,0,4*amplitude);
                Track("Model/Head","localEulerAnglesRaw.x",0,-3*amplitude,0,3*amplitude);
                Track("Model/Left foot","localEulerAnglesRaw.x",0,jump?-38:-2,0,jump?30:2);
                Track("Model/Right foot","localEulerAnglesRaw.x",0,jump?33:2,0,jump?-34:-2);
                Track("Model/Head/Left ear","localEulerAnglesRaw.z",30,25*amplitude,30,26);
                Track("Model/Head/Right ear","localEulerAnglesRaw.z",-30,-26,-30,-25*amplitude);
                string chain="Model/Tail";
                for(int i=0;i<6;i++)
                {
                    chain+="/Bone "+i;
                    float pitch=(i<2?5:9)*amplitude;
                    float z=2.4f*i;
                    Track(chain,"localEulerAnglesRaw.x",z,pitch,-z,-pitch);
                    Track(chain,"localEulerAnglesRaw.y",0,-.4f*pitch,0,.4f*pitch);
                }
                var settings=AnimationUtility.GetAnimationClipSettings(clip);
                settings.loopTime=loop;settings.stopTime=length;AnimationUtility.SetAnimationClipSettings(clip,settings);
                if(jump)AnimationUtility.SetAnimationEvents(clip,new[]{new AnimationEvent{
                    time=.60f,functionName="Footfall",intParameter=1
                }});
                // Build curves and events before creating the persistent asset. A later
                // synchronous audio import can otherwise reload the empty on-disk clip.
                AssetDatabase.CreateAsset(clip,dir+"/"+name+".anim");
                EditorUtility.SetDirty(clip);
                AssetDatabase.SaveAssetIfDirty(clip);
                if(AnimationUtility.GetCurveBindings(clip).Length<19||(jump&&clip.events.Length!=1))
                    throw new System.InvalidOperationException("Missing animation data in "+name);
                var state=machine.AddState(name);state.motion=clip;return state;
            }
            var idle=State("Idle",1.6f,1,true);
            var leap=State("Hop",.72f,1.7f,false);
            var chirp=State("Greet",.63f,2f,false);
            void Action(AnimatorState state,string trigger)
            {
                var to=machine.AddAnyStateTransition(state);
                to.hasExitTime=false;to.hasFixedDuration=true;to.duration=.062f;
                to.canTransitionToSelf=false;to.AddCondition(AnimatorConditionMode.If,0,trigger);
                var back=state.AddTransition(idle);
                back.hasExitTime=true;back.exitTime=.86f;back.hasFixedDuration=true;back.duration=.08f;
            }
            Action(leap,"Jump");Action(chirp,"Chirp");machine.defaultState=idle;
            EditorUtility.SetDirty(graph);animator.applyRootMotion=false;animator.runtimeAnimatorController=graph;
            return animator;
        }
    }
}
