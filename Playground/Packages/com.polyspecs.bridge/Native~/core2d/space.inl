// Independent broad-phase indexes, including detached snapshots. A caller
// identifies leaves by a space-local integer. Tree node ids stay native.
class SpatialIndex {
    b2DynamicTree* tree;
    std::map<uint32_t,int> leaves;
    static bool overlap(int,uint64_t leaf,void* output){
        static_cast<Output*>(output)->word(static_cast<uint32_t>(leaf));
        return true;
    }
    static float ray(const b2RayCastInput* input,int i,uint64_t leaf,void* output){
        overlap(i,leaf,output);
        return input->maxFraction;
    }
    static float cast(const b2BoxCastInput* input,int i,uint64_t leaf,void* output){
        overlap(i,leaf,output);
        return input->maxFraction;
    }
public:
    SpatialIndex():tree(b2CreateDynamicTree(16)){}
    SpatialIndex(const SpatialIndex&)=delete;
    SpatialIndex& operator=(const SpatialIndex&)=delete;
    ~SpatialIndex(){b2DestroyDynamicTree(tree);}
    int run(Op op,Input& r,Output& w){
        switch(op){
            case Op::TreeInfo:{
                if(!r.done())return malformed;
                w.word(static_cast<uint32_t>(b2DynamicTree_GetByteCount(tree)));
                w.word(b2DynamicTree_GetProxyCount(tree));
                w.box(b2DynamicTree_GetRootBounds(tree));
                return w.count;
            }
            case Op::TreeRay:{
                uint64_t mask=r.wide();
                b2RayCastInput input{r.point(),r.point(),r.real(0,1)};
                if(!r.done())return malformed;
                if(b2LengthSquared(input.translation)==0||input.maxFraction==0)
                    b2DynamicTree_OverlapAABB(tree,{input.origin,input.origin},mask,overlap,&w);
                else b2DynamicTree_CastRay(tree,&input,mask,ray,&w);
                return w.count;
            }
            case Op::TreeCast:
            case Op::TreeOverlap:{
                uint64_t mask=r.wide();
                b2AABB box{r.point(),r.point()};
                if(!b2IsValidAABB(box))return invalid;
                if(op==Op::TreeCast){
                    b2BoxCastInput input{box,r.point(),r.real(0,1)};
                    if(!r.done())return malformed;
                    if(b2LengthSquared(input.translation)==0||input.maxFraction==0)
                        b2DynamicTree_OverlapAABB(tree,box,mask,overlap,&w);
                    else b2DynamicTree_CastBox(tree,&input,mask,cast,&w);
                }else{
                    if(!r.done())return malformed;
                    b2DynamicTree_OverlapAABB(tree,box,mask,overlap,&w);
                }
                return w.count;
            }
            case Op::TreeClear:
                if(!r.done())return malformed;
                for(auto [token,node]:leaves)b2DestroyTreeProxy(tree,node);
                leaves.clear();return 0;
            default:break;
        }
        auto token=r.word();
        if(!token||!r.good)return malformed;
        auto match=leaves.find(token);
        if(op==Op::TreeInsert){
            b2AABB box{r.point(),r.point()};
            auto categories=r.wide();
            if(!r.done())return malformed;
            if(match!=leaves.end()||!b2IsValidAABB(box))return invalid;
            if(leaves.size()>=1048576)return capacity;
            leaves.emplace(token,b2CreateTreeProxy(tree,box,categories,token));return 0;
        }
        if(match==leaves.end())return stale;
        auto node=match->second;
        if(op==Op::TreeDelete){
            if(!r.done())return malformed;
            b2DestroyTreeProxy(tree,node);
            leaves.erase(match);return 0;
        }
        if(op==Op::TreeMove){
            b2AABB box{r.point(),r.point()};
            if(!r.done())return malformed;
            if(!b2IsValidAABB(box))return invalid;
            b2DynamicTree_MoveProxy(tree,node,box);return 0;
        }
        if(op==Op::TreeFilter){
            auto bits=r.wide();
            if(!r.done())return malformed;
            b2DynamicTree_SetCategoryBits(tree,node,bits);return 0;
        }
        return unsupported;
    }
};

class SpatialIndexes {
    std::map<unsigned,SpatialIndex> trees;
public:
    int run(Op op,Input& r,Output& w){
        auto key=r.word();
        if(!r.good||!key||key>65536)return invalid;
        if(op==Op::TreeOpen){
            if(!r.done())return malformed;
            if(trees.contains(key))return invalid;
            trees.try_emplace(key);return 0;
        }
        auto i=trees.find(key);
        if(i==trees.end())return stale;
        if(op==Op::TreeClose){
            if(!r.done())return malformed;
            trees.erase(i);return 0;
        }
        return i->second.run(op,r,w);
    }
};
