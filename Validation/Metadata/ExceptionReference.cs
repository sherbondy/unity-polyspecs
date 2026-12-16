using System;
using System.Text.Json;

var trace=new ExceptionCases();
await trace.Run();
if(!trace.complete||trace.count!=trace.checks||trace.failure!=null)
    throw new InvalidOperationException(trace.failure);
Console.WriteLine(JsonSerializer.Serialize(trace.samples[..trace.count]));
