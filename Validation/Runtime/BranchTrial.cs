using UnityEngine;
public sealed class BranchTrial : MonoBehaviour
{
    public int phase;
    public string mode,branch,target;
    public bool supported,flag;
    string DevOnly()=>"Development marker";
    string RetailOnly()=>"Player marker";
    string Embedded()=>"Embedded target";
    string Android()=>"Mobile target";
    string Other()=>"Unexpected target";
    public void Update(){
        try{
            if(!Debug.isDebugBuild)mode=RetailOnly();
            else mode=DevOnly();
            if(Application.platform==RuntimePlatform.Android)target=Android();
            else if(RuntimePlatform.EmbeddedLinuxArm64==Application.platform)target=Embedded();
            else target=Other();
            if(flag)branch="dynamic on";else branch="dynamic off";
            supported=UnityEngine.Profiling.Profiler.supported;
        }finally{phase++;}
    }
}
