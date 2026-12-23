#if POLYSPECS_GAUGE_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class GaugeCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="GaugeClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyGaugeReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<GaugeCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<GaugeTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Gauge.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Gauge/Builds/Gauge-")){Application.Quit(3);return;}

        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"gauge.values")))){
            file.Write(trial.stage);
            file.Write(trial.checks);
            for(int i=0;i<trial.stage;i++)file.Write(trial.counts[i]);
        }
        Debug.Log("Gauge checks "+trial.checks+" "+trial.stage+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete&&string.IsNullOrEmpty(trial.failure)?0:2);
    }
}
#endif
