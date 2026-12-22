import test from 'node:test';
import assert from 'node:assert/strict';
import { deploymentSettings,staffPath } from '../../api/staff.mjs';

test('production adapter accepts only the approved domain, cloud store and synthetic environment',()=>{
  const env={VERCEL_ENV:'production',TMC_CLOUD_ENABLED:'true',TMC_DATA_MODE:'synthetic',
    TMC_DATABASE_URL:'postgresql://example.invalid/postgres',
    TMC_STAFF_ORIGIN:'https://tmc-official-website-preview.vercel.app',
    TMC_ALLOWED_HOSTED_DOMAINS:'ukm.edu.my', GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture'};
  assert.equal(deploymentSettings(env).syntheticOnly,true);
  for(const key of Object.keys(env)) assert.equal(deploymentSettings({...env,[key]:''}),null);
  for(const overrides of [{VERCEL_ENV:'preview'},{TMC_DATA_MODE:'real'},
    {TMC_ALLOWED_HOSTED_DOMAINS:'ukm.edu.my,siswa.ukm.edu.my'},
    {TMC_STAFF_ORIGIN:'https://staff.example.test'}]) assert.equal(deploymentSettings({...env,...overrides}),null);
});
test('only explicitly allowed staff paths are forwarded, preserving OAuth state',()=>{
  const callback='/auth/google/callback?state=a%2Bb&code=example';
  assert.equal(staffPath(callback),callback);
  assert.equal(staffPath('/api/staff?__page=auth/google/callback&state=a%2Bb&code=example'),callback);
  assert.equal(staffPath('/api/staff?__page=dashboard/staff.css'),'/dashboard/staff.css');
  assert.equal(staffPath('/dashboard?__page=auth/logout'),'/dashboard');
  for(const path of ['/api/staff','//other.test','/private','/api/staff?__page=dashboard/../server.mjs',
    '/api/staff?__page=auth/logout&__page=dashboard']) assert.equal(staffPath(path),undefined);
});
