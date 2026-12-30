using UnityEngine;
public sealed class OrderNormal : MonoBehaviour {
    public BroadcastTrial owner;
    void Start() { owner.Hit(0,2); }
    void FixedUpdate() { owner.Hit(1,2); }
    void Update() { owner.Hit(2,2); }
    void LateUpdate() { owner.Hit(3,2); }
}
