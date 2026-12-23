#if POLYSPECS_CADENCE_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class CadenceCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="CadenceClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyCadenceReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<CadenceCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<CadenceTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Cadence.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Cadence/Builds/Cadence-")){Application.Quit(3);return;}

        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"cadence.values")))){
            file.Write(trial.stage);
            file.Write(trial.checks);
            for(int i=0;i<trial.stage;i++)file.Write(trial.counts[i]);
        }
        Debug.Log("Cadence checks "+trial.checks+" "+trial.stage+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete&&string.IsNullOrEmpty(trial.failure)?0:2);
    }
}
#endif
