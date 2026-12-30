'use client';
import {useEffect} from 'react';
import {PortalHeader,PortalFooter} from '../../shared';
import './store-checkout.css';
export default function ChooseStorePlan(){
 useEffect(()=>{const plan=new URLSearchParams(location.search).get('plano');if(plan==='store-free'||plan==='store-pro'||plan==='store-unlimited')location.replace(`/lojista/contratar/${plan}`)},[]);
 return <main><PortalHeader/><section className="shop-checkout"><h1>Escolha o plano da sua loja</h1><div className="shop-checkout-grid"><article className="shop-checkout-card"><h2>Loja Essencial</h2><p>50 anúncios • Grátis</p><a className="primary-button" href="/lojista/contratar/store-free">Contratar</a></article><article className="shop-checkout-card"><h2>Loja Profissional</h2><p>200 anúncios • R$ 99/mês</p><a className="primary-button" href="/lojista/contratar/store-pro">Contratar</a></article><article className="shop-checkout-card"><h2>Loja Ilimitada</h2><p>Anúncios ilimitados • R$ 249/mês</p><a className="primary-button" href="/lojista/contratar/store-unlimited">Contratar</a></article></div><a href="/lojas-virtuais">Ver planos e lojas</a></section><PortalFooter/></main>;
}
