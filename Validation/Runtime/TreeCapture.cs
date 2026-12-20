#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class TreeCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(!Application.isBatchMode||Application.productName!="Rigs"||SceneManager.GetActiveScene().name!="TreeClient")return;
        new GameObject("Recorder").AddComponent<TreeCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<HierarchyTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Tree.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Rigs/Builds/TreeCase-")){Application.Quit(3);return;}
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"tree.values")))){
            file.Write(trial.checks);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        Debug.Log("Tree measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
