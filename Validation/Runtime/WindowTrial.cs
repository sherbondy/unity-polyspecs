using UnityEngine;

// Each view sees one colored stage. Changing the live rect changes
// projection and placement. Drawing always follows Camera.depth.
public sealed class WindowTrial : MonoBehaviour
{
    public Camera[] views;
    public int phase;
    int frames;

    public void Show(int index)
    {
        phase = index;
        for(int i=0;i<views.Length;i++)
        {
            var c=views[i];
            c.enabled=i==0;
            c.rect=new Rect(0,0,1,1);
            c.depth=i;
        }
        if(index==0||index==7)return;
        views[1].enabled=true;
        if(index==6){views[0].enabled=false;return;}
        for(int i=0;i<2;i++)
            views[i].rect=index==2?new Rect(0,i*.5f,1,.5f):new Rect(i*.5f,0,.5f,1);
        if(index==3)
        {
            for(int i=0;i<4;i++){
                views[i].enabled=true;
                views[i].rect=new Rect((i%2)*.5f,(i/2)*.5f,.5f,.5f);
            }
        }
        if(index==4||index==5)
        {
            views[2].enabled=true;
            views[2].rect=new Rect(.25f,.25f,.5f,.5f);
            if(index==5)views[2].depth=-1;
        }
    }
    void Start()=>Show(0);
    void Update(){if(++frames%10==0&&phase<7)Show(phase+1);}
}
