using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Events;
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
        const string Leaf="69EBA3",Dusk="393F88",Aqua="81F7FF",Sunlight="FFDD53";
        [MenuItem("Tools/PolySpecs/Samples/Lantern Trail")]
        static void TrailMenu()=>Trail();
        static Mesh Terrace()
        {
            var mesh=new Mesh{name="Terrace"};
            var vertices=new List<Vector3>();var indices=new List<int>();
            const int sides=10;
            float[] levels={-.92f,-.53f,.37f,.5f};
            float[] widths={.63f,.98f,1,.91f};
            void Face(Vector3 a,Vector3 b,Vector3 c){
                int i=vertices.Count;vertices.Add(a);vertices.Add(b);vertices.Add(c);
                indices.Add(i);indices.Add(i+1);indices.Add(i+2);
            }
            Vector3 At(int level,int i){
                float a=(i+.5f)*2*Mathf.PI/sides;
                return new Vector3(.5f*widths[level]*Mathf.Cos(a),levels[level],.5f*widths[level]*Mathf.Sin(a));
            }
            for(int i=0;i<sides;i++){
                for(int j=0;j<3;j++){
                    Vector3 a=At(j,i),b=At(j,i+1),c=At(j+1,i+1),d=At(j+1,i);
                    Face(a,d,b);Face(b,d,c);
                }
                Face(Vector3.up*.5f,At(3,i+1),At(3,i));
                Face(Vector3.down*.92f,At(0,i),At(0,i+1));
            }
            mesh.SetVertices(vertices);mesh.SetTriangles(indices,0);mesh.RecalculateNormals();mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh,dir+"/Terrace.asset");return mesh;
        }
        static Transform Emblem(Transform parent,string name,bool moon,float x,float y,float z)
        {
            var t=Group(name,parent,x,y,z);
            if(moon)
            {
                Arc(t,"Moon",Aqua,.034f,.056f,68,322,0,44);
                var star=Box(t,"Star",White,.024f,.021f,0,.022f,.022f,.011f);
                star.localEulerAngles=new Vector3(0,0,45);
            }else{
                Disc(t,"Sun",Sunlight,0,0,0,.07f,.012f);
                for(int i=0;i<8;i++)
                {
                    float a=i*Mathf.PI/4;
                    var ray=Box(t,"Ray",Gold,.052f*Mathf.Cos(a),.052f*Mathf.Sin(a),0,.02f,.009f,.01f);
                    ray.localEulerAngles=new Vector3(0,0,i*45);
                }
            }
            return t;
        }

        /// <summary>Create a camera-follow game with a generic Animator, skinned tail, XRI tiles, and a hand gesture.</summary>
        public static string Trail()
        {
            var root=StartScene("Lantern Trail");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=22;volume.offset=new Vector3(0,0,.046f);volume.followCamera=true;
            var view=Camera.main.transform;
            view.position=new Vector3(.176f,1.30f,-1.871f);
            view.localEulerAngles=new Vector3(33,0,0);
            XrSetup.AddRig();
            var manager=Object.FindFirstObjectByType<XRInteractionManager>();
            foreach(var h in manager.GetComponentsInChildren<SpecsInteractor>())
            {h.directRadius=.086f;h.pokeRadius=.02f;}
            XRSimpleInteractable Target(Transform t,Vector3 size,Vector3 center){
                var box=t.gameObject.AddComponent<BoxCollider>();box.size=size;box.center=center;
                var control=t.gameObject.AddComponent<XRSimpleInteractable>();
                control.interactionManager=manager;return control;
            }
            var traveler=Group("Pip",root,0,.014f,0);traveler.localRotation=Quaternion.Euler(0,149,0);
            MakePip(traveler);
            var animator=PipController(traveler);
            var game=traveler.gameObject.AddComponent<LanternTrail>();
            game.view=view;game.traveler=traveler;game.friend=animator;
            game.companion=Target(traveler,new Vector3(.212f,.34f,.17f),new Vector3(0,.194f,0));
            var path=Group("Path",root);
            var terrace=Terrace();
            Transform Island(string name,float x,float z,float size,bool dawn)
            {
                var t=Group(name,path,x,.014f,z);
                void Band(string color,float width,float y,float h)
                {
                    var r=Group("Step",t,0,y,0);
                    r.localScale=new Vector3(size*width,h,size*width);
                    r.gameObject.AddComponent<MeshFilter>().sharedMesh=terrace;
                    r.gameObject.AddComponent<MeshRenderer>().sharedMaterial=Paint(color,true);
                }
                Band("42437E",.91f,-.112f,.132f);
                Band(dawn?"ECB757":"959CFB",1,-.068f,.039f);
                Band(dawn?"52B79D":"21878E",1.02f,-.043f,.061f);
                Band(dawn?"4EC180":"329294",.95f,-.01f,.023f);
                for(int i=0;i<4;i++)
                {
                    float a=(i<2?1:-1)*(.42f+(i%2)*.42f);
                    float off=size*.38f;
                    var leaf=Plum(t,"Sprig",i%2==0?Leaf:"419D7F",off*Mathf.Sin(a),.028f,off*Mathf.Cos(a),.028f,.087f,.031f);
                    leaf.localEulerAngles=new Vector3(12,0,-a*51);
                }
                for(int i=0;i<3;i++){
                    var r=Plum(t,"Bloom",i==2?Gold:White,size*(i*.054f-.24f),.012f,size*.32f,.026f,.022f,.026f,false);
                }
                return t;
            }
            var nest=Island("Forest",0,0,.49f,true);game.start=nest.gameObject;
            for(int i=0;i<3;i++)
            {
                float x=-.171f+.043f*i;
                Plum(nest,"Toadstool",White,x,.023f,-.087f,.016f,.048f,.016f);
                Plum(nest,"Cap",i==1?Red:Gold,x,.043f,-.087f,.04f,.027f,.04f);
            }
            game.sequence=new[]{false,true,true,false,true,false};
            int count=2*game.sequence.Length;
            game.choices=new XRSimpleInteractable[count];game.icons=new Transform[count];
            game.highlights=new GameObject[count];game.lanterns=new GameObject[count];game.isMoon=new bool[count];
            for(int i=0;i<count;i++)
            {
                int column=i/2;int side=i%2==0?-1:1;
                bool moon=game.isMoon[i]=side==(column%3==1?-1:1);
                var island=Island((moon?"Moon ":"Sun ")+(column+1),.417f*(column+1),side*.238f,.365f,!moon);
                game.choices[i]=Target(island,new Vector3(.332f,.262f,.317f),new Vector3(0,.014f,0));
                var glyph=Emblem(island.transform,"Symbol",moon,0,.066f,0);
                Disc(glyph,"Enamel",Dusk,0,0,.012f,.146f,.012f);
                Arc(glyph,"Rim",moon?Aqua:Gold,.068f,.072f,0,360,-.001f,44);
                glyph.localRotation=Quaternion.Euler(33,0,0);game.icons[i]=glyph;
                var lit=Arc(island,"Halo",moon?Aqua:Sunlight,.182f,.19f,0,360,.0f,58);
                lit.localRotation=Quaternion.Euler(90,0,0);
                lit.localPosition=Vector3.down*.016f;
                game.highlights[i]=lit.gameObject;lit.gameObject.SetActive(false);
                var marker=Group("Lantern",island,-.127f,.04f,-.064f);
                Box(marker,"Post",Paws,0,.025f,0,.014f,.121f,.014f,true);
                Plum(marker,"Lamp",moon?Aqua:Sunlight,0,.094f,0,.06f,.074f,.061f,false);
                game.lanterns[i]=marker.gameObject;marker.gameObject.SetActive(false);
                island.gameObject.SetActive(column==0);
            }
            var hud=Group("Field guide",view,0,0,2.15f);
            Label(hud,"Title","L A N T E R N    T R A I L",White,0,.556f,0,.056f);
            game.hearts=new GameObject[3];
            for(int i=0;i<3;i++)
            {
                var gem=Box(hud,"Glow","FF8860",-.482f+.055f*i,.448f,0,.03f,.03f,.023f);
                gem.localEulerAngles=new Vector3(0,0,45);game.hearts[i]=gem.gameObject;
            }
            game.moon=Emblem(hud,"Target moon",true,-.143f,.445f,0).gameObject;
            game.sun=Emblem(hud,"Target sun",false,-.143f,.445f,0).gameObject;
            game.moon.transform.localScale=game.sun.transform.localScale=Vector3.one*.62f;
            game.moon.SetActive(false);
            game.status=Label(hud,"Clue","Find the sun",White,.041f,.445f,0,.043f);
            game.progress=Label(hud,"Count","0 / 6",Gold,.422f,.445f,0,.048f);
            XRSimpleInteractable Button(float x,string caption,string color,out TextMesh label)
            {
                var t=Group(caption,hud,x,-.486f);
                label=Label(t,"Text",caption,color,0,0,-.014f,.048f);
                Box(t,"Underline",color,0,-.046f,0,.205f,.005f,.009f);
                return FocusButton(Target(t,new Vector3(.258f,.116f,.028f),Vector3.zero),label,color);
            }
            game.hintButton=Button(-.193f,"Hint",Mint,out _);
            game.resetButton=Button(.193f,"Reset",Gold,out game.resetLabel);
            var v=VictorySign(root);
            UnityEventTools.AddPersistentListener(v.entered,game.Hint);
            game.audioOut=Sound(traveler);
            game.jump=Effect("Leap",345,.16f);game.light=Effect("Light",704,.26f,2);
            game.finish=Effect("Arrival",485,.48f,5);game.bell=Effect("Hello",620,.22f,3);game.wrong=Effect("Flicker",170,.21f);
            Selection.activeGameObject=root.gameObject;
            return Save("Lantern Trail");
        }
    }
}
