#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_TEST_PLAYER
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class SkinCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(!Application.isBatchMode||SceneManager.GetActiveScene().name!="SkinClient")return;
        new GameObject("Recorder").AddComponent<SkinCapture>();
    }
    RenderTexture target;
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<DeformationTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240){
            var camera=Camera.main;
            if(!target)target=new RenderTexture(512,288,24,RenderTextureFormat.ARGB32);
            var request=new RenderPipeline.StandardRequest{destination=target};
            if(!RenderPipeline.SupportsRenderRequest(camera,request))throw new System.InvalidOperationException("Unsupported camera request");
            RenderPipeline.SubmitRenderRequest(camera,request);
            return;
        }
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Skin.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Builds/SkinCase-")){Application.Quit(3);return;}
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"skin.values")))){
            file.Write(trial.checks);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        Debug.Log("Skin measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
