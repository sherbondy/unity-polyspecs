using UnityEngine;
[DefaultExecutionOrder(900)]
public sealed class OrderFirst : MonoBehaviour {
    public BroadcastTrial owner;
    void Start() { owner.Hit(0,1); }
    void FixedUpdate() { owner.Hit(1,1); }
    void Update() { owner.Hit(2,1); }
    void LateUpdate() { owner.Hit(3,1); }
}
