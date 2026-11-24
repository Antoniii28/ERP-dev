// Each browser project gets its own private API/database and rate-limit state.
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const cli=join(dirname(require.resolve('@playwright/test/package.json')),'cli.js');
for(const project of ['desktop','mobile-web']){
 console.warn('E2E isolated project: '+project);
 const result=spawnSync(process.execPath,[cli,'test','--project='+project,...process.argv.slice(2)],{stdio:'inherit',windowsHide:true,env:process.env});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status??1);
}
