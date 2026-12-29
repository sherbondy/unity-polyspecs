// PxContactModifyCallback runs on the dispatcher's calling thread. Send
// solver data by value to a single, scoped JS call. No Px pointer, VM view
// or listener survives the call. A large island may span several batches,
// but a shape pair and all its contact points always travel together.
struct Modifier final : PxContactModifyCallback, PxCCDContactModifyCallback {
    static constexpr size_t header=3, pairSize=33, pointSize=15, capacity=16384;
    const ContactSink* sink=nullptr;
    bool failed=false;
    std::vector<std::uint8_t> buffer;
    static size_t words(const PxContactModifyPair& p) {
        return pairSize+pointSize*p.contacts.size();
    }
    static void send(Writer& w,const PxContactModifyPair& p) {
        const auto& c=p.contacts;
        w.number(float(key(p.shape[0]->userData)));w.number(float(key(p.shape[1]->userData)));
        w.number(float(c.size()));
        w.pose(p.transform[0]);w.pose(p.transform[1]);
        for(int i=0;i<2;++i){
            const auto* b=p.actor[i]->is<PxRigidBody>();
            w.vector(b?b->getLinearVelocity():PxVec3(0));
            w.vector(b?b->getAngularVelocity():PxVec3(0));
        }
        w.number(c.getInvMassScale0());w.number(c.getInvInertiaScale0());
        w.number(c.getInvMassScale1());w.number(c.getInvInertiaScale1());
        for(PxU32 i=0;i<c.size();++i){
            w.vector(c.getPoint(i));w.vector(c.getNormal(i));w.number(c.getSeparation(i));
            w.vector(c.getTargetVelocity(i));w.number(c.getMaxImpulse(i));w.number(c.getRestitution(i));
            w.number(c.getStaticFriction(i));w.number(c.getDynamicFriction(i));
            w.number(Listener::triangle(p.shape[1],c.getInternalFaceIndex1(i)));
        }
    }
    static void receive(Reader& r,PxContactModifyPair& p,bool apply) {
        auto& c=p.contacts;
        // Never trust a callback to determine native counts or addresses.
        require(r.id()==key(p.shape[0]->userData)&&r.id()==key(p.shape[1]->userData));
        require(r.index()==c.size());
        require(r.data.size()>=(pairSize-3)*4);
        r.data=r.data.subspan(26*4);
        const float massA=r.number(0),inertiaA=r.number(0),massB=r.number(0),inertiaB=r.number(0);
        if(apply){
            if(massA!=c.getInvMassScale0())c.setInvMassScale0(massA);
            if(massB!=c.getInvMassScale1())c.setInvMassScale1(massB);
            if(inertiaA!=c.getInvInertiaScale0())c.setInvInertiaScale0(inertiaA);
            if(inertiaB!=c.getInvInertiaScale1())c.setInvInertiaScale1(inertiaB);
        }
        for(PxU32 i=0;i<c.size();++i){
            const PxVec3 point=r.vector(),normal=r.vector(-1.001f,1.001f);
            const float distance=r.number();
            const auto target=r.vector();
            const float impulse=r.number(0,PX_MAX_F32),bounce=r.number(0,1);
            const float stat=r.number(0,1e5f),dynamic=r.number(0,1e5f);
            r.number(); // Read-only triangle ID.
            require(PxAbs(normal.magnitudeSquared()-1.f)<.002f);
            if(!apply)continue;
            if(point!=c.getPoint(i))c.setPoint(i,point);
            if(normal!=c.getNormal(i))c.setNormal(i,normal.getNormalized());
            if(distance!=c.getSeparation(i))c.setSeparation(i,distance);
            if(target!=c.getTargetVelocity(i))c.setTargetVelocity(i,target);
            if(impulse!=c.getMaxImpulse(i))c.setMaxImpulse(i,impulse);
            if(bounce!=c.getRestitution(i))c.setRestitution(i,bounce);
            if(stat!=c.getStaticFriction(i))c.setStaticFriction(i,stat);
            if(dynamic!=c.getDynamicFriction(i))c.setDynamicFriction(i,dynamic);
        }
    }
    void visit(PxContactModifyPair* pairs,PxU32 count,bool ccd) noexcept {
        if(!sink||failed||!count)return;
        try{
            for(PxU32 start=0;start<count;){
                size_t size=header;
                PxU32 end=start;
                while(end<count&&size+words(pairs[end])<=capacity)
                    size+=words(pairs[end++]);
                require(end>start,Limit);
                buffer.resize(size*4);
                Writer w{buffer};
                w.number(float(size));w.number(float(end-start));w.number(ccd?1.f:0.f);
                for(PxU32 i=start;i<end;++i)send(w,pairs[i]);
                require(w.data.empty());
                const auto status=sink->invoke(sink->context,buffer);
                require(status==0||status==1);
                // Validate the entire packet first. An exception or a bad
                // edit must not leave a half-modified contact manifold.
                if(status==1)for(bool apply:{false,true}){
                    Reader r{buffer};
                    require(r.index()==size&&r.index()==end-start&&r.index()==PxU32(ccd));
                    for(PxU32 i=start;i<end;++i)receive(r,pairs[i],apply);
                    r.end();
                }
                start=end;
            }
        }catch(...){failed=true;}
    }
    void onContactModify(PxContactModifyPair* const pairs,PxU32 count) override {visit(pairs,count,false);}
    void onCCDContactModify(PxContactModifyPair* const pairs,PxU32 count) override {visit(pairs,count,true);}
};
