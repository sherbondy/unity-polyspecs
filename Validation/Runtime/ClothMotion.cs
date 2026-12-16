using UnityEngine;

// Drive the collision shapes through and along both sides of the sheet.
// Identical input in Unity and the Lens. The observer reads poses only.
public sealed class ClothMotion : MonoBehaviour
{
    public Transform first, second;
    public int variant;
    public int step;

    public void SetPose(int frame)
    {
        float t=Mathf.Max(0f,(frame-10)*0.01f);
        float reach=Mathf.Sin(t*Mathf.PI);
        float sweep=Mathf.Sin(t*2f*Mathf.PI);
        first.localPosition=new Vector3(-.11f+.17f*sweep,-.065f+.04f*sweep,-.17f+.33f*reach);
        if(variant>=2)first.localRotation=Quaternion.Euler(sweep*19f,0f,15f+30f*sweep);
        if(second){
            second.localPosition=new Vector3(.22f+.06f*sweep,.055f-.08f*sweep,.19f-.28f*reach);
            second.localRotation=Quaternion.Euler(0f,-13f*sweep,0f);
        }
    }
    void Update(){SetPose(step++);}
}
