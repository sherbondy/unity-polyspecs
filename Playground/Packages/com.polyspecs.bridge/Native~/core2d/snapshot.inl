// The public Snapshot is opaque. Never deserialize a game-supplied byte
// buffer: the native image contains private solver data and is trusted only
// within the context that captured it. The id survives destruction of its
// source world. Dispose / Temp expiry returns the associated budget.
struct SnapshotStore {
    using Image=std::vector<uint8_t>;
    std::map<uint32_t,Image> images;
    uint32_t next=0;
    size_t bytes=0;
    static constexpr size_t budget=64*1024*1024;

    static Image serialize(b2WorldId world,size_t available){
        const int size=b2World_GetSnapshot(world,nullptr,0);
        if(size<=0||size_t(size)>available)return {};
        Image result(size);
        if(b2World_GetSnapshot(world,result.data(),size)!=size)return {};
        return result;
    }
    int release(Input& r){
        const auto key=r.word();
        if(!r.done())return malformed;
        auto pos=images.find(key);
        if(pos==images.end())return stale;
        bytes-=pos->second.size();
        images.erase(pos);return 0;
    }
    int run(Op op,b2WorldId id,Input& r,Output& w){
        if(op==Op::Restore){
            const auto key=r.word();
            if(!r.done())return malformed;
            const auto it=images.find(key);
            w.word(it!=images.end()&&b2World_RestoreFromSnapshot(id,it->second.data(),int(it->second.size())));
            return w.count;
        }
        if(!r.done())return malformed;
        if(op==Op::Capture){
            auto image=serialize(id,budget-bytes);
            uint32_t handle=0;
            auto size=image.size();
            if(size){
                do{++next;}while(!next||images.contains(next));
                handle=next;
                images.emplace(handle,std::move(image));
                bytes+=size;
            }
            w.word(handle);w.word(uint32_t(size));return w.count;
        }
        // Restoring an empty shell resets the pools, broadphase, contact
        // history and step counters while retaining the original world id.
        if(b2World_GetCounters(id).bodyCount)return invalid;
        Image empty;
        {
            std::lock_guard<std::mutex> lock(allocation);
            const auto def=b2DefaultWorldDef();
            const auto temp=b2CreateWorld(&def);
            if(B2_IS_NULL(temp))return capacity;
            empty=serialize(temp,budget);
            b2DestroyWorld(temp);
        }
        if(empty.empty()||!b2World_RestoreFromSnapshot(id,empty.data(),int(empty.size())))return invalid;
        return 0;
    }
};
