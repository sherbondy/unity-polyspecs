using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.UI;
using PolySpecs.XR;
using PolySpecs.XR.Editor;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Glowbrook")]
        static void BrookMenu()=>Brook();

        static NavMeshData BuildPond()
        {
            var settings=NavMesh.GetSettingsByIndex(0);
            settings.overrideVoxelSize=true;settings.voxelSize=.1f;
            var sources=new List<NavMeshBuildSource>();
            for(int i=-1;i<=1;i++){
                sources.Add(new NavMeshBuildSource{
                    shape=NavMeshBuildSourceShape.Box,
                    transform=Matrix4x4.Translate(new Vector3(i*5.4f,-.05f,0)),
                    size=new Vector3(4.2f,.1f,8.1f)
                });
            }
            var mesh=NavMeshBuilder.BuildNavMeshData(settings,sources,new Bounds(Vector3.zero,new Vector3(24,5,18)),
                Vector3.zero,Quaternion.identity);
            if(!mesh)throw new System.InvalidOperationException("Enable the built-in AI module and a default navigation agent.");
            mesh.name="Glowbrook islands";
            AssetDatabase.CreateAsset(mesh,dir+"/Islands.asset");
            return mesh;
        }

        static void BrookPanel(Transform root,Glowbrook game)
        {
            var panel=Rect(root,"Trail map",0,0,1320,1230);
            var canvas=panel.gameObject.AddComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=Camera.main;
            panel.localScale=Vector3.one*.0125f;panel.sizeDelta=new Vector2(1320,1230);
            XrSetup.PrepareCanvas(canvas);
            foreach(var hand in Object.FindObjectsByType<SpecsInteractor>(FindObjectsSortMode.None)){
                hand.directRadius=1.25f;hand.pokeRadius=.28f;hand.rayDistance=48;
            }
            var round=RoundPanel();
            Caption(panel,"Title","G L O W B R O O K",-191,485,807,85,55,PondCream,TextAnchor.MiddleLeft);
            game.score=Caption(panel,"Lights","0 / 3",469,485,247,85,53,PondHoney,TextAnchor.MiddleRight);
            Tile(panel,"Hint",PondDeep,0,-355,1140,91,round,false);
            game.prompt=Caption(panel,"Instructions","Choose a firefly to start",0,-355,1080,76,41,PondCream);
            Button Key(string name,string color,float x,float y,int w,int h){
                var face=Tile(panel,name,color,x,y,w,h,round);
                var key=face.gameObject.AddComponent<Button>();
                Style(key,face);
                return key;
            }
            game.swap=Key("Swap bridges",PondLight,-220,-494,699,137);
            Caption(game.swap.transform,"Action","Swap bridges",0,0,690,86,50,PondDark);
            game.reset=Key("Reset",PondWater,373,-494,396,137);
            game.resetLabel=Caption(game.reset.transform,"Action","Reset",0,0,390,86,50,PondCream);
            game.keys=new GlowStop[game.stops.Length];
            for(int i=0;i<game.stops.Length;i++){
                string text=i==0?"Home":i.ToString();
                int width=i==0?175:127;
                var key=Key("Lily "+i,i==0?PondLight:PondHoney,0,0,width,93);
                // Let a ray or fingertip land on either the label or the
                // floating light above it. Both belong to the same Button.
                key.targetGraphic.raycastPadding=new Vector4(-12,-5,-12,i==0?-89:-124);
                key.transform.position=game.stops[i].TransformPoint(new Vector3(0,.37f,-1.13f));
                Caption(key.transform,"Stop",text,0,0,width,82,i==0?40:47,PondDark);
                var stop=game.keys[i]=key.gameObject.AddComponent<GlowStop>();
                stop.key=key;stop.pond=game;stop.index=i;
            }
        }

        /// <summary>Create a tabletop game with a baked surface, clickable stops and a pair of switchable links.</summary>
        public static string Brook()
        {
            var root=StartScene("Glowbrook");
            Camera.main.transform.position=new Vector3(0,0,-29);
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=1.71f;
            volume.offset=new Vector3(0,0,.068f);
            var game=root.gameObject.AddComponent<Glowbrook>();
            var board=game.board=Group("Pond",root,0,1.44f,0);
            board.localEulerAngles=new Vector3(-52,0,0);
            BrookLandscape(board);
            game.bridges=new[]{Drawbridge(board,false),Drawbridge(board,true)};
            game.floor=BuildPond();
            var points=new[]{new Vector3(-5.4f,.05f,-1.34f),new Vector3(-5.4f,.05f,2.26f),
                new Vector3(0,.05f,.28f),new Vector3(5.4f,.05f,1.84f)};
            game.stops=new Transform[4];game.insects=new Transform[3];
            var pads=new PondArt();
            for(int i=0;i<points.Length;i++){
                var t=game.stops[i]=Group("Landing "+i,board);
                t.localPosition=points[i];
                pads.Disk(points[i].x,.073f,points[i].z,2.31f,1.85f,.015f,i==0?PondLight:PondHoney);
                pads.Disk(points[i].x,.10f,points[i].z,2.13f,1.68f,.014f,PondDark);
                pads.Disk(points[i].x,.13f,points[i].z,1.72f,1.35f,.015f,PondRock);
                if(i>0)game.insects[i-1]=BrookFirefly(t,i);
            }
            pads.Finish("Landing pads",board);
            var runner=Group("Pond runner",board);
            runner.localPosition=points[0];
            var frog=game.frog=runner.gameObject.AddComponent<NavMeshAgent>();
            frog.enabled=false;frog.speed=6.2f;frog.acceleration=35;frog.radius=.5f;frog.height=1;
            frog.updateRotation=false;frog.updateUpAxis=false;frog.stoppingDistance=.02f;
            game.body=BrookFrog(runner);
            var line=game.trail=Group("Preview path",root).gameObject.AddComponent<LineRenderer>();
            line.useWorldSpace=true;line.positionCount=0;
            line.startWidth=.105f;line.endWidth=.105f;line.numCapVertices=4;line.numCornerVertices=3;
            line.sharedMaterial=Paint(PondCream);
            BrookPanel(root,game);
            Canvas.ForceUpdateCanvases();Selection.activeGameObject=root.gameObject;
            return Save("Glowbrook");
        }
    }
}
