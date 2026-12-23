#if POLYSPECS_WIND_TUNNEL_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class WindTunnelCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="WindTunnelClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyWindTunnelReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<WindTunnelCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<WindTunnelTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="WindTunnel.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/WindTunnel/Builds/WindTunnel-")){Application.Quit(3);return;}

        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"wind.values")))){
            file.Write(trial.stage);
            file.Write(trial.checks);
            for(int i=0;i<trial.stage;i++)file.Write(trial.sections[i]);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        Debug.Log("WindTunnel measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
