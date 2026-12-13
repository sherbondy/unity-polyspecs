using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Port Shift")]
        static void PortMenu()=>Port();

        // Draw the harbour with a single mesh. The small palette is sampled
        // at texel centres, so each silhouette needs no texture of its own.
        sealed class PortArt
        {
            readonly List<Vector3> points=new List<Vector3>();
            readonly List<Vector2> uv=new List<Vector2>();
            readonly List<int> triangles=new List<int>();
            readonly List<string> swatches=new List<string>();
            public void Panel(string tint,float x,float y,float z,float width,float height,float radius=0,float angle=0)
            {
                int color=swatches.IndexOf(tint);
                if(color<0){color=swatches.Count;swatches.Add(tint);}
                if(color>=64)throw new System.InvalidOperationException("Port palette full");
                float w=width*.5f,h=height*.5f;
                int start=points.Count,steps=radius>0?7:1;
                var rot=Quaternion.Euler(0,0,angle);
                void Point(float u,float v){
                    points.Add(new Vector3(x,y,z)+rot*new Vector3(u,v,0));
                    uv.Add(new Vector2((color+.5f)/64,.5f));
                }
                Point(0,0);
                for(int i=0;i<4*steps;i++){
                    int corner=i/steps;
                    float a=(corner+(steps==1?0:(i%steps)/(float)(steps-1)))*Mathf.PI*.5f;
                    Point((corner==0||corner==3?w-radius:radius-w)+Mathf.Cos(a)*radius,
                        (corner<2?h-radius:radius-h)+Mathf.Sin(a)*radius);
                    triangles.Add(start);triangles.Add(start+1+(i+1)%(4*steps));triangles.Add(start+1+i);
                }
            }
            public void Finish(Transform parent)
            {
                string basePath=dir+"/Harbour";
                var tex=new Texture2D(64,2,TextureFormat.RGBA32,false){name="Quay palette",filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
                for(int i=0;i<swatches.Count;i++)for(int j=0;j<2;j++)tex.SetPixel(i,j,C(swatches[i]));
                tex.Apply();
                var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")??Shader.Find("Unlit/Texture")){name="Dusk",mainTexture=tex};
                var mesh=new Mesh{name="Night port"};
                mesh.SetVertices(points);mesh.SetUVs(0,uv);mesh.SetTriangles(triangles,0);
                mesh.RecalculateBounds();mesh.RecalculateNormals();
                AssetDatabase.CreateAsset(tex,basePath+"Palette.asset");
                AssetDatabase.CreateAsset(mat,basePath+".mat");
                AssetDatabase.CreateAsset(mesh,basePath+".asset");
                var scenery=Group("Illustrated harbour",parent).gameObject;
                scenery.AddComponent<MeshFilter>().sharedMesh=mesh;
                scenery.AddComponent<MeshRenderer>().sharedMaterial=mat;
            }
        }

        static void Harbour(Transform root)
        {
            var art=new PortArt();
            const string dark="111A35",sky="3E508C",haze="5368A3",water="143956",iron="29365C",cream="FFEBCC";
            art.Panel("405F88",0,0,.224f,1.257f,1.44f,.086f);
            art.Panel(dark,0,0,.221f,1.237f,1.42f,.078f);
            art.Panel(sky,0,.002f,.199f,1.125f,.751f,.052f);
            art.Panel(haze,0,-.103f,.195f,1.125f,.43f);
            art.Panel("847EA9",0,-.095f,.192f,1.125f,.248f);
            art.Panel("EFAB94",0,-.144f,.189f,1.125f,.127f);
            art.Panel(cream,.336f,.094f,.187f,.161f,.161f,.0805f);
            for(int i=0;i<6;i++){
                float x=i%2==0?-.402f+i*.064f:.224f+i*.044f;
                art.Panel("98B5D9",x,.134f-i*.022f,.183f,.135f-i*.013f,.008f,.004f);
            }
            for(int i=0;i<29;i++){
                float x=i*.038f-.532f,h=.044f+.084f*(.5f+.5f*Mathf.Sin(i*4.63f));
                art.Panel("4A568A",x,-.139f+h*.5f,.175f,.039f,h);
                if(i%4==0)art.Panel("4A568A",x,-.134f+h,.174f,.003f,.029f);
            }
            for(int i=0;i<15;i++){
                float x=i*.074f-.518f,h=.052f+.115f*Mathf.Abs(Mathf.Cos(i*3.47f));
                art.Panel(iron,x,-.166f+h*.5f,.167f,.075f,h);
                for(int j=0;j<9;j++){
                    if((j*5+i*13)%7>=3||.035f*(j/3+1)>h)continue;
                    art.Panel(j%3==0?Gold:"9BA8D1",x+(j%3-1)*.017f,-.156f+.028f*(j/3+1),.157f,.009f,.012f);
                }
            }
            // Towers, shipping lights and two breakwaters.
            art.Panel(water,0,-.261f,.151f,1.125f,.235f,.038f);
            art.Panel("21647C",0,-.187f,.147f,1.125f,.067f);
            for(int i=0;i<24;i++){
                float x=.483f*Mathf.Sin(i*3.417f),y=-.165f-.035f*(i%5);
                art.Panel(i%3==0?"6EC1C6":"3D90A7",x,y,.143f,.05f+.057f*(i%3),.004f);
            }
            art.Panel("152640",-.398f,-.149f,.126f,.205f,.027f,.013f);
            art.Panel(cream,-.418f,-.119f,.125f,.056f,.034f);
            art.Panel("FF8B57",-.433f,-.089f,.122f,.015f,.027f);
            art.Panel("1B3553",-.408f,-.117f,.121f,.018f,.011f);
            art.Panel("182841",.422f,-.136f,.126f,.12f,.023f,.01f);
            art.Panel(cream,.422f,-.084f,.124f,.042f,.095f);
            for(int i=0;i<2;i++)art.Panel(Red,.422f,-.095f+.034f*i,.122f,.042f,.016f);
            art.Panel(iron,.422f,-.041f,.118f,.063f,.009f);
            art.Panel(Gold,.422f,-.028f,.114f,.031f,.02f);
            art.Panel(Red,.422f,-.014f,.11f,.053f,.009f);
            // Suspended bridge girder and riveted supports.
            for(int side=-1;side<=1;side+=2){
                float x=.521f*side;
                art.Panel("122441",x,-.046f,.104f,.04f,.621f);
                art.Panel("4E80A7",x,-.046f,.10f,.011f,.575f);
                art.Panel("9FBBC8",x-side*.056f,.195f,.096f,.023f,.186f,.006f,-side*42);
                art.Panel("ED9A48",x,.29f,.09f,.018f,.127f);
                art.Panel(Gold,x,.351f,.085f,.042f,.019f,.008f);
                for(int j=0;j<2;j++)art.Panel("7389AA",x,.56f-j*1.12f,.09f,.014f,.014f,.007f);
            }
            art.Panel("18213D",0,.282f,.082f,1.11f,.077f,.012f);
            art.Panel("E78832",0,.282f,.079f,1.074f,.051f,.007f);
            for(int i=0;i<24;i++)art.Panel("895026",(i-11.5f)*.043f,.281f,.075f,.012f,.055f,0,i%2==0?41:-41);
            art.Panel(Gold,0,.308f,.071f,1.08f,.016f,.005f);
            art.Panel("FFC257",0,.256f,.071f,1.08f,.011f,.004f);
            // Header and the large touch pads sit on the front plate.
            art.Panel("293854",0,.405f,-.024f,1.027f,.004f);
            art.Panel(Gold,-.455f,.499f,-.034f,.112f,.112f,.031f);
            art.Panel(dark,-.455f,.499f,-.04f,.061f,.008f,0,90);
            art.Panel(dark,-.455f,.524f,-.04f,.043f,.008f);
            art.Panel(dark,-.455f,.477f,-.04f,.061f,.008f);
            art.Panel(dark,-.478f,.486f,-.04f,.009f,.029f,0,41);
            art.Panel(dark,-.432f,.486f,-.04f,.009f,.029f,0,-41);
            art.Panel("243657",.392f,.505f,-.024f,.221f,.093f,.033f);
            art.Panel(Gold,-.163f,-.532f,-.093f,.363f,.105f,.033f);
            art.Panel("314469",.183f,-.532f,-.093f,.27f,.105f,.033f);
            art.Finish(root);
        }

        /// <summary>Create Port Shift, a timed delivery game with a powered trolley, pendulum and detachable loads.</summary>
        public static string Port()
        {
            var root=StartScene("Port Shift");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=18;volume.offset=new Vector3(0,0,.115f);
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>()){
                pointer.directRadius=.106f;pointer.pokeRadius=.025f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<PortShift>();
            game.output=Sound(root);game.clack=Effect("Shackle",550,.10f,1);
            game.land=Effect("Thump",330,.17f,2);game.slip=Effect("Rustle",175,.3f,4);
            Harbour(root);
            Label(root,"Title","P O R T    S H I F T",White,-.089f,.5f,-.04f,.056f);
            game.score=Label(root,"Freight","0 / 3",Mint,.392f,.505f,-.039f,.05f);
            game.caption=Label(root,"Instruction","Land on dock 01",White,0,-.437f,-.066f,.041f);

            Rigidbody Body(string name,float y,float mass)
            {
                var go=Group(name,root,0,y,-.06f).gameObject;
                var b=go.AddComponent<Rigidbody>();b.mass=mass;
                b.interpolation=RigidbodyInterpolation.Interpolate;
                b.solverIterations=12;b.solverVelocityIterations=3;
                // The hinge and latch already control rotation. Redundant
                // angular locks can stall a preprocessed hinge in Unity.
                b.constraints=RigidbodyConstraints.FreezePositionZ;
                return b;
            }
            var rail=game.trolley=Body("Trolley",.275f,1);
            rail.useGravity=false;rail.isKinematic=true;
            Box(rail.transform,"Cab","FA7B3F",0,0,0,.154f,.086f,.089f,true);
            Box(rail.transform,"Bogie","141E39",0,0,-.047f,.135f,.066f,.009f);
            for(int i=-1;i<=1;i+=2){
                Disc(rail.transform,"Wheel","657698",i*.044f,0,-.056f,.042f,.014f);
                Disc(rail.transform,"Nut",White,i*.044f,0,-.065f,.014f,.006f);
            }
            game.wheel=Group("Axle",rail.transform,0,0,-.065f);
            Disc(game.wheel,"Pulley",Gold,0,0,0,.054f,.014f);
            Box(game.wheel,"Spoke",Ink,0,0,-.01f,.04f,.007f,.006f);
            var end=game.pendant=Body("Hook",.013f,.45f);
            end.angularDamping=.38f;
            end.gameObject.AddComponent<BoxCollider>().size=new Vector3(.06f,.041f,.052f);
            game.hinge=end.gameObject.AddComponent<HingeJoint>();
            game.hinge.axis=Vector3.forward;game.hinge.anchor=Vector3.up*.262f;
            game.hinge.connectedBody=rail;
            game.hinge.limits=new JointLimits{min=-50,max=50};game.hinge.useLimits=true;
            for(int i=-1;i<=1;i+=2){
                Box(end.transform,"Cable","141D31",i*.019f,.131f,0,.009f,.262f,.009f);
                Box(end.transform,"Braid","A1DED3",i*.019f,.131f,-.006f,.003f,.257f,.002f);
            }
            Box(end.transform,"Clamp",Gold,0,0,0,.078f,.042f,.067f,true);
            Disc(end.transform,"Bolt",Ink,0,0,-.039f,.031f,.014f);
            Disc(end.transform,"Pin",White,0,0,-.047f,.012f,.005f);
            var load=game.cargo=Body("Freight",-.071f,.33f);
            load.gameObject.AddComponent<PortCargo>().crane=game;
            load.gameObject.AddComponent<BoxCollider>().size=new Vector3(.139f,.106f,.105f);
            load.collisionDetectionMode=CollisionDetectionMode.ContinuousDynamic;
            Box(load.transform,"Enamel",Red,0,0,0,.139f,.106f,.105f,true);
            Box(load.transform,"Door","F8573D",0,0,-.055f,.122f,.092f,.01f);
            for(int j=-1;j<=1;j+=2)Box(load.transform,"Band",Gold,j*.044f,0,-.063f,.012f,.104f,.007f);
            Box(load.transform,"Stamp",White,0,0,-.065f,.04f,.04f,.012f).localEulerAngles=Vector3.forward*45;
            Box(load.transform,"Stamp centre",Red,0,0,-.074f,.018f,.018f,.008f).localEulerAngles=Vector3.forward*45;
            game.docks=new Collider[3];game.delivered=new GameObject[3];game.markers=new GameObject[3];
            for(int i=0;i<3;i++){
                float x=(i-1)*.323f;
                var dock=Group("Dock "+(i+1),root,x,-.312f,-.06f);
                var c=dock.gameObject.AddComponent<BoxCollider>();c.size=new Vector3(.296f,.069f,.22f);game.docks[i]=c;
                Box(dock,"Quay","263757",0,0,0,.296f,.069f,.222f);
                Box(dock,"Edge","B6C7DF",0,.034f,-.091f,.29f,.007f,.043f);
                Label(dock,"Number","0"+(i+1),White,0,-.003f,-.124f,.034f);
                var active=Group("Receiving",dock);game.markers[i]=active.gameObject;
                Box(active,"Lit edge",Mint,0,.035f,-.107f,.296f,.012f,.044f);
                Box(active,"Left",Mint,-.143f,0,-.116f,.009f,.077f,.012f);
                Box(active,"Right",Mint,.143f,0,-.116f,.009f,.077f,.012f);
                Box(active,"Lip",Mint,0,-.035f,-.116f,.296f,.007f,.012f);
                active.gameObject.SetActive(i==0);
                var closed=Group("Delivered",dock,0,.086f);game.delivered[i]=closed.gameObject;
                Box(closed,"Container","237E79",0,0,0,.144f,.099f,.107f,true);
                Box(closed,"Receipt",Mint,0,0,-.06f,.069f,.013f,.007f).localEulerAngles=Vector3.forward*45;
                Box(closed,"Tick",Mint,-.033f,-.008f,-.061f,.038f,.013f,.008f).localEulerAngles=Vector3.forward*-45;
                closed.gameObject.SetActive(false);
            }
            game.guide=Group("Landing estimate",root,0,-.267f,-.149f);
            var cursor=Box(game.guide,"Pointer",Gold,0,.03f,0,.027f,.027f,.004f);
            cursor.localEulerAngles=Vector3.forward*45;
            game.arrow=cursor.GetComponent<Renderer>();
            game.foot=Box(game.guide,"Foot",Gold,0,0,0,.115f,.006f,.005f).GetComponent<Renderer>();
            game.ready=Paint(Mint);game.wait=Paint(Gold);

            XRSimpleInteractable Button(string title,float x,float w,string tint,out TextMesh label)
            {
                var t=Group(title,root,x,-.532f,-.113f);
                t.gameObject.AddComponent<BoxCollider>().size=new Vector3(w,.107f,.024f);
                label=Label(t,"Caption",title,tint,0,0,-.013f,.045f);
                var target=t.gameObject.AddComponent<XRSimpleInteractable>();target.interactionManager=manager;
                FocusButton(target,label,Mint);
                var fx=t.GetComponent<SpecsFocus>();
                if(title=="Drop"){fx.hoverTint=C("143455");fx.pressedTint=C(Ink);}
                return target;
            }
            game.release=Button("Drop",-.163f,.368f,Ink,out game.button);
            game.reset=Button("Reset",.183f,.28f,White,out _);
            Selection.activeGameObject=root.gameObject;
            return Save("Port Shift");
        }
    }
}
