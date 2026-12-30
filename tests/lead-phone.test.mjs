import test from 'node:test';
import assert from 'node:assert/strict';
import {formatLeadPhone,leadWhatsappUrl} from '../lib/lead-phone.ts';
test('lead WhatsApp shows DDD and mobile or landline masks, validates links',()=>{
 assert.equal(formatLeadPhone(''),'');assert.equal(formatLeadPhone('3'),'(3');assert.equal(formatLeadPhone('319'),'(31) 9');
 assert.equal(formatLeadPhone('3133334444'),'(31) 3333-4444');assert.equal(formatLeadPhone('31999998888'),'(31) 99999-8888');
 assert.equal(formatLeadPhone('+55 31 99999-8888'),'+55 (31) 99999-8888');assert.equal(formatLeadPhone('5531999998888'),'+55 (31) 99999-8888');
 assert.equal(leadWhatsappUrl('(31) 99999-8888'),'https://wa.me/5531999998888');assert.equal(leadWhatsappUrl('5531999998888'),'https://wa.me/5531999998888');assert.equal(leadWhatsappUrl('31231131313131'),null);
});
