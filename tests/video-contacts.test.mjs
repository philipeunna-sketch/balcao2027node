import test from "node:test";
import assert from "node:assert/strict";
import {emptyVideoContacts,normalizeVideoContacts,videoContactAttributes,readVideoContacts,videoContactLinks,maskVideoPhone} from "../lib/video-contacts.ts";
test("BR number mask normalizes a phone and WhatsApp with DDD and optional country code",()=>{
 assert.equal(maskVideoPhone("+55 (31) 99999-1234"),"(31) 99999-1234");
 assert.equal(maskVideoPhone("3133309600"),"(31) 3330-9600");
 assert.equal(maskVideoPhone("55999991234"),"(55) 99999-1234");
 const contacts=normalizeVideoContacts({phone:"(31) 3330-9600",whatsapp:"+55 31 99999-1234",website:"exemplo.com.br",facebook:"https://facebook.com/empresa",instagram:"https://instagram.com/empresa",telegram:"https://t.me/empresa"});
 assert.equal(contacts.phone,"3133309600");assert.equal(contacts.whatsapp,"31999991234");
 assert.deepEqual(readVideoContacts(videoContactAttributes(contacts)),contacts);
 const links=videoContactLinks(videoContactAttributes(contacts));
 assert.equal(links.find(x=>x.field==="whatsapp").href,"https://wa.me/5531999991234");
 assert.equal(links.find(x=>x.field==="whatsapp").label,"WhatsApp");
 assert.equal(links.find(x=>x.field==="phone").href,"tel:+553133309600");
 assert.equal(links.find(x=>x.field==="website").href,"https://exemplo.com.br/");
 assert.equal(videoContactLinks(videoContactAttributes(emptyVideoContacts())).length,0);
});
test("unsafe links, invalid phone and impersonated social domains are rejected",()=>{
 for(const raw of [{whatsapp:"123"},{phone:"hello31999991234"},{instagram:"https://instagram.com.evil.test/x"},{facebook:"javascript:alert(1)"},{telegram:"https://evil.test/t.me"},{website:"https://user:pass@a.com"}])assert.throws(()=>normalizeVideoContacts(raw));
 assert.deepEqual(videoContactAttributes(undefined),{});
 assert.equal(videoContactLinks({videoContactWhatsapp:"oops",videoContactTelegram:"javascript:alert(1)"}).length,0);
});
