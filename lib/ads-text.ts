// IAB ads.txt 1.1 syntax validation for the public plain-text file. It does not
// verify that a listed seller account is genuinely authorized to sell inventory.
const domain=/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z][a-z0-9-]{0,61}[a-z0-9]|[a-z])$/i;
const isDomain=(value:string)=>domain.test(value)&&!/^[\d.]+$/.test(value);
const opaqueId=/^[^,\s#<>]{1,256}$/u;
export function validateAdsTxt(input:unknown,strict=true):{content:string;warnings:string[]} {
  if(typeof input!=="string"||new TextEncoder().encode(input).length>128_000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f<>\u2028\u2029]/.test(input))throw new Error("Conteúdo ads.txt inválido ou superior a 128 KB.");
  const content=input.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  const warnings:string[]=[];
  const seen=new Set<string>(),managerCountries=new Set<string>();let ownerCount=0;
  for(const [index,raw] of content.split("\n").entries()){
    const line=raw.replace(/#.*/,"").trim();
    if(!line)continue;
    const invalid=()=>new Error(`Linha ${index+1}: formato ads.txt inválido. Use domínio, identificador da conta, DIRECT ou RESELLER e certificação opcional.`);
    try {
    const directive=line.match(/^([a-z][a-z0-9_-]*)\s*=\s*(.*)$/i);
    if(directive){
      const key=directive[1].toUpperCase(),value=directive[2].trim();
      if(key==="CONTACT"){if(!value||value.length>256)throw invalid();}
      else if(["SUBDOMAIN","OWNERDOMAIN","INVENTORYPARTNERDOMAIN"].includes(key)){
        if(!isDomain(value))throw invalid();
        if(key==="OWNERDOMAIN"&&++ownerCount>1)warnings.push(`Linha ${index+1}: apenas a primeira diretiva OWNERDOMAIN é considerada.`);
      }else if(key==="MANAGERDOMAIN"){
        const parts=value.split(",").map(part=>part.trim());
        if(parts.length>2||!isDomain(parts[0])||(parts.length===2&&!/^[A-Z]{2}$/i.test(parts[1])))throw invalid();
        const country=(parts[1]||"GLOBAL").toUpperCase();
        if(managerCountries.has(country))warnings.push(`Linha ${index+1}: MANAGERDOMAIN repetido para a mesma região.`);
        managerCountries.add(country);
      }else throw invalid();
    }else{
      const parts=line.split(",").map(part=>part.trim());
      if((parts.length!==3&&parts.length!==4)||!isDomain(parts[0])||!opaqueId.test(parts[1])||!/^(?:DIRECT|RESELLER)$/i.test(parts[2])||(parts.length===4&&!opaqueId.test(parts[3])))throw invalid();
    }
    }catch(error){if(strict)throw error;warnings.push(error instanceof Error?error.message:`Linha ${index+1}: formato ads.txt inválido.`);}
    const canonical=line.toLowerCase().replace(/\s*([,=])\s*/g,"$1");
    if(seen.has(canonical))warnings.push(`Linha ${index+1}: duplicada.`);
    seen.add(canonical);
  }
  return {content,warnings};
}
