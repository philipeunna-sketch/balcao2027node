import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import type {BannerReport,BannerStats} from './banner-report';
import {reportMetrics,reportIdentity,reportPeriod,reportDate,reportNumber,reportDelivery,deliveryFraction,deliveryLabels,reportSeries,piePath} from './banner-report';
export async function createBannerReportPdf(report:BannerReport,logoBytes:Uint8Array){
 const doc=await PDFDocument.create(),regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 logoBytes=new Uint8Array(logoBytes);const logo=logoBytes[0]===137?await doc.embedPng(logoBytes):await doc.embedJpg(logoBytes);
 const W=841.89,H=595.28,M=28,CW=W-2*M;
 const color=(hex:string)=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
 let page=doc.addPage([W,H]),y=0;
 const clean=(value:unknown)=>Array.from(String(value??'').replace(/[\r\n\t]+/g,' ')).map(c=>{try{regular.encodeText(c);return c;}catch{return '?';}}).join('');
 function text(value:string,x:number,top:number,size=9,strong=false,hex='#263445'){page.drawText(clean(value),{x,y:H-top-size,size,font:strong?bold:regular,color:color(hex)});}
 function rect(x:number,top:number,w:number,h:number,hex:string){page.drawRectangle({x,y:H-top-h,width:w,height:h,color:color(hex)});}
 function line(x:number,top:number,w:number,hex='#dce2e8'){page.drawLine({start:{x,y:H-top},end:{x:x+w,y:H-top},thickness:.6,color:color(hex)});}
 function wrap(value:string,width:number,size=9){const result:string[]=[];let current='';for(const word of clean(value).split(/\s+/)){if(regular.widthOfTextAtSize(current+(current?' ':'')+word,size)<=width){current+=(current?' ':'')+word;continue;}if(current)result.push(current);current='';for(const char of word){if(regular.widthOfTextAtSize(current+char,size)>width){result.push(current);current='';}current+=char;}}if(current)result.push(current);return result;}
 function header(){text('Relatório de Desempenho de Banners',M,24,19,true);text('JORNAL BALCÃO',M,49,10,true);text('www.jornalbalcao.com.br',M,64,9);text('Período: '+reportPeriod(report),M,79,9);const size=logo.scale(Math.min(150/logo.width,50/logo.height));page.drawImage(logo,{x:W-M-size.width,y:H-29-size.height,width:size.width,height:size.height});line(M,99,CW,'#d91926');y=109;}
 function next(){page=doc.addPage([W,H]);header();}
 function room(h:number){if(y+h>H-50)next();}
 function paragraph(value:string,size=9){for(const l of wrap(value,CW-16,size)){room(size+4);text(l,M+8,y,size);y+=size+4;}}
 header();for(const value of reportIdentity(report))paragraph(value,8);y+=8;
 room(57);reportMetrics(report).forEach(([label,value],i)=>{const w=(CW-24)/4,x=M+i*(w+8);rect(x,y,w,49,'#f3f5f7');text(label.toLocaleUpperCase('pt-BR'),x+10,y+7,8);text(value,x+10,y+21,Math.min(20,(w-20)/Math.max(bold.widthOfTextAtSize(value,1),1)),true);});y+=59;
 function charts(rows:BannerStats[]){
  room(235);const top=y,left=M+34,plotWidth=450,plotHeight=125,base=top+153;
  text('Desempenho no Período',M+155,top,11,true);
  const maximum=Math.max(1,...rows.flatMap(r=>reportSeries.map(s=>r[s.key]??0))),scale=Math.ceil(maximum/4)*4;
  for(let tick=0;tick<=4;tick++){const v=scale*tick/4,t=base-v/scale*plotHeight;line(left,t,plotWidth);text(reportNumber(v),M,t-5,7);}
  const step=plotWidth/Math.max(1,rows.length),barWidth=Math.min(9,step/4);
  rows.forEach((r,index)=>{const x=left+step*index+step/2;reportSeries.forEach((series,j)=>{const v=r[series.key];if(v!=null&&v>0)rect(x+(j-1.5)*barWidth,base-v/scale*plotHeight,barWidth-1,v/scale*plotHeight,series.color);});const label=(r.label||'').slice(5).split('-').reverse().join('/');text(label,x-10,base+5,6.5);});
  if(!rows.length)text('Sem eventos no período selecionado.',left+80,top+85,10);
  reportSeries.forEach((s,i)=>{rect(left+i*145,base+25,10,7,s.color);text(s.label,left+14+i*145,base+22,7);});
  const right=M+535,cx=right+105,cy=top+67,radius=43,d=reportDelivery(report);
  text('Contratado x Entregue',right+35,top,11,true);
  if(d.pending!=null&&d.fulfilled!=null&&d.target){page.drawCircle({x:cx,y:H-cy,size:radius,color:color('#f39c45')});if(deliveryFraction(report)===1)page.drawCircle({x:cx,y:H-cy,size:radius,color:color('#25ae80')});else if(d.fulfilled>0)page.drawSvgPath(piePath(deliveryFraction(report),radius),{x:cx,y:H-cy,color:color('#25ae80')});}
  else{page.drawCircle({x:cx,y:H-cy,size:radius,color:color('#e3e7eb')});text('Sem meta válida',cx-34,cy-4,8);}
  page.drawCircle({x:cx,y:H-cy,size:26,color:color('#ffffff')});
  rect(right+15,top+118,8,6,'#25ae80');text('Meta atendida',right+28,top+115,7);rect(right+115,top+118,8,6,'#f39c45');text(d.excess?'Excedente':'Pendente',right+128,top+115,7);
  deliveryLabels(report).forEach(([label,value],i)=>text(label+': '+value,right,top+134+i*13,8));
  if(d.target==null||d.target<=0)text('Quantidade contratada não informada',right,top+202,7);
  y=top+230;
 }
 const days=report.daily;charts(days.slice(0,21));
 paragraph(report.source||'Mensuração real; contratado distribuído como planejamento diário.',8);
 if(days.length>21){for(let i=21;i<days.length;i+=21){next();text('Evolução diária — continuação',M,y,10,true);y+=20;charts(days.slice(i,i+21));}}
 const pages=doc.getPages();for(let i=0;i<pages.length;i++){page=pages[i];line(M,H-35,CW);text('Jornal Balcão — www.jornalbalcao.com.br — Emissão: '+reportDate(report.generatedAt),M,H-25,7);text(`${i+1}/${pages.length}`,W-M-25,H-25,7);}
 doc.setTitle('Relatório de Desempenho de Banners — Jornal Balcão');doc.setAuthor('Jornal Balcão');doc.setCreationDate(new Date(report.generatedAt));return doc.save();
}
