// Additional player reference for unmodified, data-only PhysicsExamples2D
// scenes. Run only in a private macOS batch build. Scene files and results
// never belong in the SDK. Keep every pass, including unstable ones.
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;

public sealed class PlanarPlayerCapture : MonoBehaviour
{
    public string[] scenes;
    public int repetitions;
    string output;
    bool errors;
    int saved;

    void Logged(string line,string stack,LogType kind)
    {
        if(kind==LogType.Error||kind==LogType.Assert||kind==LogType.Exception)errors=true;
    }

    IEnumerator Start()
    {
        if(Application.isEditor||!Application.isBatchMode)yield break;
        Application.logMessageReceived+=Logged;
        var work=Measure();
        while(true){
            object item;
            try{
                if(!work.MoveNext())break;
                item=work.Current;
            }catch(Exception error){
                Debug.LogException(error);
                errors=true;
                break;
            }
            yield return item;
        }
        if(errors||saved==0||saved!=repetitions*scenes.Length){
            Debug.LogError("Incomplete player physics survey");
            Application.Quit(1);
        }else{
            Debug.Log("Finished "+saved+" independent player worlds");
            Application.Quit();
        }
    }

    IEnumerator Measure()
    {
        var args=Environment.GetCommandLineArgs();
        var flag=Array.IndexOf(args,"-polyOrders");
        if(flag<0||flag+1>=args.Length||repetitions!=5||scenes.Length==0||
            SceneManager.sceneCountInBuildSettings!=scenes.Length+1)
            throw new InvalidOperationException("Expected a private five-pass comparison.");
        output=Path.GetFullPath(args[flag+1]);
        var root=Directory.GetParent(Application.dataPath);
        while(root!=null&&!root.Name.EndsWith(".app",StringComparison.Ordinal))root=root.Parent;
        if(root==null||root.Name!="Order.app"||Path.GetDirectoryName(output)!=root.Parent.FullName||
            !Guid.TryParseExact(Path.GetFileName(output),"N",out _)||File.Exists(output)||Directory.Exists(output))
            throw new IOException("Use a fresh run ID next to Order.app.");
        Directory.CreateDirectory(output);
        Physics2D.simulationMode=SimulationMode2D.Script;
        for(int pass=0;pass<repetitions;pass++){
            for(int i=0;i<scenes.Length;i++){
                var path=SceneUtility.GetScenePathByBuildIndex(i+1);
                if(Path.GetFileNameWithoutExtension(path)!=scenes[i])
                    throw new InvalidDataException("Check the scene list");
                var operation=SceneManager.LoadSceneAsync(i+1,new LoadSceneParameters(
                    LoadSceneMode.Additive,LocalPhysicsMode.Physics2D));
                if(operation==null)throw new InvalidOperationException("Missing scene "+i);
                yield return operation;
                var loaded=SceneManager.GetSceneByBuildIndex(i+1);
                if(!loaded.isLoaded||loaded.name!=scenes[i])throw new InvalidDataException("Scene failed to load");
                var result=Record(loaded);
                using(var writer=new StreamWriter(new FileStream(Path.Combine(output,scenes[i]+"-"+pass+".json"),
                    FileMode.CreateNew,FileAccess.Write,FileShare.None)))writer.Write(result);
                saved++;
                yield return SceneManager.UnloadSceneAsync(loaded);
                if(loaded.isLoaded||SceneManager.sceneCount!=1)throw new InvalidOperationException("Leaked player scene");
            }
        }
    }
    static int[] Rank<T>(T[] components) where T : Component
    {
        var ids=components.Select(x=>x.GetEntityId()).ToArray();
        var byIndex=ids.OrderBy(n=>n).Select((v,i)=>new{v,i}).ToDictionary(a=>a.v,a=>a.i+1);
        return ids.Select(v=>byIndex[v]).ToArray();
    }

    string Record(Scene world)
    {
        var space=world.GetPhysicsScene2D();
        if(!space.IsValid()||space==Physics2D.defaultPhysicsScene)
            throw new InvalidOperationException("Missing local simulation");
        var roots=world.GetRootGameObjects();
        var targets=roots.SelectMany(g=>g.GetComponentsInChildren<Rigidbody2D>(true)).ToArray();
        var moving=targets.Select(b=>b.simulated&&b.gameObject.activeInHierarchy&&b.bodyType==RigidbodyType2D.Dynamic).ToArray();
        var order=new{
            body=Rank(targets),
            collider=Rank(roots.SelectMany(g=>g.GetComponentsInChildren<Collider2D>(true)).ToArray()),
            joint=Rank(roots.SelectMany(g=>g.GetComponentsInChildren<Joint2D>(true)).ToArray())
        };
        var frames=new List<float[][]>();
        for(int step=0;step<=100;step++){
            if(step>0&&!space.Simulate(.02f))throw new InvalidOperationException("Could not advance "+step);
            if(step==0||step==1||step%10==0)
                frames.Add(targets.Select(b=>new[]{b.position.x,b.position.y,b.rotation}).ToArray());
        }
        return JsonConvert.SerializeObject(new{
            unity=Application.unityVersion,scene=world.name,order,moving,frames,
            gravity=new[]{Physics2D.gravity.x,Physics2D.gravity.y},
            Physics2D.velocityIterations,Physics2D.positionIterations,Physics2D.bounceThreshold
        });
    }
}
