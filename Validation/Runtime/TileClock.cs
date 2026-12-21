#if UNITY_STANDALONE_OSX && POLYSPECS_EXAMPLE_PLAYER && !UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Tilemaps;
using UnityEngine.SceneManagement;

public sealed class TileClock : MonoBehaviour
{
    static string folder;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Capture(){
        if(!Array.Exists(Environment.GetCommandLineArgs(),a=>a=="-polyspecs-tile-clock")||
            SceneManager.GetActiveScene().name!="Animated Tile")return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Clock.app")root=root.Parent;
        folder=root?.Parent?.FullName;
        if(folder==null||!folder.Contains("/.work/Unity67/Tiles/Builds/Examples-"))return;
        Application.runInBackground=true;
        Time.captureFramerate=30;
        new GameObject("Capture").AddComponent<TileClock>();
    }
    int frame,rendered;
    Tilemap board;
    Vector3Int[] points;
    StreamWriter sink;
    void Start(){
        board=FindFirstObjectByType<Tilemap>();
        var cells=new System.Collections.Generic.List<Vector3Int>();
        foreach(var p in board.cellBounds.allPositionsWithin)if(board.HasTile(p))cells.Add(p);
        points=cells.ToArray();
        sink=new StreamWriter(Path.Combine(folder,"waterfall.txt"));
        RenderPipelineManager.endCameraRendering+=Drawn;
        Record("Start");
    }
    void Drawn(ScriptableRenderContext context,Camera cam){
        if(cam!=Camera.main)return;
        rendered++;Record("Draw");
    }
    void Record(string stage){
        string text=stage+" "+frame+" "+rendered+" "+(board.GetComponent<TilemapRenderer>().isVisible?1:0);
        foreach(var p in points){
            var image=board.GetSprite(p);
            text+=" "+p.x+" "+p.y+" "+p.z+" "+board.GetAnimationFrame(p)+" "+
                board.GetAnimationTime(p).ToString("R",System.Globalization.CultureInfo.InvariantCulture)+" "+(image?image.name:"-");
        }
        sink.WriteLine(text);
    }
    void Update(){
        if(frame==180){
            RenderPipelineManager.endCameraRendering-=Drawn;
            sink.Close();
            Debug.Log("Board frames "+frame+" "+rendered+" positions "+points.Length);
            Application.Quit(frame==rendered&&points.Length==8?0:3);
            return;
        }
        Record("Update");
    }
    void LateUpdate(){if(frame<180){Record("Late");frame++;}}
}
#endif
