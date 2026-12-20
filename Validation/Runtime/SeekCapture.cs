#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_TEST_PLAYER
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Unity.Mathematics;
using Unity.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

// Observe unmodified Jobs101 scripts. All actors are sampled in hierarchy
// order after Update. Only the job-based scenes persist their query results.
[DefaultExecutionOrder(32000)]
public sealed class SeekCapture : MonoBehaviour
{
    const int seekers=20,targets=36,frames=180;
    Transform[] red,blue;
    MonoBehaviour finder;
    FieldInfo nearest,input,search;
    BinaryWriter data;
    int stage,frame;
    string destination;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void Install(){
        if(!Application.isBatchMode||SceneManager.sceneCountInBuildSettings!=4)return;
        var d=new DirectoryInfo(Application.dataPath);
        while(d!=null&&d.Name!="Seek.app")d=d.Parent;
        var root=d?.Parent?.FullName;
        if(root==null||!root.Contains("/Builds/SeekCase-"))return;
        Time.captureDeltaTime=1f/30;
        var recorder=new GameObject("Observer").AddComponent<SeekCapture>();
        DontDestroyOnLoad(recorder.gameObject);
        recorder.destination=root;
    }
    void Identify(Scene scene){
        var actors=scene.GetRootGameObjects();
        red=actors.Where(g=>g.GetComponent<Tutorials.Jobs.Step1.Seeker>()).Select(g=>g.transform).ToArray();
        blue=actors.Where(g=>g.GetComponent<Tutorials.Jobs.Step1.Target>()).Select(g=>g.transform).ToArray();
        if(red.Length!=seekers||blue.Length!=targets)throw new Exception("Unexpected actor counts "+red.Length+"/"+blue.Length);
        if(stage>1){
            finder=GameObject.Find("Spawner").GetComponents<MonoBehaviour>().Single(s=>s.GetType().Name=="FindNearest");
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
            nearest=finder.GetType().GetField("NearestTargetPositions",flags);
            input=finder.GetType().GetField("TargetPositions",flags);
            search=finder.GetType().GetField("SeekerPositions",flags);
            if(nearest==null||input==null||search==null)throw new Exception("Missing query fields.");
        }
        data=new BinaryWriter(File.Open(Path.Combine(destination,"seek"+stage+".values"),FileMode.CreateNew,FileAccess.Write));
        data.Write(stage);data.Write(seekers);data.Write(targets);data.Write(frames);
    }
    void Point(Vector3 point){
        if(!float.IsFinite(point.x)||!float.IsFinite(point.y)||!float.IsFinite(point.z))
            throw new Exception("Non-finite position");
        data.Write(point.x);data.Write(point.y);data.Write(point.z);
    }
    void Field(FieldInfo field,int expected){
        var values=(NativeArray<float3>)field.GetValue(finder);
        if(!values.IsCreated||values.Length!=expected)throw new Exception("Missing job result.");
        for(int i=0;i<values.Length;i++)Point(values[i]);
    }
    void LateUpdate(){
        try{
            var scene=SceneManager.GetActiveScene();
            if(stage!=scene.buildIndex+1){
                if(data!=null||stage!=scene.buildIndex||!scene.name.StartsWith("Step"+(stage+1)))
                    throw new Exception("Unexpected test order: "+scene.name);
                stage++;frame=0;Identify(scene);
            }
            data.Write(++frame);data.Write(Time.deltaTime);
            foreach(var t in red)Point(t.localPosition);
            foreach(var t in blue)Point(t.localPosition);
            if(stage>1){
                Field(search,seekers);Field(input,targets);Field(nearest,seekers);
            }
            if(frame==frames){
                data.Dispose();data=null;
                Debug.Log("Recorded Jobs101 Step "+stage+" over "+frame+" updates");
                if(stage==4){enabled=false;Application.Quit();}
                else SceneManager.LoadScene(stage);
            }
        }catch(Exception e){
            Debug.LogException(e);data?.Dispose();enabled=false;Application.Quit(17);
        }
    }
}
#endif
