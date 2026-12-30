import type {ProBanner} from './banner-pro';
import {PLACEMENTS,campaignIndicators} from './banner-pro';
export type BannerStats={label?:string;impressions:number;clicks:number;sessions:number;contracted?:number;pageviews?:number|null};
export type BannerReport={source?:string;banner:ProBanner;from:string;to:string;scope:string;members:{id:string;name:string;type:string}[];totals:BannerStats;indicators:ReturnType<typeof campaignIndicators>;warnings:string[];byDevice:BannerStats[];byPlacement:BannerStats[];daily:BannerStats[];monthly:BannerStats[];site:{pageviews:number;sessions:number}|null;logoUrl:string;generatedAt:string;device:string;placement:string};
const number=(n:number,digits=0)=>n.toLocaleString('pt-BR',{maximumFractionDigits:digits,minimumFractionDigits:digits});
export const reportNumber=(n:number|null|undefined,digits=0)=>n==null?'Indisponível':number(n,digits);
export const reportMeasured=(r:BannerReport)=>r.members.every(b=>b.type==='image');
export function reportMetrics(r:BannerReport){const measured=reportMeasured(r);return [
 ['Contratado',reportNumber(r.indicators.contractedImpressions)],['Entrega',reportNumber(measured?r.indicators.impressions:null)],
 ['Cliques',reportNumber(measured?r.totals.clicks:null)],['CTR geral',measured&&r.indicators.ctr!=null?number(r.indicators.ctr,2)+'%':'Indisponível']
 ];}
export function placementLabel(code:string){return PLACEMENTS.find(p=>p.code===code)?.label||code;}
export function reportPeriod(r:BannerReport){return reportDate(r.from)+' a '+reportDate(new Date(Date.parse(r.to)-1).toISOString());}
export function reportDelivery(r:BannerReport){const target=r.indicators.contractedImpressions,delivered=reportMeasured(r)?r.indicators.impressions:null;const valid=target!=null&&target>0&&delivered!=null;return {target,delivered,fulfilled:valid?Math.min(target,delivered):null,pending:valid?Math.max(0,target-delivered):null,excess:valid?Math.max(0,delivered-target):null,percent:valid?delivered/target*100:null};}
export function deliveryLabels(r:BannerReport){const d=reportDelivery(r);return [
 ['Contratado',reportNumber(d.target)],['Entregue',reportNumber(d.delivered)],...(d.excess?[["Excedente",'+'+number(d.excess)]]:[['Saldo pendente',reportNumber(d.pending)]]),['Percentual entregue',d.percent==null?'Indisponível':number(d.percent,2)+'%']
 ];}
export function deliveryFraction(r:BannerReport){const d=reportDelivery(r);return d.target&&d.delivered!=null?Math.min(d.target,d.delivered)/Math.max(d.target,d.delivered):0;}
export const reportSeries=[{key:'contracted',label:'Contratado',color:'#3498db'},{key:'impressions',label:'Entregue',color:'#25ae80'},{key:'clicks',label:'Cliques',color:'#f39c45'}] as const;
export function piePath(fraction:number,radius=50){const n=Math.max(2,Math.ceil(fraction*100)),points=Array.from({length:n+1},(_,i)=>{const angle=-Math.PI/2+fraction*Math.PI*2*i/n;return `${(Math.cos(angle)*radius).toFixed(4)} ${(Math.sin(angle)*radius).toFixed(4)}`;});return 'M 0 0 L '+points.join(' L ')+' Z';}
export function reportTable(r:BannerReport){const rows=r.byPlacement.map(row=>[r.scope==='campaign'?(r.banner.campaignName||r.banner.name):r.banner.name,placementLabel(row.label||''),reportNumber(row.sessions),reportNumber(row.pageviews),reportNumber(row.impressions),reportNumber(row.clicks),row.impressions>0?number(row.clicks/row.impressions*100,2)+'%':'Indisponível']);return [...rows,['Total consolidado','Todos os locais selecionados',reportNumber(r.totals.sessions),reportNumber(r.totals.pageviews),reportNumber(r.totals.impressions),reportNumber(r.totals.clicks),r.indicators.ctr==null?'Indisponível':number(r.indicators.ctr,2)+'%']];}
export const reportTableHeaders=['Banner','Local','Sessões','Visualizações','Impressões','Cliques','CTR'];
export const pageviewNote='Visualizações do banner: carregamentos reais registrados individualmente. Datas anteriores sem coleta permanecem indisponíveis; não são substituídas por impressões ou tráfego geral.';
export function reportFilename(r:BannerReport){const clean=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,80);return `Relatorio_Jornal_Balcao_${r.banner.pi?'PI_'+clean(r.banner.pi):clean(r.banner.name)}.pdf`;}
export function reportDate(s:string){return s?new Date(s).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'';}
export function reportIdentity(r:BannerReport){const b=r.banner;return [
 ['Banner: '+b.name,b.pi?'PI '+b.pi:'',b.campaignName?'Campanha: '+b.campaignName:''].filter(Boolean).join(' | '),
 [b.advertiser?'Anunciante: '+b.advertiser:'',b.agency?'Agência: '+b.agency:''].filter(Boolean).join(' | '),
 'Local: '+(r.placement?placementLabel(r.placement):b.placements.map(placementLabel).join(', ')),
 b.startAt?'Período de veiculação: '+reportDate(b.startAt)+(b.endAt?' a '+reportDate(b.endAt):''):''
 ].filter(Boolean);}
