using UnityEngine;

public sealed class SkyTrial : MonoBehaviour
{
    public Camera view;
    public int phase;
    int frames;

    public void Show(int index)
    {
        phase=index;
        view.transform.position=index==1?new Vector3(100,200,-50):Vector3.zero;
        view.transform.rotation=Quaternion.Euler(index==2?-65:index==3?60:index==4?-10:0,
            index==4?45:index==5?-90:index==6?180:0,index==5?40:0);
        view.clearFlags=index==7?CameraClearFlags.Color:CameraClearFlags.Skybox;
        view.orthographic=index==8;
    }
    void Start()=>Show(0);
    void Update(){if(++frames%10==0&&phase<9)Show(phase+1);}
}
