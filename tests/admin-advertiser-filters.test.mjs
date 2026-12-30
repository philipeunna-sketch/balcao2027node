import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {advertiserMetricsSql} from "../db/admin-advertiser-metrics.ts";
import {applyAdvertiserFilters,advertiserPlanOptions} from "../lib/admin-advertiser-filters.ts";

test("advertiser metrics use actual active ads, current stores and genuine unpaid invoice balances",()=>{
  const db=new DatabaseSync(":memory:");
  try{
    db.exec(`
      CREATE TABLE portal_users(id INTEGER PRIMARY KEY,plan_code TEXT);
      INSERT INTO portal_users VALUES(1,'free-10'),(2,'store-pro'),(3,'store-free'),(4,'store-unlimited');
      CREATE TABLE portal_listings(id TEXT,user_id INTEGER,status TEXT,expires_at TEXT);
      INSERT INTO portal_listings VALUES('live',1,'active','2027-01-20'),('expired',1,'active','2026-01-01'),
      ('pending',1,'pending_review',NULL),('inactive',1,'blocked',NULL),('permanent',2,'active',NULL);
      CREATE TABLE portal_virtual_stores(id TEXT,user_id INTEGER,active INTEGER,is_demo INTEGER,plan_started_at TEXT,plan_ends_at TEXT);
      INSERT INTO portal_virtual_stores VALUES('paid',2,1,0,'2026-01-01','2027-01-01'),('expired',3,1,0,NULL,'2026-01-01'),('demo',4,1,1,NULL,NULL);
      CREATE TABLE portal_store_listings(store_id TEXT,status TEXT);
      INSERT INTO portal_store_listings VALUES('paid','active'),('paid','pending_review'),('expired','active'),('demo','active');
      CREATE TABLE portal_invoices(user_id INTEGER,listing_id TEXT,amount_cents INTEGER,status TEXT);
      INSERT INTO portal_invoices VALUES(1,'unknown',0,'pending'),(1,'cancel',900,'cancelled'),(1,'settled',900,'paid'),
      (1,'already-paid',700,'pending'),(2,'actual',1200,'pending'),(2,'failed',100,'failed'),(2,'free',0,'pending');
      CREATE TABLE portal_payments(user_id INTEGER,listing_id TEXT,amount_cents INTEGER,status TEXT);
      INSERT INTO portal_payments VALUES(1,'already-paid',700,'paid'),(2,'actual',1200,'pending');
    `);
    const now="2026-12-30T12:00:00Z";
    const rows=db.prepare(advertiserMetricsSql).all(now,now,now).map(row=>({...row}));
    assert.deepEqual(rows,[
      {id:1,planCode:"free-10",regularActiveAds:1,storeActiveAds:0,outstandingInvoices:0,outstandingAmountCents:0},
      {id:2,planCode:"store-pro",regularActiveAds:1,storeActiveAds:1,outstandingInvoices:2,outstandingAmountCents:1300},
      {id:3,planCode:"store-free",regularActiveAds:0,storeActiveAds:0,outstandingInvoices:0,outstandingAmountCents:0},
      {id:4,planCode:"store-unlimited",regularActiveAds:0,storeActiveAds:0,outstandingInvoices:0,outstandingAmountCents:0},
    ]);
  }finally{db.close()}
});

test("advertiser filters combine accent-insensitive query, document, account, plan, status, financial and profile filters",()=>{
  const users=[
    {id:"1", name:"João Silva",email:"joao@example.invalid",taxId:"123.456.789-00",role:"Anunciante",status:"Ativo",accountType:"particular",planCode:"free-10",planName:"Plano Gratuito",createdAt:"2026-12-30T01:00:00Z",activeAds:1,outstandingInvoices:0,pendingFields:[]},
    {id:"2", name:"Empresa Açúcar",email:"acucar@example.invalid",taxId:"12.345.678/0001-99",role:"Anunciante",status:"Bloqueado",accountType:"empresa",planCode:"store-pro",planName:"Loja Profissional",createdAt:"2026-12-28T12:00:00Z",activeAds:3,outstandingInvoices:2,pendingFields:["Telefone"]},
    {id:"3", name:"Cadastro B",email:"cadastro@example.invalid",taxId:"IMPORTADO:99999",role:"Anunciante",status:"Ativo",accountType:"particular",planCode:"free-10",planName:"Plano Gratuito",createdAt:"2026-12-29T12:00:00Z",activeAds:0,outstandingInvoices:0,pendingFields:["CPF"]},
    {id:"4", name:"Administrador",email:"admin@example.invalid",role:"Administrador",status:"Ativo",systemAdmin:true},
  ];
  const defaults={query:"",order:"date",status:"",accountType:"",plan:"",activity:"",finance:"",pending:""};
  const ids=filters=>applyAdvertiserFilters(users,{...defaults,...filters}).map(u=>u.id);
  assert.deepEqual(ids({}),["1","3","2","4"]);
  assert.deepEqual(ids({order:"oldest"}),["2","3","1","4"]);
  assert.deepEqual(ids({query:"JOAO"}),["1"]);
  assert.deepEqual(ids({query:"12345678000199"}),["2"]);
  assert.deepEqual(ids({query:"123.456.789"}),["1"]);
  assert.deepEqual(ids({query:"99999"}),[]);
  assert.deepEqual(ids({query:"ACUCAR",accountType:"empresa",plan:"store-pro",status:"Bloqueado",activity:"active",finance:"debtors",pending:"pending"}),["2"]);
  assert.deepEqual(ids({plan:"free-10",activity:"inactive",pending:"pending"}),["3"]);
  assert.deepEqual(ids({finance:"clear",pending:"complete"}),["1"]);
  assert.deepEqual(advertiserPlanOptions(users),[{code:"free-10",name:"Plano Gratuito"},{code:"store-pro",name:"Loja Profissional"}]);
});

test("with/without real shop filters use ownership not plan and exclude administrative accounts",()=>{
 const users=[{id:"customer-1",name:"A",email:"a",role:"Anunciante",status:"Ativo",planCode:"free-10"},{id:"customer-2",name:"B",email:"b",role:"Anunciante",status:"Ativo",planCode:"store-pro"},{id:"admin-1",name:"C",email:"c",role:"Administrador",status:"Ativo",systemAdmin:true}];
 const filters={query:"",order:"name",status:"",accountType:"",plan:"",activity:"",finance:"",pending:"",realStoreOwnerIds:new Set(["1"])};
 assert.deepEqual(applyAdvertiserFilters(users,{...filters,storePresence:"with"}).map(x=>x.id),["customer-1"]);
 assert.deepEqual(applyAdvertiserFilters(users,{...filters,storePresence:"without"}).map(x=>x.id),["customer-2"]);
});
