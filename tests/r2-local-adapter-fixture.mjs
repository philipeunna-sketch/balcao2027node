import fs from 'node:fs';import ts from 'typescript';
const source=fs.readFileSync(new URL('../lib/r2-external.ts',import.meta.url),'utf8').replace("import {readPrivateSetting,writePortalSettings} from '../db/settings';",'const readPrivateSetting=async()=>"";const writePortalSettings=async()=>{};');
export const noConfigR2='data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
export function resolveR2Fixture(source){return source.replace(/from\s+["'][^"']*\/lib\/r2-external["']/g,'from '+JSON.stringify(noConfigR2));}
