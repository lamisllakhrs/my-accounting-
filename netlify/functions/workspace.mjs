import { getDeployStore, getStore } from '@netlify/blobs';
import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { createWorkspaceHandler } from '../../hosting/cloud-workspace.mjs';

export const config = {
    path: ['/api/money/user', '/api/money/observer', '/api/money/receipt'],
};

export default createWorkspaceHandler({
    getUser: () => getUser(),
    verifyRequestOrigin,
    createStore: context => {
        const options = { name: 'money-map-accounts-v1', consistency: 'strong' };
        if (context.deploy?.context === 'production') return getStore(options);
        return getDeployStore(options);
    },
});
