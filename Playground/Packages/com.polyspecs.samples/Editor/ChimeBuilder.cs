using System.IO;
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
        [MenuItem("Tools/PolySpecs/Samples/Wind Chimes")]
        static void WindChimesMenu()=>Chimes();

        // One opaque mesh for the lacquered frame and the layers of the landscape.
        static void MountainLake(Transform board)
        {
            var art=new PanelArt();
            art.Panel("426471",0,0,.244f,1.22f,1.37f,.083f);
            art.Panel("13253A",0,0,.235f,1.206f,1.356f,.080f);
            art.Panel("345B79",0,.046f,.218f,1.126f,.822f,.047f);
            art.Panel("557F95",0,-.019f,.211f,1.126f,.58f,.043f);
            art.Panel("8C9EA2",0,-.068f,.208f,1.126f,.336f);
            art.Panel("F8B686",0,-.101f,.204f,1.126f,.213f);
            art.Panel("FFDF9A",.301f,.205f,.185f,.205f,.205f,.1025f);
            art.Panel("FFF2CE",.3f,.209f,.181f,.181f,.181f,.0905f);
            var rng=new System.Random(9815);
            for(int i=0;i<18;i++){
                float x=(float)(rng.NextDouble()-.5),y=.284f+.136f*(float)rng.NextDouble();
                float d=.003f+.005f*(float)rng.NextDouble();
                art.Panel("CBE5D3",x,y,.193f,d,d,0,45);
            }
            for(int i=0;i<4;i++){
                float x=i==0?-.343f:i==1?.406f:i==2?-.146f:.165f;
                float y=i==0?.208f:i==1?.166f:i==2?.146f:.057f;
                art.Panel("FFF4D2",x,y,.166f,.19f,.009f,.0045f);
                art.Panel("FFF4D2",x-.027f,y+.009f,.083f,.088f,.015f,.0075f);
                art.Panel("FFD79A",x-.055f,y-.016f,.17f,.082f,.004f,.002f);
            }
            for(int i=0;i<3;i++){
                int n=14+i*4;
                for(int j=0;j<n;j++){
                    float x=-.496f+j*.992f/(n-1);
                    float y=.094f*Mathf.Cos(j*.65f+i*3)+.052f*(float)rng.NextDouble();
                    float h=Mathf.Max(.068f,.171f+y-.036f*i);
                    art.Panel(i==0?"446481":i==1?"24476A":"163956",x,-.22f+h*.5f,.149f-.012f*i,.13f,h,.033f);
                }
            }
            art.Panel("305F78",0,-.236f,.109f,1.126f,.255f,.046f);
            art.Panel("81B9B7",0,-.121f,.101f,1.111f,.014f,.007f);
            for(int i=0;i<28;i++){
                float w=.019f+.107f*(float)rng.NextDouble();
                float x=(float)(rng.NextDouble()-.5)*(1.07f-w);
                art.Panel(Mathf.Abs(x-.3f)<.084f?"FFCC94":"73A8AA",x,-.143f-i*.0073f,.096f,w,.004f,.002f);
            }
            art.Panel("10233C",0,.38f,.07f,.396f,.049f,.024f);
            art.Panel("FFBE67",0,.373f,.066f,.372f,.017f,.008f);
            art.Panel("FFEFBB",0,.372f,.062f,.31f,.005f);
            for(int i=0;i<4;i++)
                art.Panel(i==3?"1B354B":"27465B",(i-1.5f)*.246f,-.512f,-.083f,.232f,.114f,.035f);
            art.Finish(board,"Lake","Lake at dusk","Lake palette","Twilight lake");
        }

        // The markings are part of the cloth surface, so every stripe and
        // diamond bends with the mesh. The last row has a single center bead.
        static void Ribbon(WindChimes game)
        {
            const int w=4,h=20;
            var positions=new Vector3[(w+1)*(h+1)];
            var uv=new Vector2[positions.Length];
            var bones=new BoneWeight[positions.Length];
            var triangles=new int[w*h*6];
            int i=0;
            for(int row=0;row<=h;row++)for(int col=0;col<=w;col++){
                float u=col/(float)w,v=row/(float)h;
                float width=.034f+.059f*Mathf.Sin(v*Mathf.PI);
                int j=row*(w+1)+col;
                positions[j]=new Vector3((u-.5f)*width,-v*.558f,0);
                uv[j]=new Vector2(u,1-v);
                bones[j]=new BoneWeight{weight0=1};
                if(row==h||col==w)continue;
                triangles[i++]=j;triangles[i++]=j+1;triangles[i++]=j+w+1;
                triangles[i++]=j+w+1;triangles[i++]=j+1;triangles[i++]=j+w+2;
            }
            var mesh=new Mesh{name="Silk",vertices=positions,triangles=triangles,uv=uv,
                bindposes=new[]{Matrix4x4.identity},boneWeights=bones};
            mesh.RecalculateNormals();mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh,dir+"/Silk.asset");
            var tex=new Texture2D(64,256,TextureFormat.RGBA32,false){name="Vermilion",wrapMode=TextureWrapMode.Clamp};
            for(int y=0;y<tex.height;y++)for(int x=0;x<tex.width;x++){
                float edge=Mathf.Abs(31.5f-x),diamond=Mathf.Abs(y%64-31.5f)+edge*1.45f;
                string color=edge>27||diamond<7||diamond>17&&diamond<24||y%64<4?"FFE5A6":edge>22?"942242":x>30?"FF6A46":"E73D4C";
                tex.SetPixel(x,y,C(color));
            }
            tex.Apply();
            AssetDatabase.CreateAsset(tex,dir+"/Pattern.asset");
            var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")??Shader.Find("Unlit/Texture")){name="Silk",mainTexture=tex};
            if(mat.HasProperty("_Cull"))mat.SetFloat("_Cull",0);
            AssetDatabase.CreateAsset(mat,dir+"/Silk.mat");
            var obj=Group("Silk",game.transform,0,.368f,-.025f);
            var bone=Group("Pin",obj);
            var skin=obj.gameObject.AddComponent<SkinnedMeshRenderer>();
            skin.bones=new[]{bone};skin.rootBone=bone;skin.sharedMesh=mesh;
            skin.sharedMaterial=mat;skin.updateWhenOffscreen=true;
            var cloth=game.silk=obj.gameObject.AddComponent<Cloth>();
            cloth.useGravity=true;cloth.damping=.033f;cloth.sleepThreshold=0;
            cloth.stretchingStiffness=1;cloth.bendingStiffness=.5f;
            cloth.clothSolverFrequency=240;
            var rest=cloth.vertices;
            var data=cloth.coefficients;
            if(data.Length!=positions.Length||rest.Length!=positions.Length)throw new InvalidDataException("Ribbon topology");
            int pins=0;game.tip=-1;
            for(int j=0;j<data.Length;j++){
                bool fixedPoint=rest[j].y>-.001f;
                if(fixedPoint)pins++;
                data[j].maxDistance=fixedPoint?0f:1.2f;
                data[j].collisionSphereDistance=float.MaxValue;
                if(rest[j].y<-.557f&&Mathf.Abs(rest[j].x)<.0001f)game.tip=j;
            }
            if(pins!=w+1||game.tip<0)throw new InvalidDataException("Ribbon anchors");
            cloth.coefficients=data;
            game.bead=Disc(game.transform,"Clapper","FFF4CD",0,-.19f,-.033f,.039f,.009f);
            Orb(game.bead,"Jewel","F86636",0,-1,0,.5f);
        }

        static AudioClip Chime(int hz)
        {
            const int rate=24000,frames=20400;
            string file=dir+"/Chime"+hz+".wav";
            using(var w=new BinaryWriter(File.Create(file))){
                w.Write(0x46464952);w.Write(36+2*frames);w.Write(0x45564157);w.Write(0x20746d66);w.Write(16);
                w.Write((short)1);w.Write((short)1);w.Write(rate);w.Write(2*rate);w.Write((short)2);w.Write((short)16);
                w.Write(0x61746164);w.Write(frames*2);
                for(int j=0;j<frames;j++){
                    float t=j/(float)rate,p=2*Mathf.PI*hz*t;
                    float v=Mathf.Sin(p)+.29f*Mathf.Sin(2.016f*p)*Mathf.Exp(-4*t)+.17f*Mathf.Sin(4.23f*p)*Mathf.Exp(-12*t);
                    float envelope=Mathf.Min(1,500*t)*Mathf.Exp(-5*t)*Mathf.Min(1,(frames-1-j)/720f);
                    w.Write((short)(v*19500*envelope));
                }
            }
            AssetDatabase.ImportAsset(file,ImportAssetOptions.ForceSynchronousImport);
            var audio=(AudioImporter)AssetImporter.GetAtPath(file);
            var settings=audio.defaultSampleSettings;
            settings.loadType=AudioClipLoadType.DecompressOnLoad;
            settings.compressionFormat=AudioCompressionFormat.PCM;
            audio.defaultSampleSettings=settings;audio.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<AudioClip>(file);
        }

        /// <summary>Create Wind Chimes, a cloth game controlled by a three-way wind switch.</summary>
        public static string Chimes()
        {
            var root=StartScene("Wind Chimes");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=18;volume.offset=new Vector3(0,0,.115f);
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>()){
                pointer.directRadius=.106f;pointer.pokeRadius=.025f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<WindChimes>();
            game.output=Sound(root);
            game.tones=new[]{Chime(587),Chime(740),Chime(880)};
            MountainLake(root);
            Ribbon(game);
            Label(root,"Title","W I N D    C H I M E S","FFF4DC",-.099f,.528f,0,.056f);
            game.score=Label(root,"Chimes","0 / 3",Gold,.403f,.533f,0,.047f);
            game.caption=Label(root,"Next","Guide the tip to the left ring",White,0,-.401f,-.061f,.043f);
            game.lit=Paint("FFDE75");game.sleeping=Paint("C5DFEA");game.hit=Paint("5EFFBE");
            game.rings=new Transform[3];game.notes=new GameObject[3];game.lamps=new Renderer[3];
            game.indicators=new GameObject[3];
            for(int i=0;i<3;i++){
                var bell=Group("Chime "+(i+1),root,(i-1)*.367f,i==1?-.19f:-.064f,.022f);
                game.rings[i]=bell;
                Disc(bell,"Inset","122D48",0,0,.017f,.168f,.01f);
                var lamp=Arc(bell,"Rim",i==0?"FFDE75":"C5DFEA",.071f,.083f,0,360,0);
                game.lamps[i]=lamp.GetComponent<Renderer>();
                Disc(bell,"Boss","46687C",0,0,.005f,.021f,.004f);
                Box(bell,"Drop","FFDF9A",0,-.097f,0,.004f,.034f,.003f);
                Orb(bell,"Pearl","FFDF9A",0,-.118f,0,.019f);
                game.notes[i]=Arc(bell,"Sound",Mint,.098f,.105f,20,160,.002f,32).gameObject;
                game.notes[i].SetActive(false);
                game.indicators[i]=Box(root,"Wind "+i,Mint,(i-1.5f)*.246f,-.547f,-.137f,.082f,.005f,.003f).gameObject;
                game.indicators[i].SetActive(i==1);
            }
            XRSimpleInteractable Button(string title,int index)
            {
                var t=Group(title,root,(index-1.5f)*.246f,-.512f,-.111f);
                t.gameObject.AddComponent<BoxCollider>().size=new Vector3(.232f,.114f,.024f);
                var label=Label(t,"Caption",title,index==3?"BEDAE8":White,0,.005f,-.017f,.046f);
                var target=t.gameObject.AddComponent<XRSimpleInteractable>();target.interactionManager=manager;
                return FocusButton(target,label,Mint);
            }
            game.left=Button("Left",0);game.calm=Button("Calm",1);
            game.right=Button("Right",2);game.reset=Button("Reset",3);
            Selection.activeGameObject=root.gameObject;
            return Save("Wind Chimes");
        }
    }
}
