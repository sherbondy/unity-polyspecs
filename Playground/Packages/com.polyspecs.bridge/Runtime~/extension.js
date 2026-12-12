// Optional local extension. A build can supply another file defining this function.
// 'post' updates LensBridge.Read and queues OnLensMessage in the game.
function polyExtension(topic,payload,post,objects) {
    if(topic==='echo')post('echo',payload);
    if(topic==='log')print('[Unity] '+payload);
}
