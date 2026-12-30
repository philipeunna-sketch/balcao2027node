import {notFound} from "next/navigation";
import RetailerPage,{retailerViews,type RetailerView} from "../retailer-page";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{section:string}>}){const {section}=await params;if(!retailerViews.includes(section as RetailerView))notFound();return <RetailerPage view={section as RetailerView}/>;}
