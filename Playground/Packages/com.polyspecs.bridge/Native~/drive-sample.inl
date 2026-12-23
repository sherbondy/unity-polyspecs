// PolySpecs extension for the pinned PhysX 4.1.2 CPU solver.
// Read the last solved motor impulses in depth-first constraint order.
// Limit, friction and external impulses are not part of driveForce.
// The private bit uses only the existing cache, without changing its ABI.
if(PxU8(flag)&128u){
    const PxU32 dofs=getDofs();
    for(PxU32 i=0;i<dofs;++i)cache.jointForce[i]=0.f;
    const auto& data=mArticulationData;
    const auto& constraints=data.mInternalConstraints;
    if(constraints.size()&&data.getDt()>0.f){
        ArticulationBitField pending[64];
        PxU32 top=0,slot=0;
        pending[top++]=data.mLinks[0].children;
        while(top&&slot<constraints.size()){
            ArticulationBitField& mask=pending[top-1];
            if(!mask){--top;continue;}
            const PxU32 link=ArticulationLowestSetBit(mask);
            mask&=mask-1;
            const auto& joint=mArticulationData.getJointData(link);
            for(PxU32 j=0;j<joint.dof&&slot<constraints.size();++j){
                if(joint.dofInternalConstraintMask&(1u<<j)){
                    const PxU32 index=joint.jointOffset+j;
                    const float impulse=constraints[slot++].driveForce;
                    if(index<dofs)cache.jointForce[index]=impulse/data.getDt();
                }
            }
            if(top<64&&data.mLinks[link].children)pending[top++]=data.mLinks[link].children;
        }
    }
}
