import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const read=(path)=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
test('retailer has dedicated login, customer auth and safely constrained return',()=>{
  const login=read('app/lojista/login/page.tsx');const page=read('app/lojista/retailer-page.tsx');
  assert.match(login,/Acesso lojista/);assert.match(login,/\/api\/customer\/login/);assert.match(login,/url\.origin===location\.origin/);assert.match(login,/url\.pathname\.startsWith\("\/lojista\/"\)/);assert.match(page,/getCustomerBySessionToken/);assert.match(page,/getVirtualStoreByUser\(customer.id\)/);assert.match(page,/!store\.planCurrent&&view!=="faturas"/);
});
test('retailer metrics separate views, sessions, proposals, click events and ownership',()=>{
  const metrics=read('db/store-metrics.ts');assert.match(metrics,/count\(DISTINCT p\.session_id\)/);assert.match(metrics,/portal_listing_proposals/);assert.match(metrics,/event_type='purchase_click'/);assert.match(metrics,/event_type='whatsapp_click'/);assert.match(metrics,/WHERE s.id=\? AND s.user_id=\?/);assert.match(metrics,/bind\(storeId,userId\)/);
});
test('store click instrumentation requires consent and idempotent real listing event',()=>{
  const client=read('app/lojista/store-outbound-link.tsx');const api=read('app/api/store-events/route.ts');assert.match(client,/analytics!==true/);assert.match(client,/eventId:crypto.randomUUID\(\)/);assert.match(api,/body.consent!==true/);assert.match(api,/getVirtualStoreById/);assert.match(api,/getStoreListing/);assert.match(api,/store.isDemo/);assert.match(api,/INSERT OR IGNORE/);assert.match(api,/customer\?\.id===store.userId/);
  assert.match(api,/!origin\|\|\(origin!==new URL\(request.url\).origin&&origin!==SITE_URL\)/);assert.match(api,/size>4096/);assert.match(api,/reader.cancel\(\)/);assert.match(api,/4\[0-9a-f\]\{3\}-\[89ab\]/);
});
test('store contact actions use the authorized portal chat and proposals with canonical keys',()=>{
  assert.match(read('app/lojista/store-contact-actions.tsx'),/\/api\/chat\/conversations/);assert.match(read('app/lojista/store-contact-actions.tsx'),/action:"proposal"/);assert.match(read('db/contact-chat.ts'),/storeKey=listingId.match/);assert.match(read('db/contact-chat.ts'),/ownerUserId:store.userId/);assert.match(read('db/contact-chat.ts'),/COALESCE\(l.slug,sl.slug\)/);
});
