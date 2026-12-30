import {adjustmentDaily} from '../lib/banner-adjustment.ts';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';import {PDFDocument} from 'pdf-lib';
import {campaignIndicators} from '../lib/banner-pro.ts';
function compile(file,replacements){let s=fs.readFileSync(new URL(file,import.meta.url),'utf8');for(const [a,b]of Object.entries(replacements))s=s.replaceAll(`'${a}'`,JSON.stringify(b));return 'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64');}
const helpers=new URL('../lib/banner-pro.ts',import.meta.url).href;
const reportUrl=compile('../lib/banner-report.ts',{'./banner-pro':helpers});
const {createBannerReportPdf}=await import(compile('../lib/banner-report-pdf.ts',{'pdf-lib':import.meta.resolve('pdf-lib'),'./banner-report':reportUrl,'./banner-pro':helpers}));
const {reportMetrics,reportFilename,reportIdentity,reportDate,reportDelivery,reportTable}=await import(reportUrl);
const banner={id:'qa-only-banner',pi:'29444',name:'Banner CEMIG',campaignName:'CAMPANHA DE SEGURANÇA - TEMA PRESTAÇÃO DE SERVIÇO',theme:'Prestação de serviço',agency:'PERFIL252',advertiser:'Companhia Energética de Minas Gerais — CEMIG',startAt:'2026-10-12T21:35:00.000Z',endAt:'2026-10-29T02:50:00.000Z',type:'image',placements:['HOME_TOP'],contractedImpressions:164286,contractValue:1000,contractedCpm:6.09};
const report={banner,from:banner.startAt,to:banner.endAt,generatedAt:'2026-11-08T22:00:00Z',scope:'banner',members:[banner],totals:{impressions:210344,clicks:44,sessions:1},indicators:campaignIndicators(banner,210344,44),warnings:[],byDevice:[],byPlacement:[],daily:adjustmentDaily({...banner,startAt:'2026-10-12T21:35:00.000Z',endAt:'2026-10-29T02:50:00.000Z',administrativeImpressions:210344,administrativeClicks:44}),source:'Atualização administrativa — Distribuição estimada',monthly:[],site:null,device:'',placement:'',logoUrl:'/logo-balcao.jpg'};
test('PDF uses identical report values, official logo, A4 landscape and safe filename',async()=>{
 const metrics=reportMetrics(report);assert.equal(metrics.length,4);assert.deepEqual(metrics.map(m=>m[0]),['Contratado','Entrega','Cliques','CTR geral']);assert.equal(metrics[1][1],'210.344');assert.equal(metrics[3][1],'0,02%');
 assert.equal(reportFilename(report),'Relatorio_Jornal_Balcao_PI_29444.pdf');assert.equal(reportDate(banner.startAt),'12/10/2026');
 const minimal=reportIdentity({...report,banner:{...banner,agency:'',advertiser:''}});assert.ok(!minimal.join(' ').includes('Agência:'));assert.ok(!minimal.join(' ').includes('Não informado'));
 const d=reportDelivery(report);assert.equal(d.fulfilled,164286);assert.equal(d.pending,0);assert.equal(d.excess,46058);assert.ok(d.percent>100);
 const below=reportDelivery({...report,indicators:campaignIndicators({contractedImpressions:20000},16956,2)});assert.equal(below.pending,3044);assert.equal(below.percent,84.78);
 assert.equal(reportDelivery({...report,indicators:campaignIndicators({contractedImpressions:0},0,0)}).percent,null);
 assert.equal(reportTable(report).at(-1)[2],'1');assert.equal(reportTable(report).at(-1)[3],'Indisponível');
 const bytes=await createBannerReportPdf(report,fs.readFileSync(new URL('../public/logo-balcao.jpg',import.meta.url)));
 const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);assert.ok(Math.abs(pdf.getPage(0).getWidth()-841.89)<.01);assert.ok(Math.abs(pdf.getPage(0).getHeight()-595.28)<.01);
 fs.mkdirSync(new URL('../work/',import.meta.url),{recursive:true});fs.writeFileSync(new URL('../work/banner-report-qa.pdf',import.meta.url),bytes);
 const partial=await createBannerReportPdf({...report,indicators:campaignIndicators({contractedImpressions:20000},16956,2)},fs.readFileSync(new URL('../public/logo-balcao.jpg',import.meta.url)));fs.writeFileSync(new URL('../work/banner-report-partial-qa.pdf',import.meta.url),partial);
 const long=await createBannerReportPdf({...report,banner:{...banner,theme:'Descrição extensa da campanha. '.repeat(18),advertiser:'Nome muito extenso do anunciante '.repeat(7)},daily:Array.from({length:45},(_,i)=>({label:new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),sessions:i%5,impressions:i*10,clicks:i%3,pageviews:null}))},fs.readFileSync(new URL('../public/logo-balcao.jpg',import.meta.url)));
 const longPdf=await PDFDocument.load(long);assert.ok(longPdf.getPageCount()>=2);assert.ok(longPdf.getPages().every(p=>Math.abs(p.getWidth()-841.89)<.01));fs.writeFileSync(new URL('../work/banner-report-long-qa.pdf',import.meta.url),long);
});
