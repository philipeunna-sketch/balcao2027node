/* eslint-disable @next/next/no-img-element */
import type {SearchPreview} from "../../lib/public-search-client";
export default function DemoSearchCard({item,variant="grid"}:{item:SearchPreview;variant?:"grid"|"list"}){
 if(item.kind!=="demo"||!item.url?.startsWith("/shop/"))return null;
 const label="Demonstração"+(item.merchant?" · "+item.merchant:"");
 const content=<><small>{label}</small><strong>{item.title}</strong><b>Exemplo demonstrativo</b><em>Ver demonstração ›</em></>;
 if(variant==="list")return <a className="global-search-card" href={item.url}><img src={item.image} alt="" width={220} height={150} loading="lazy" referrerPolicy="no-referrer"/><span>{content}</span></a>;
 return <a className="listing-card" href={item.url}><div className="image-wrap"><img src={item.image} alt="" width={400} height={282} loading="lazy" referrerPolicy="no-referrer"/></div><div className="card-copy"><span className="eyebrow">{label}</span><h3>{item.title}</h3><div className="price-row"><strong>Exemplo demonstrativo</strong></div><small>Ver demonstração ›</small></div></a>;
}
