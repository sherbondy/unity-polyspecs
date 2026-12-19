using UnityEngine;

// Lives only in the two destinations. Values are serialized in each level.
public sealed class LandfallMarker : MonoBehaviour
{
    public int delivery;
    public Transform origin;
    public static int entered, active, exited;
    public bool ready;

    void Awake()
    {
        ready=origin==transform && gameObject.scene.name+" marker"==name;
        entered++;
    }

    void OnEnable() => active++;
    void OnDisable() => active--;
    void OnDestroy() => exited++;
}
