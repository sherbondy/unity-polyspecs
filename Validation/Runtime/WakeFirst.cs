using UnityEngine;

[DefaultExecutionOrder(-120)]
public sealed class WakeFirst : MonoBehaviour
{
    void Awake() => WakeTrial.Mark("aE");
    void OnEnable() => WakeTrial.Mark("eE");
    void OnDisable() => WakeTrial.Mark("dE");
    void Start() => WakeTrial.Mark("sE");
    void OnDestroy() => WakeTrial.Mark("xE");
}
