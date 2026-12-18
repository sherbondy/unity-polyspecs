using UnityEngine;

[DefaultExecutionOrder(120)]
public sealed class WakeLast : MonoBehaviour
{
    void Awake() => WakeTrial.Mark("aL");
    void OnEnable() => WakeTrial.Mark("eL");
    void OnDisable() => WakeTrial.Mark("dL");
    void Start() => WakeTrial.Mark("sL");
    void OnDestroy() => WakeTrial.Mark("xL");
}
