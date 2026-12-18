using UnityEngine;

[DefaultExecutionOrder(0)]
public sealed class WakeMiddle : MonoBehaviour
{
    void Awake() => WakeTrial.Mark("aM");
    void OnEnable() => WakeTrial.Mark("eM");
    void OnDisable() => WakeTrial.Mark("dM");
    void Start() => WakeTrial.Mark("sM");
    void OnDestroy() => WakeTrial.Mark("xM");
}
