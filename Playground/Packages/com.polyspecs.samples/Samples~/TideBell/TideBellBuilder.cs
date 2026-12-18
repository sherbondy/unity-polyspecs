#if UNITY_EDITOR
using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.XR;
using UnityEngine.SceneManagement;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using Unity.XR.CoreUtils;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.TideBell
{
    public sealed class TideBellBuilder
    {
        const string Ink="102039",Sea="12638C",Water="1688AB",Sky="80E5FF",
            Mint="63F5B5",White="FFF6E9",Red="FF633D",Sun="FFD05C",Shade="1D4360";
        readonly Dictionary<string,Material> colors=new Dictionary<string,Material>();
        string folder;
        int sequence;

        [MenuItem("Tools/PolySpecs/Samples/Tide Bell/Practice board")]
        static void Practice()=>Create(true);
        [MenuItem("Tools/PolySpecs/Samples/Tide Bell/Tracked tabletop")]
        static void Spatial()=>Create(false);

        public static string Create(bool practice)
        {
            if(Application.isPlaying||!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())return null;
            var title=practice?"Tide Bell Practice":"Tide Bell";
            var folder=AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets",title));
            if(string.IsNullOrEmpty(folder))throw new IOException("Could not create a sample folder.");
            var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
            var kit=new TideBellBuilder{folder=folder};
            kit.Construct(practice);
            AssetDatabase.SaveAssets();
            var path=folder+"/"+title+".unity";
            if(!EditorSceneManager.SaveScene(scene,path))throw new IOException("Could not save the sample.");
            Selection.activeGameObject=GameObject.Find("Harbor");
            return path;
        }

        static Color Tint(string hex)
        {
            ColorUtility.TryParseHtmlString("#"+hex,out var c);
            return c;
        }
        Material Paint(string hex)
        {
            if(colors.TryGetValue(hex,out var m))return m;
            var shader=Shader.Find("Universal Render Pipeline/Unlit")??Shader.Find("Unlit/Color");
            m=new Material(shader){name="Harbor "+hex,color=Tint(hex)};
            AssetDatabase.CreateAsset(m,folder+"/Color "+hex+".mat");
            colors.Add(hex,m);
            return m;
        }
        static Transform Group(string name,Transform parent,float x=0,float y=0,float z=0)
        {
            var t=new GameObject(name).transform;
            t.SetParent(parent,false);
            t.localPosition=new Vector3(x,y,z);
            return t;
        }
        static Vector3 Point(float r,float degrees,float y=0)
        {
            float a=degrees*Mathf.Deg2Rad;
            return new Vector3(Mathf.Sin(a)*r,y,Mathf.Cos(a)*r);
        }
        static TextMesh Label(Transform parent,string text,float height,float size,string hex)
        {
            var label=Group(text,parent,0,height,.72f).gameObject.AddComponent<TextMesh>();
            label.alignment=TextAlignment.Center;
            label.anchor=TextAnchor.MiddleCenter;
            label.fontSize=96;
            label.characterSize=size*10/96;
            label.text=text;
            label.color=Tint(hex);
            return label;
        }

        // Bake one mesh per moving part, one submesh per solid colour.
        // This keeps dozens of dial markings out of the update loop.
        sealed class Part
        {
            readonly List<Vector3> vertices=new List<Vector3>();
            readonly Dictionary<string,List<int>> faces=new Dictionary<string,List<int>>();
            public void Tri(string tint,Vector3 a,Vector3 b,Vector3 c,bool both=false)
            {
                if(!faces.TryGetValue(tint,out var indices))
                {
                    indices=new List<int>();
                    faces[tint]=indices;
                }
                int i=vertices.Count;
                vertices.Add(a);
                vertices.Add(b);
                vertices.Add(c);
                indices.Add(i);indices.Add(i+1);indices.Add(i+2);
                if(both){indices.Add(i);indices.Add(i+2);indices.Add(i+1);}
            }
            public void Band(string tint,float inner,float outer,float start,float end,float y,
                float depth=0,int steps=40,float x=0,float z=0)
            {
                var center=new Vector3(x,y,z);
                for(int i=0;i<steps;i++)
                {
                    float a=Mathf.Lerp(start,end,(float)i/steps),b=Mathf.Lerp(start,end,(i+1f)/steps);
                    var p=center+Point(inner,a);
                    var u=center+Point(outer,a);
                    var v=center+Point(outer,b);
                    var r=center+Point(inner,b);
                    Tri(tint,p,u,v);
                    if(inner>0)Tri(tint,p,v,r);
                    if(depth>0){
                        var d=Vector3.down*depth;
                        Tri(tint,u,u+d,v);
                        Tri(tint,u+d,v+d,v);
                    }
                }
            }
            public void Apply(TideBellBuilder owner,Transform part)
            {
                var mesh=new Mesh{name=part.name};
                mesh.SetVertices(vertices);
                mesh.subMeshCount=faces.Count;
                var materials=new List<Material>();
                foreach(var pair in faces){
                    mesh.SetTriangles(pair.Value,materials.Count);
                    materials.Add(owner.Paint(pair.Key));
                }
                mesh.RecalculateBounds();
                mesh.RecalculateNormals();
                AssetDatabase.CreateAsset(mesh,owner.folder+"/Part "+(++owner.sequence)+".asset");
                part.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
                part.gameObject.AddComponent<MeshRenderer>().sharedMaterials=materials.ToArray();
            }
        }

        void Waterline(Transform board)
        {
            var sea=new Part();
            sea.Band(Ink,0,.193f,0,360,.009f,.009f,72);
            sea.Band(Sea,0,.178f,0,360,.01f,.001f,72);
            sea.Band(Water,0,.146f,0,360,.011f,.001f,72);
            sea.Band(Sky,.187f,.189f,0,360,.01f,0,72);
            for(int i=0;i<48;i++)
                sea.Band(i%12==0?Sun:White,i%4==0?.168f:.18f,.185f,i*7.5f-.4f,i*7.5f+.4f,.012f,0,1);
            for(int i=0;i<6;i++)
            {
                sea.Band(Sky,.029f,.032f,i*60+20,i*60+53,.012f,0,6);
                sea.Band(Sea,.062f,.064f,i*60+5,i*60+42,.012f,0,8);
                sea.Band(Sea,.132f,.134f,i*60,i*60+29,.012f,0,8);
            }
            sea.Apply(this,board);
        }

        Transform Boat(Transform board)
        {
            var boat=Group("Skiff",board,0,0,-.105f);
            var hull=new Part();
            hull.Band(Shade,0,.022f,0,360,.013f,0,16);
            hull.Band(Red,0,.015f,0,360,.021f,.007f,12);
            hull.Tri(Red,new Vector3(-.015f,.021f,0),new Vector3(0,.021f,.029f),new Vector3(.015f,.021f,0));
            hull.Band(White,0,.011f,0,360,.022f,.001f,12);
            hull.Band(Ink,0,.0017f,0,360,.056f,.034f,6);
            var head=new Vector3(0,.055f,0);
            hull.Tri(White,new Vector3(-.022f,.026f,-.005f),head,new Vector3(-.002f,.026f,.006f),true);
            hull.Tri(Sun,new Vector3(.002f,.024f,.006f),new Vector3(0,.048f,0),new Vector3(.015f,.024f,-.003f),true);
            hull.Tri(Red,new Vector3(-.016f,.055f,0),head,new Vector3(0,.05f,0),true);
            hull.Apply(this,boat);
            return boat;
        }

        void Markers(BellCourse course)
        {
            var board=course.transform;
            course.bells=new Transform[3];
            course.rings=new GameObject[3];
            course.chimes=new AudioClip[3];
            for(int i=0;i<3;i++)
            {
                var p=Point(.108f,new[]{-70,12,110}[i]);
                var buoy=Group("Bell "+(i+1),board,p.x,0,p.z);
                var mark=new Part();
                mark.Band(Shade,0,.023f,0,360,.013f,.001f,24);
                mark.Band(Sky,.017f,.021f,0,360,.014f,0,24);
                mark.Band(White,0,.006f,0,360,.022f,.008f,8);
                mark.Apply(this,buoy);
                course.bells[i]=buoy;
                var ring=Group("Lit",buoy);
                var halo=new Part();
                halo.Band(Mint,.016f,.025f,0,360,.016f,.003f,24);
                halo.Band(Mint,0,.009f,0,360,.031f,.01f,10);
                halo.Apply(this,ring);
                course.rings[i]=ring.gameObject;
                course.chimes[i]=Chime(i,new[]{523.25f,659.26f,784f}[i]);
            }
            course.beacon=Group("Gold bell",board);
            var light=new Part();
            light.Band(Sun,.017f,.027f,0,360,.017f,.004f,24);
            light.Band(Sun,0,.012f,0,360,.04f,.014f,8);
            light.Band(White,0,.007f,0,360,.044f,.004f,8);
            for(int i=0;i<4;i++)
                light.Tri(Sun,Point(.029f,i*90-10,.02f),Point(.036f,i*90,.02f),Point(.029f,i*90+10,.02f));
            light.Apply(this,course.beacon);
            course.cursor=Group("Destination",board);
            var pointer=new Part();
            pointer.Band(Mint,.012f,.015f,0,360,.017f,0,20);
            pointer.Band(White,0,.003f,0,360,.017f,0,10);
            pointer.Apply(this,course.cursor);
            course.wake=new Transform[3];
            for(int i=0;i<course.wake.Length;i++)
            {
                var foam=new Part();
                foam.Band(i==0?White:Sky,0,.005f-i*.0013f,0,360,.015f,0,7);
                course.wake[i]=Group("Spray",board);
                foam.Apply(this,course.wake[i]);
            }
        }

        AudioClip Chime(int index,float hz)
        {
            const int rate=22050;
            int n=rate/2;
            string path=folder+"/Bell "+(index+1)+".wav";
            using(var stream=new BinaryWriter(File.Create(path)))
            {
                stream.Write("RIFF".ToCharArray());stream.Write(36+n*2);stream.Write("WAVEfmt ".ToCharArray());
                stream.Write(16);stream.Write((short)1);stream.Write((short)1);
                stream.Write(rate);stream.Write(rate*2);stream.Write((short)2);stream.Write((short)16);
                stream.Write("data".ToCharArray());stream.Write(n*2);
                for(int i=0;i<n;i++)
                {
                    double t=(double)i/rate,a=t*hz*2*Math.PI;
                    double envelope=Math.Min(1,t*300)*Math.Exp(-9*t)*Math.Min(1,(n-i)/80d);
                    stream.Write((short)(13000*envelope*(Math.Sin(a)+.4*Math.Sin(a*2.01)+.13*Math.Sin(a*3.02))));
                }
            }
            AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
            return AssetDatabase.LoadAssetAtPath<AudioClip>(path);
        }

        void Construct(bool practice)
        {
            var root=Group("Harbor",null);
            var space=Group("Camera offset",root);
            var eye=Group("Main Camera",space).gameObject.AddComponent<Camera>();
            eye.tag="MainCamera";
            eye.nearClipPlane=.03f;
            eye.clearFlags=CameraClearFlags.SolidColor;
            eye.backgroundColor=Tint("09182B");
            eye.fieldOfView=38;
            eye.gameObject.AddComponent<AudioListener>();
            var rig=root.gameObject.AddComponent<XROrigin>();
            rig.Camera=eye;
            rig.CameraFloorOffsetObject=space.gameObject;
            rig.CameraYOffset=0;
            var driver=eye.gameObject.AddComponent<TrackedPoseDriver>();
            driver.positionInput=new InputActionProperty(new InputAction("Position",InputActionType.Value,"<XRHMD>/centerEyePosition"));
            driver.rotationInput=new InputActionProperty(new InputAction("Rotation",InputActionType.Value,"<XRHMD>/centerEyeRotation"));
            driver.trackingStateInput=new InputActionProperty(new InputAction("Tracking",InputActionType.Value,"<XRHMD>/trackingState"));

            var game=root.gameObject.AddComponent<TideBell>();
            game.eye=eye;
            game.space=space;
            game.practice=practice;
            game.heading=Label(eye.transform,"TIDE  BELL",.124f,.025f,White);
            game.caption=Label(eye.transform,practice?"Pinch and steer the boat":"Aim at a clear, flat table",.099f,.012f,Mint);
            var board=Group("The harbor",null,0,-.044f,.91f);
            board.localRotation=Quaternion.Euler(-52,0,0);
            var course=board.gameObject.AddComponent<BellCourse>();
            game.course=course;
            Waterline(board);
            course.boat=Boat(board);
            course.sound=board.gameObject.AddComponent<AudioSource>();
            course.sound.playOnAwake=false;
            course.sound.spatialBlend=.6f;
            Markers(course);
            course.Begin();
            if(practice)return;

            board.gameObject.SetActive(false);
            var session=Group("AR Session",null).gameObject.AddComponent<ARSession>();
            session.matchFrameRateRequested=false;
            var origin=root.gameObject;
            var surfaces=origin.AddComponent<ARPlaneManager>();
            surfaces.requestedDetectionMode=PlaneDetectionMode.Horizontal;
            var rays=origin.AddComponent<ARRaycastManager>();
            var anchors=origin.AddComponent<ARAnchorManager>();
            var placement=origin.AddComponent<TableAnchor>();
            placement.game=game;
            placement.planes=surfaces;
            placement.rays=rays;
            placement.anchors=anchors;
            var spot=Group("Landing site",null);
            var lines=new Part();
            for(int i=0;i<8;i++)
                lines.Band(Mint,.186f,.193f,i*45+5,i*45+40,.006f,0,8);
            lines.Band(Sun,.012f,.017f,0,360,.006f,0,20);
            lines.Apply(this,spot);
            placement.footprint=spot;
            spot.gameObject.SetActive(false);
        }
    }
}
#endif
