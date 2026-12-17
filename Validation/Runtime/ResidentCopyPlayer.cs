using System;
using UnityEngine;

// Use a built player because Editor textures can keep an internal CPU copy
// even after the public isReadable flag has been cleared.
public sealed class ResidentCopyPlayer : MonoBehaviour
{
    void Start()
    {
        int code = 1;
        try
        {
            var marker = gameObject.AddComponent<ResidentCopyTrial>();
            marker.enabled = false;
            marker.Evaluate();
            Debug.Log("ResidentCopy Player | " + Application.unityVersion + " | " + SystemInfo.graphicsDeviceType +
                " | " + marker.checks + " | " + marker.textureCPU + " | " + marker.cubeCPU + " | " + marker.summary);
            code = 0;
        }
        catch (Exception error) { Debug.LogException(error); }
        Application.Quit(code);
    }
}
