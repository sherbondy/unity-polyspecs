using UnityEngine;

// Invoke the public settings methods just as an Inspector button would.
public sealed class GuideRebindProbe : MonoBehaviour
{
    public ControlPicker picker;
    public int command;
    void Update()
    {
        if(command==1)picker.Choose();
        if(command==2)picker.Cancel();
        if(command==3)picker.Save();
        if(command==4)picker.Load();
        if(command==5)picker.Defaults();
        if(command==6)picker.enabled=false;
        if(command==7)picker.enabled=true;
        command=0;
    }
}
