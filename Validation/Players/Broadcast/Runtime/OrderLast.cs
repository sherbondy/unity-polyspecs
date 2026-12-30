using UnityEngine;
[DefaultExecutionOrder(-900)]
public sealed class OrderLast : MonoBehaviour {
    public BroadcastTrial owner;
    void Start() { owner.Hit(0,4); }
    void FixedUpdate() { owner.Hit(1,4); }
    void Update() { owner.Hit(2,4); }
    void LateUpdate() { owner.Hit(3,4); }
}
