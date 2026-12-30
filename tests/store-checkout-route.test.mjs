import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const src=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('direct canonical plan paths preserve selected plan from page to protected checkout and registration',()=>{
 const plan=src('../app/lojista/contratar/[plan]/page.tsx'),chooser=src('../app/lojista/contratar/page.tsx'),login=src('../app/lojista/login/page.tsx'),reg=src('../app/cadastro/page.tsx');
 assert.match(plan,/const \{plan\}=await params/);assert.match(plan,/getCustomerBySessionToken/);assert.match(plan,/\/lojista\/contratar\/\$\{code\}/);assert.match(plan,/virtualStorePlans\[code\]/);
 for(const code of ['store-free','store-pro','store-unlimited'])assert.match(chooser,new RegExp('/lojista/contratar/'+code));
 assert.match(login,/returnTo/);assert.match(reg,/contratar\(\?:/);
});
