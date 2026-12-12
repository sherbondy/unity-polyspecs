using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Events;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Orbit Foundry")]
        static void OrbitMenu()=>Orbit();

        // One surface with four material regions. Separate overlapping
        // cylinders flicker against the sphere at wearable depth precision.
        static void Stripes(Transform parent,float radius,string color,string[] bands)
        {
            var path=dir+"/Latitudes.asset";
            var surface=AssetDatabase.LoadAssetAtPath<Mesh>(path);
            if(!surface)
            {
                const int count=48,rows=32;
                var points=new Vector3[(count+1)*(rows+1)];
                var uv=new Vector2[points.Length];
                var regions=new List<int>[4];
                for(int j=0;j<regions.Length;j++)regions[j]=new List<int>();
                for(int lat=0;lat<=rows;lat++)
                {
                    float v=lat/(float)rows;
                    float phi=(v-.5f)*Mathf.PI;
                    for(int lon=0;lon<=count;lon++)
                    {
                        int index=lon+lat*(count+1);
                        float u=lon/(float)count,theta=u*Mathf.PI*2;
                        points[index]=new Vector3(Mathf.Cos(phi)*Mathf.Cos(theta),Mathf.Sin(phi),Mathf.Cos(phi)*Mathf.Sin(theta));
                        uv[index]=new Vector2(u,v);
                        if(lon==count||lat==rows)continue;
                        var triangles=regions[lat==11?1:lat==15||lat==16?2:lat==20?3:0];
                        int above=index+count+1;
                        if(lat>0)triangles.AddRange(new[]{index,above,index+1});
                        if(lat<rows-1)triangles.AddRange(new[]{index+1,above,above+1});
                    }
                }
                surface=new Mesh{name="Latitudes",vertices=points,normals=points,uv=uv,subMeshCount=4};
                for(int i=0;i<regions.Length;i++)surface.SetTriangles(regions[i],i);
                surface.RecalculateBounds();
                AssetDatabase.CreateAsset(surface,path);
            }
            var globe=Group("Mantle",parent);
            globe.localScale=Vector3.one*radius;
            globe.gameObject.AddComponent<MeshFilter>().sharedMesh=surface;
            globe.gameObject.AddComponent<MeshRenderer>().sharedMaterials=new[]{Paint(color,true),Paint(bands[0]),Paint(bands[1]),Paint(bands[2])};
        }

        static void Planet(Transform root,int index,string color)
        {
            var visual=Group("Tilt",root);
            visual.localEulerAngles=new Vector3(-9,0,index==0?-23:index==1?15:28);
            float radius=index==0?.075f:index==1?.089f:.078f;
            string[] bands=index==0?new[]{"FFF1B5","F28A32","FFF2BF"}:index==1?new[]{"87FDF3","2A9ACA","CAFFF7"}:new[]{"FFB392","E3424D","FFE0C5"};
            Stripes(visual,radius,color,bands);
            if(index==0)
            {
                var ring=Group("Ice ring",visual);
                ring.localEulerAngles=new Vector3(72,0,0);
                Arc(ring,"Halo",Gold,.092f,.125f,0,360,0,56);
                Arc(ring,"Bright edge",White,.128f,.132f,0,360,0,56);
                Arc(ring,"Inset","D68337",.109f,.114f,0,360,-.001f,56);
            }
            if(index==1)
            {
                Orb(visual,"Companion","A9EEFC",.092f,.06f,-.035f,.037f,true);
                Orb(visual,"Moon",White,-.097f,-.057f,-.03f,.023f);
                Arc(visual,"Orbit","4CA0D9",.113f,.115f,0,360,.02f,56);
            }
            if(index==2)
            {
                Orb(visual,"Storm","FFEBBC",.025f,.023f,-.07f,.027f);
                Orb(visual,"Eye",Red,.026f,.023f,-.079f,.018f);
                var ring=Group("Ring",visual);
                ring.localEulerAngles=new Vector3(77,0,0);
                Arc(ring,"Dust","FFA58A",.092f,.1f,0,360,0,56);
            }
            Orb(visual,"Glint",White,-.027f,.048f,-.06f,.012f);
        }

        /// <summary>Create a direct, ray and two-hand socket puzzle, with both event listeners and a custom gesture.</summary>
        public static string Orbit()
        {
            var root=StartScene("Orbit Foundry");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=17;volume.offset=new Vector3(0,0,.135f);
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>()){
                pointer.directRadius=.109f;pointer.pokeRadius=.026f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<OrbitFoundry>();
            var gesture=game.vSign=VictorySign(root);
            UnityEventTools.AddPersistentListener(gesture.entered,game.ToggleGuide);
            game.output=Sound(root);game.select=Effect("Lift",445,.12f);
            game.snap=Effect("Orbit",660,.23f,2);game.complete=Effect("Aligned",500,.58f,5);
            string[] colors={Gold,"52E4EC",Red};
            game.planets=new XRGrabInteractable[3];game.docks=new XRSocketInteractor[3];
            game.halos=new GameObject[3];
            game.homes=new Transform[3];game.rotors=new Transform[3];game.beacons=new GameObject[3];
            var routes=Group("Orbit guides",root);game.routes=routes.gameObject;
            var chart=Group("Star chart",root,0,0,.11f);
            Label(root,"Title","O R B I T       F O U N D R Y",White,0,.555f,0,.059f);
            Label(root,"Legend","D O C K E D","A1C7FF",-.067f,.447f,0,.032f);
            game.score=Label(root,"Count","0 / 3",Gold,.105f,.447f,0,.052f);
            game.status=Label(root,"Prompt","Grab a planet and match its color",White,0,-.407f,-.025f,.046f);
            game.handCue=Label(root,"Right hand","",Mint,.391f,.447f,0,.032f);
            game.hold=Box(root,"V sign progress",Mint,0,-.449f,-.037f,.01f,.008f,.004f);
            game.hold.gameObject.SetActive(false);
            for(int i=0;i<35;i++)
            {
                float x=Mathf.Sin(i*13.763f)*.574f,y=Mathf.Cos(i*4.589f)*.336f;
                var star=Box(chart,"Star "+i,i%6==0?White:Peri,x,y,0,.005f,.005f,.004f);
                star.localEulerAngles=new Vector3(0,0,45);
            }
            for(int i=0;i<3;i++)
            {
                string color=colors[i];
                int slot=(i+1)%3;
                float x=(i-1)*.39f;
                var dock=Group("Dock "+i,root,(slot-1)*.39f,slot==1?.218f:.126f,-.045f);
                dock.gameObject.layer=2;
                var area=dock.gameObject.AddComponent<SphereCollider>();area.radius=.102f;area.isTrigger=true;
                var socket=game.docks[i]=dock.gameObject.AddComponent<XRSocketInteractor>();
                socket.interactionManager=manager;socket.interactionLayers=(InteractionLayerMask)(1<<i);
                socket.showInteractableHoverMeshes=false;socket.recycleDelayTime=.22f;
                socket.attachTransform=Group("Snap point",dock);
                var wheel=game.rotors[i]=Group("Dial",dock,0,0,.08f);
                Disc(wheel,"Inset",Ink,0,0,.012f,.244f,.01f);
                Arc(wheel,"Track",Blue,.115f,.119f,0,360,0,48);
                Arc(wheel,"Inner",color,.087f,.09f,0,360,-.003f,48);
                for(int k=0;k<3;k++)
                    Arc(wheel,"Signal "+k,color,.117f,.128f,k*120,k*120+52,-.002f,14);
                var gem=Box(wheel,"Center",color,0,0,-.01f,.025f,.025f,.013f);
                gem.localEulerAngles=new Vector3(0,0,45);
                game.beacons[i]=Arc(wheel,"Locked",Mint,.138f,.147f,0,360,-.006f,56).gameObject;
                game.beacons[i].SetActive(false);
                var home=game.homes[i]=Group("Cradle "+i,root,x,i==1?-.164f:-.213f,-.045f);
                Arc(home,"Shelf",color,.119f,.126f,216,324,0,30);
                Arc(home,"Finish",White,.128f,.131f,246,294,.001f,18);
                var item=Group("Planet "+i,root);item.position=home.position;
                item.gameObject.AddComponent<SphereCollider>().radius=.10f;
                Planet(item,i,color);
                game.halos[i]=Arc(item,"Focus",White,.147f,.152f,0,360,.024f,60).gameObject;
                game.halos[i].SetActive(false);
                var grab=game.planets[i]=XrSetup.ConfigureGrab(item.gameObject);
                grab.interactionManager=manager;grab.interactionLayers=(InteractionLayerMask)(1<<i);
                grab.unparentTransformOnGrab=false;grab.snapToColliderVolume=false;
                for(int j=0;j<9;j++)
                {
                    var point=Vector3.Lerp(home.position,dock.position,(j+1)/10f);
                    Orb(routes,"Wayfinder "+i+"."+j,color,point.x,point.y,.06f,.012f);
                }
            }
            routes.gameObject.SetActive(false);
            XRSimpleInteractable Control(float x,string title,string tint,out TextMesh label)
            {
                var panel=Group(title,root,x,-.52f,-.02f);
                var shape=panel.gameObject.AddComponent<BoxCollider>();shape.size=new Vector3(.322f,.097f,.018f);
                Box(panel,"Underline",tint,0,-.037f,.004f,.224f,.004f,.004f);
                label=Label(panel,"Label",title,tint,0,0,-.012f,.041f);
                var button=panel.gameObject.AddComponent<XRSimpleInteractable>();button.interactionManager=manager;
                return FocusButton(button,label,tint);
            }
            game.guide=Control(-.176f,"Show paths",Mint,out game.help);
            game.reset=Control(.176f,"Reset",Gold,out _);
            Selection.activeGameObject=root.gameObject;
            return Save("Orbit Foundry");
        }
    }
}
