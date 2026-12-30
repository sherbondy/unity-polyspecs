using UnityEngine;
public sealed class OrderInherited : OrderedParent {
    public BroadcastTrial owner;
    void Start() { owner.Hit(0,3); }
    void FixedUpdate() { owner.Hit(1,3); }
    void Update() { owner.Hit(2,3); }
    void LateUpdate() { owner.Hit(3,3); }
}
