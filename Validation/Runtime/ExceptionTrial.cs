using UnityEngine;

public sealed class ExceptionTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples;
    async void Start()
    {
        var trace=new ExceptionCases();
        await trace.Run();
        samples=trace.samples;
        count=trace.count;
        checks=trace.checks;
        complete=trace.complete;
        failure=trace.failure;
    }
}
