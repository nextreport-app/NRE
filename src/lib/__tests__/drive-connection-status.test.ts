import { expect, it } from 'vitest';
import { driveConnectionStatus } from '../drive-connection-status';
const shared = {googleRefreshToken:'private-shared-token',googleConnectedEmail:'agency@example.test'};
it('uses a shared grant by default and exposes only safe metadata',()=>{
 const status=driveConnectionStatus(shared,shared,false);
 expect(status).toEqual({connected:true,source:'shared',email:'agency@example.test',sharedAvailable:true,sharedEmail:'agency@example.test'});
 expect(JSON.stringify(status)).not.toContain('private-shared-token');
});
it('preserves a separate client identity and does not silently fall back from a disconnected override',()=>{
 expect(driveConnectionStatus(shared,{googleRefreshToken:'client-token',googleConnectedEmail:'client@example.test'},true))
  .toMatchObject({connected:true,source:'client',email:'client@example.test'});
 expect(driveConnectionStatus(shared,{googleRefreshToken:null},true))
  .toMatchObject({connected:false,source:'client',sharedAvailable:true});
});
