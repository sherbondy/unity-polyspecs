using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    /// <summary>Construct real, editable Unity scenes. All art and audio is generated locally, once, on import.</summary>
    public static partial class ArcadeBuilder
    {
        const string Ink="101D38",Blue="284BB6",Peri="607AFF",Mint="63F3C0",Red="FF7251",Gold="FFD069",White="E6F8FF";
        static string dir;
        static readonly Dictionary<string,Material> materials=new Dictionary<string,Material>();
        static Color C(string hex){ColorUtility.TryParseHtmlString("#"+hex,out var result);return result;}
        static Material Paint(string hex,bool lit=false)
        {
            string id=(lit?"Surface":"Signal")+hex;
            if(materials.TryGetValue(id,out var mat))return mat;
            string path=dir+"/"+id+".mat";
            mat=AssetDatabase.LoadAssetAtPath<Material>(path);
            if(!mat)
            {
                var shader=Shader.Find("Universal Render Pipeline/"+(lit?"Lit":"Unlit"))??Shader.Find(lit?"Standard":"Unlit/Color");
                mat=new Material(shader){name=id,color=C(hex)};
                if(lit&&mat.HasProperty("_Smoothness"))mat.SetFloat("_Smoothness",.36f);
                AssetDatabase.CreateAsset(mat,path);
            }
            materials[id]=mat;
            return mat;
        }
        static Transform Group(string name,Transform parent,float x=0,float y=0,float z=0)
        {
            var t=new GameObject(name).transform;
            t.SetParent(parent,false);t.localPosition=new Vector3(x,y,z);return t;
        }
        static Transform Shape(Transform parent,string name,PrimitiveType type,string color,Vector3 position,Vector3 size,bool lit=false)
        {
            var go=GameObject.CreatePrimitive(type);go.name=name;
            var collider=go.GetComponent<Collider>();if(collider)Object.DestroyImmediate(collider);
            go.transform.SetParent(parent,false);go.transform.localPosition=position;go.transform.localScale=size;
            go.GetComponent<Renderer>().sharedMaterial=Paint(color,lit);
            return go.transform;
        }
        static Transform Box(Transform p,string name,string color,float x,float y,float z,float w,float h,float d,bool lit=false)=>
            Shape(p,name,PrimitiveType.Cube,color,new Vector3(x,y,z),new Vector3(w,h,d),lit);
        static Transform Orb(Transform p,string name,string color,float x,float y,float z,float size,bool lit=false)=>
            Shape(p,name,PrimitiveType.Sphere,color,new Vector3(x,y,z),Vector3.one*size,lit);
        static Transform Disc(Transform p,string name,string color,float x,float y,float z,float diameter,float depth,bool lit=false)
        {
            var t=Shape(p,name,PrimitiveType.Cylinder,color,new Vector3(x,y,z),new Vector3(diameter,depth*.5f,diameter),lit);
            t.localEulerAngles=new Vector3(90,0,0);return t;
        }
        static Transform Arc(Transform parent,string name,string color,float inner,float outer,float start,float end,float z,int steps=72)
        {
            string id=("Band_"+inner+"_"+outer+"_"+start+"_"+end+"_"+steps).Replace(',','.');
            string path=dir+"/"+id+".asset";
            var mesh=AssetDatabase.LoadAssetAtPath<Mesh>(path);
            if(!mesh)
            {
                mesh=new Mesh{name=id};
                var vertices=new Vector3[2*(steps+1)];
                var triangles=new int[6*steps];
                for(int i=0;i<=steps;i++)
                {
                    float a=Mathf.Lerp(start,end,(float)i/steps)*Mathf.Deg2Rad;
                    var r=new Vector3(Mathf.Cos(a),Mathf.Sin(a),0);
                    int j=i*2;vertices[j]=r*inner;vertices[j+1]=r*outer;
                    if(i==steps)continue;
                    int k=i*6;
                    triangles[k]=j;triangles[k+1]=j+2;triangles[k+2]=j+1;
                    triangles[k+3]=j+1;triangles[k+4]=j+2;triangles[k+5]=j+3;
                }
                mesh.vertices=vertices;mesh.triangles=triangles;mesh.RecalculateNormals();mesh.RecalculateBounds();
                AssetDatabase.CreateAsset(mesh,path);
            }
            var t=Group(name,parent,0,0,z);
            t.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
            t.gameObject.AddComponent<MeshRenderer>().sharedMaterial=Paint(color);
            return t;
        }
        static TextMesh Label(Transform parent,string name,string text,string color,float x,float y,float z,float size)
        {
            var tm=Group(name,parent,x,y,z).gameObject.AddComponent<TextMesh>();
            tm.anchor=TextAnchor.MiddleCenter;tm.alignment=TextAlignment.Center;
            tm.color=C(color);tm.fontSize=96;tm.characterSize=size*10f/96;tm.text=text;
            return tm;
        }
        static AudioClip Effect(string name,float brightness,float length=.20f,int texture=1)
        {
            string path=dir+"/"+name+".wav";
            var clip=AssetDatabase.LoadAssetAtPath<AudioClip>(path);
            if(clip)return clip;
            const int hz=24000;
            int frames=(int)(hz*length);
            using(var w=new BinaryWriter(File.Create(path)))
            {
                w.Write(0x46464952);w.Write(36+2*frames);w.Write(0x45564157);w.Write(0x20746d66);w.Write(16);
                w.Write((short)1);w.Write((short)1);w.Write(hz);w.Write(2*hz);w.Write((short)2);w.Write((short)16);w.Write(0x61746164);w.Write(2*frames);
                // Short, non-tonal UI effects. The same seed gives the same
                // rustle or click in every build without any audio downloads.
                var random=new System.Random((int)brightness*717+texture);
                float low=0,slow=0,flutter=1;
                for(int i=0;i<frames;i++)
                {
                    float x=i/(float)frames;
                    float noise=(float)random.NextDouble()*2-1;
                    low+=(noise-low)*Mathf.Clamp(brightness/1300f,.04f,.8f);
                    slow+=(low-slow)*.041f;
                    if(i%172==0)flutter=.37f+.63f*(float)random.NextDouble();
                    float envelope=Mathf.Pow(1-x,texture>2?1.9f:3.1f)*Mathf.Min(1,i/(float)(18*texture));
                    float impact=low-slow+.26f*noise*Mathf.Exp(-x*44);
                    w.Write((short)(Mathf.Clamp(impact*flutter*envelope*1.2f,-1,1)*24000));
                }
            }
            AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
            var settings=(AudioImporter)AssetImporter.GetAtPath(path);
            var spec=settings.defaultSampleSettings;spec.loadType=AudioClipLoadType.DecompressOnLoad;spec.compressionFormat=AudioCompressionFormat.PCM;
            settings.defaultSampleSettings=spec;settings.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<AudioClip>(path);
        }
        static AudioSource Sound(Transform t)
        {
            var output=t.gameObject.AddComponent<AudioSource>();output.playOnAwake=false;output.volume=.72f;return output;
        }
        static PolySpecs.XR.SpecsInteractor[] HandInteractors()
        {
#if UNITY_6000_7_OR_NEWER
            return Object.FindObjectsByType<PolySpecs.XR.SpecsInteractor>();
#else
            return Object.FindObjectsByType<PolySpecs.XR.SpecsInteractor>(FindObjectsSortMode.None);
#endif
        }
        static Transform StartScene(string title)
        {
            if(EditorApplication.isPlayingOrWillChangePlaymode)throw new InvalidOperationException("Leave Play Mode first.");
            for(int i=0;i<SceneManager.sceneCount;i++)if(SceneManager.GetSceneAt(i).isDirty)
                throw new InvalidOperationException("Save your scene before creating a sample.");
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
            if(!AssetDatabase.IsValidFolder("Assets/PolySpecs Arcade"))AssetDatabase.CreateFolder("Assets","PolySpecs Arcade");
            string folder=AssetDatabase.GenerateUniqueAssetPath("Assets/PolySpecs Arcade/"+title);
            AssetDatabase.CreateFolder("Assets/PolySpecs Arcade",Path.GetFileName(folder));
            dir=folder;materials.Clear();
            var camera=Group("Main Camera",null,0,0,-2.15f).gameObject.AddComponent<Camera>();
            camera.tag="MainCamera";camera.fieldOfView=36;camera.nearClipPlane=.015f;
            camera.clearFlags=CameraClearFlags.SolidColor;camera.backgroundColor=C("0A1025");camera.gameObject.AddComponent<AudioListener>();
            void Illuminate(string name,Vector3 rotation,Color color,float strength)
            {
                var l=Group(name,null).gameObject.AddComponent<Light>();
                l.type=LightType.Directional;l.color=color;l.intensity=strength;l.transform.eulerAngles=rotation;
            }
            Illuminate("Ice key",new Vector3(32,36,0),C(White),1.55f);
            Illuminate("Warm edge",new Vector3(-20,-140,0),C(Gold),1.3f);
            RenderSettings.ambientMode=AmbientMode.Flat;RenderSettings.ambientLight=C("828AC4");
            var root=Group(title,null);var volume=root.gameObject.AddComponent<PolyVolume>();volume.centimetersPerUnit=65;volume.offset=new Vector3(0,0,.7f);
            return root;
        }
        static string Save(string title)
        {
            string path=dir+"/"+title+".unity";
            AssetDatabase.SaveAssets();
            if(!EditorSceneManager.SaveScene(SceneManager.GetActiveScene(),path))throw new IOException("Scene save failed "+path);
            return path;
        }
        [MenuItem("Tools/PolySpecs/Samples/Prism Relay")]
        static void PrismMenu()=>Prism();
        /// <summary>Create an orbital timing game, animated with ordinary Unity transforms.</summary>
        public static string Prism()
        {
            var root=StartScene("Prism Relay");
            var game=root.gameObject.AddComponent<PrismRelay>();
            game.audioOut=Sound(root);game.hit=Effect("Lock",730);game.miss=Effect("Slip",165);game.finish=Effect("Complete",520,.52f,4);
            var dial=Group("Dial",root,0,.005f);
            Disc(dial,"Enclosure",Blue,0,0,.065f,1.012f,.094f,true);
            Disc(dial,"Face",Ink,0,0,.013f,.97f,.024f);
            Arc(dial,"Outer rim",Peri,.479f,.486f,0,360,-.004f);
            Arc(dial,"Inner track",Blue,.311f,.317f,0,360,-.005f);
            Arc(dial,"Inset",Peri,.146f,.15f,0,360,-.01f);
            for(int i=0;i<48;i++)
            {
                float a=i*7.5f*Mathf.Deg2Rad;bool major=i%4==0;
                var tick=Box(dial,"Index "+i,major?White:Peri,Mathf.Cos(a)*.445f,Mathf.Sin(a)*.445f,-.013f,major?.038f:.016f,major?.009f:.004f,.005f);
                tick.localEulerAngles=new Vector3(0,0,i*7.5f);
            }
            game.gate=Group("Gate",dial);
            Arc(game.gate,"Window",Mint,.331f,.415f,-22,22,-.02f,18);
            Arc(game.gate,"Cutout",Ink,.346f,.402f,-19,19,-.024f,18);
            game.hand=Group("Runner",dial);
            Arc(game.hand,"Copper tail",Red,.365f,.384f,-30,-2,-.036f,14);
            Arc(game.hand,"Amber trail",Gold,.362f,.387f,-15,0,-.039f,8);
            Orb(game.hand,"Comet",Gold,.375f,0,-.062f,.067f);
            Orb(game.hand,"Hot center",White,.375f,0,-.09f,.035f);
            game.core=Group("Crystal",dial,0,0,-.094f);
            Box(game.core,"Crystal heart",Peri,0,0,0,.132f,.132f,.132f,true);
            for(int i=-1;i<=1;i+=2)for(int j=-1;j<=1;j+=2)
            {
                Box(game.core,"Edge X",White,0,i*.066f,j*.066f,.14f,.007f,.007f);
                Box(game.core,"Edge Y",Mint,i*.066f,0,j*.066f,.007f,.14f,.007f);
                Box(game.core,"Edge Z",Gold,i*.066f,j*.066f,0,.007f,.007f,.14f);
            }
            game.sparks=new Transform[10];
            for(int i=0;i<game.sparks.Length;i++)
            {
                float a=2.4f*i;
                game.sparks[i]=Orb(dial,"Mote "+i,i%2==0?Mint:Gold,Mathf.Cos(a)*.22f,Mathf.Sin(a)*.22f,-.013f,.01f);
            }
            game.sockets=new GameObject[6];
            var left=Group("Progress",root,-.653f,.02f);
            Label(left,"Legend","LOCKS",Peri,0,.17f,0,.039f);
            game.score=Label(left,"Score","0 / 6",White,0,.08f,0,.078f);
            for(int i=0;i<6;i++)
            {
                float x=(i%3-1)*.067f,y=i<3?-.03f:-.10f;
                Disc(left,"Bay "+i,Blue,x,y,0,.047f,.01f);
                game.sockets[i]=Disc(left,"Charge "+i,Mint,x,y,-.016f,.042f,.01f).gameObject;
                game.sockets[i].SetActive(false);
            }
            var right=Group("Attempts",root,.653f,.02f);
            Label(right,"Legend","LIVES",Peri,0,.17f,0,.039f);
            game.lives=new GameObject[3];
            for(int i=0;i<3;i++)
            {
                var gem=Box(right,"Life "+i,Red,(i-1)*.066f,.078f,0,.036f,.036f,.03f);
                gem.localEulerAngles=new Vector3(0,0,45);game.lives[i]=gem.gameObject;
            }
            game.badge=Label(right,"Record","BEST   0",Gold,0,-.07f,0,.042f);
            Label(root,"Title","P R I S M    R E L A Y",White,0,.575f,0,.065f);
            game.hint=Label(root,"Prompt","Pinch or tap to start",Mint,0,-.566f,0,.056f);
            game.gate.localRotation=Quaternion.Euler(0,0,game.target);
            game.core.localRotation=Quaternion.Euler(22,40,30);
            return Save("Prism Relay");
        }
    }
}
