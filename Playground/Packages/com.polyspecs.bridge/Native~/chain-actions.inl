// Build outside the scene until all links are configured. Node indices in
    // the packet name earlier nodes. This excludes cycles and orphan links.
    std::unordered_map<PxU32,std::unique_ptr<Chain>> chains;
    Chain& chain(PxU32 root){
        const auto i=chains.find(root);require(i!=chains.end(),Missing);return *i->second;
    }
    void createChain(Reader& r){
        require(scene!=nullptr);
        const auto count=r.index(64,1),fixed=r.index(1);
        const auto pos=r.index(255,1),vel=r.index(255,1);
        const float threshold=r.number(0);
        require(actors.size()+count<=maxActors&&chains.size()<maxJoints,Limit);
        auto staging=std::make_unique<Chain>();
        auto& group=*staging;
        group.fixed=fixed!=0;
        group.rig.reset(checked(service->physics->createArticulationReducedCoordinate()));
        auto& rig=*group.rig;
        rig.setArticulationFlag(PxArticulationFlag::eFIX_BASE,group.fixed);
        rig.setArticulationFlag(PxArticulationFlag::eDRIVE_LIMITS_ARE_FORCES,true);
        rig.setSolverIterationCounts(pos,vel);
        rig.setSleepThreshold(threshold);
        group.links.reserve(count);
        std::unordered_map<PxU32,Actor> members;
        for(PxU32 i=0;i<count;++i){
            const auto id=r.id(),parent=r.index(i?i-1:0);
            require(!actors.count(id)&&!members.count(id));
            const auto transform=r.pose();
            const auto gravity=r.index(1),ccd=r.index(3);
            const auto drag=r.number(0),spinDrag=r.number(0);
            const auto speed=r.number(0,1e15f),spin=r.number(0,1e15f),penetration=r.number(0,1e15f);
            Actor a;
            a.mass=r.number(.000001f);
            a.customization=r.index(3);
            a.com=r.vector();a.inertia=r.vector(0);a.inertiaFrame=r.rotation();
            if(a.customization&2)require(a.inertia.minElement()>0);
            auto* member=checked(rig.createLink(i?group.links[parent].actor:nullptr,transform));
            member->userData=handle(id);
            member->setActorFlag(PxActorFlag::eDISABLE_GRAVITY,!gravity);
            member->setLinearDamping(drag);member->setAngularDamping(spinDrag);
            member->setMaxLinearVelocity(speed);member->setMaxAngularVelocity(spin);
            member->setMaxDepenetrationVelocity(penetration);
            if(ccd==1||ccd==2)member->setRigidBodyFlag(PxRigidBodyFlag::eENABLE_CCD,true);
            if(ccd==3)member->setRigidBodyFlag(PxRigidBodyFlag::eENABLE_SPECULATIVE_CCD,true);
            group.links.push_back(Chain::Link{id,member});
            if(i){
                auto* j=static_cast<PxArticulationJointReducedCoordinate*>(checked(member->getInboundJoint()));
                j->setParentPose(r.pose());
                j->setChildPose(r.pose());
                const ReducedJoint settings(r);
                settings.apply(*j,true);
                group.links.back().dofs=settings.dofs();
            }
            a.link=member;a.root=group.links.front().id;
            members.emplace(id,std::move(a));
        }
        r.end();
        const auto root=group.links.front().id;
        actors.reserve(actors.size()+members.size());
        chains.emplace(root,std::move(staging));
        actors.merge(members);
    }
    void attachChain(Reader& r,Writer& w){
        auto& g=chain(r.id());r.end();
        require(!g.cache&&!g.rig->getScene());
        w.room(1+3*g.links.size());
        for(auto& member:g.links)get(member.id).updateMass();
        scene->addArticulation(*g.rig);
        require(g.rig->getScene()==scene.get(),Simulation);
        g.columns=g.rig->getDofs();
        g.cache=checked(g.rig->createCache());
        g.rig->zeroCache(*g.cache);
        // PhysX may renumber siblings. Gather/scatter the DOFs in solver
        // order even if traversal order differs from Transform order.
        std::array<Chain::Link*,64> order{};
        for(auto& m:g.links){
            const auto index=m.actor->getLinkIndex();
            require(index<g.links.size()&&!order[index],Simulation);
            order[index]=&m;
        }
        PxU32 start=0;
        for(PxU32 i=0;i<g.links.size();++i){
            auto& m=*order[i];
            if(i)require(m.actor->getInboundJointDof()==m.dofs,Simulation);
            m.offset=start;start+=m.dofs;
        }
        require(start==g.columns,Simulation);
        w.number(float(start));
        for(const auto& m:g.links){
            w.number(float(m.actor->getLinkIndex()));w.number(float(m.offset));w.number(float(m.dofs));
        }
    }
    void changeDrive(Reader& r){
        auto& a=get(r.id());
        require(a.link&&a.link->getInboundJoint());
        auto& g=chain(a.root);g.ready();
        auto& joint=*static_cast<PxArticulationJointReducedCoordinate*>(a.link->getInboundJoint());
        const ReducedJoint settings(r);r.end();
        require(joint.getJointType()==settings.kind);
        for(PxU32 i=0;i<3;++i)
            require(joint.getMotion(PxArticulationAxis::Enum(i+(settings.kind==1?3:0)))==settings.drives[i].mode);
        settings.apply(joint,false);g.rig->wakeUp();
    }
    // Positions and velocities are always in reduced coordinates, in the
    // solver order reported by attachChain. Each mask is a partial update.
    // Only the detached cache is populated until the last float validates.
    void setChain(Reader& r){
        auto& g=chain(r.id());g.ready();
        const auto mask=r.index(63,1);
        auto& m=*g.cache;
        using A=PxArticulationCache;
        // PxArticulationCache::eROOT also requires the matching position
        // or velocity array. Preserve the other links on a root teleport.
        PxU32 flags=0;
        if(mask&9)flags|=A::ePOSITION;
        if(mask&18)flags|=A::eVELOCITY;
        if(mask&24)flags|=A::eROOT;
        if(mask&4)flags|=A::eFORCE;
        if(flags)g.read(flags);
        if(mask&1)for(PxU32 i=0;i<g.columns;++i)m.jointPosition[i]=r.number();
        if(mask&2)for(PxU32 i=0;i<g.columns;++i)m.jointVelocity[i]=r.number();
        if(mask&4)for(PxU32 i=0;i<g.columns;++i)m.jointForce[i]=r.number();
        if(mask&8)m.rootLinkData->transform=r.pose();
        if(mask&16){
            m.rootLinkData->worldLinVel=r.vector();
            m.rootLinkData->worldAngVel=r.vector();
        }
        const auto sleep=(mask&32)?r.index(1):0;
        r.end();
        if(flags)g.commit(flags);
        if(mask&32){
            if(sleep)g.rig->putToSleep();
            else g.wake();
        }
    }
    // Input is a net world-space wrench at the link's mass center, not a
    // velocity delta. The caller accounts for ForceMode and the time step.
    void loadLink(Reader& r){
        auto& a=get(r.id());
        require(a.link!=nullptr);
        auto& g=chain(a.root);g.ready();
        const auto f=r.vector(),t=r.vector();r.end();
        if(!f.isZero())a.link->addForce(f);
        if(!t.isZero())a.link->addTorque(t);
    }
    // Like Rigidbody velocity setters these write the selected link, even
    // on an immovable base. A later solve enforces the joint constraints.
    void linkVelocity(Reader& r){
        auto& a=get(r.id());
        require(a.link!=nullptr);
        auto& g=chain(a.root);g.ready();
        const auto kind=r.index(1);
        const auto value=r.vector();r.end();
        if(kind)a.link->setAngularVelocity(value);
        else a.link->setLinearVelocity(value);
    }
    void sampleChain(Reader& r,Writer& w){
        auto& g=chain(r.id());r.end();
        g.ready();w.room(1+23*g.links.size()+5*g.columns);
        using A=PxArticulationCache;
        g.read(A::ePOSITION|A::eVELOCITY|A::eACCELERATION|A::eFORCE);
        auto& m=*g.cache;
        w.number(g.rig->isSleeping()?1.f:0.f);
        for(const auto& member:g.links){
            const auto& b=*member.actor;
            const auto com=b.getCMassLocalPose();
            w.pose(b.getGlobalPose());
            w.vector(b.getLinearVelocity());w.vector(b.getAngularVelocity());
            w.vector(com.p);w.vector(b.getMassSpaceInertiaTensor());w.rotation(com.q);
        }
        for(auto* src:{m.jointPosition,m.jointVelocity,m.jointAcceleration,m.jointForce})
            for(PxU32 i=0;i<g.columns;++i)w.number(src[i]);
        g.read(128);
        for(PxU32 i=0;i<g.columns;++i)w.number(m.jointForce[i]);
    }
    void deriveChain(Reader& r,Writer& w){
        auto& g=chain(r.id());g.ready();
        const auto op=r.index(5);
        const PxU32 n=g.columns;
        auto& m=*g.cache;
        auto& a=*g.rig;
        a.zeroCache(m);
        if(op==3)for(PxU32 i=0;i<n;++i)m.jointAcceleration[i]=r.number();
        if(op==4)for(const auto& member:g.links){
            auto& ext=m.externalForces[member.actor->getLinkIndex()];
            ext.force=r.vector();ext.torque=r.vector();
        }
        r.end();
        const PxU32 rows=PxU32(g.links.size()-(g.fixed?1:0))*6;
        const PxU32 cols=n+(g.fixed?0:6);
        const PxU32 len=op==0?rows*cols:op==5?n*n:n;
        w.room((op==0?2:0)+len);
        if(op==0){w.number(float(rows));w.number(float(cols));}
        if(!len)return;
        a.commonInit();
        auto* src=m.jointForce;
        switch(op){
            case 0:{
                PxU32 actualRows=0,actualCols=0;
                a.computeDenseJacobian(m,actualRows,actualCols);
                require(actualRows==rows&&actualCols==cols,Simulation);
                src=m.denseJacobian;
                break;
            }
            case 1:a.computeGeneralizedGravityForce(m);break;
            case 2:g.read(PxArticulationCache::eVELOCITY);
                   a.computeCoriolisAndCentrifugalForce(m);break;
            case 3:a.computeJointForce(m);break;
            case 4:a.computeGeneralizedExternalForce(m);break;
            case 5:a.computeGeneralizedMassMatrix(m);src=m.massMatrix;break;
        }
        for(PxU32 i=0;i<len;++i)w.number(src[i]);
    }
