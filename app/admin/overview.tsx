"use client";
/* eslint-disable @next/next/no-img-element */

import { useMemo, useState, type FormEvent } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  FolderTree,
  Image as ImageIcon,
  LayoutGrid,
  MessageCircle,
  Minus,
  MousePointerClick,
  Phone,
  Plus,
  Store,
  Trash2,
  Users,
  Video,
  Tags,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { PortalListing } from "../shared";
import { listingPath } from "../../lib/listing-url";
import PortalHealth from "./portal-health";

type Range = "7d" | "30d" | "90d";
type Task = { id: string; text: string; done: boolean };

export type OverviewAnalytics = {
  summary: { activeVisitors: number; pageviews: number; sessions: number; totalPageviews: number; totalSessions: number };
  topPages: Array<{ path: string; pageviews: number; sessions: number }>;
  listings: Array<{ id: string; slug: string; title: string; pageviews: number; sessions: number }>;
} | null;

type FinanceTotals = {pendingInvoices:number|null;pendingPayments:number|null;paidInvoices:number|null;paidPayments:number|null;listingPaymentsPending:number|null;paidBannerContracts:number|null;paidVideoContracts:number|null;pendingNewStores:number|null;pendingStoreRenewals:number|null;pendingBannerContracts:number|null;pendingVideoContracts:number|null;pendingStoreContracts:number|null;revenueCents:Record<Range,number|null>;undatedPaidInvoiceCents:number|null;undatedPaidInvoices:number|null};
export type OverviewTotals = {advertisers:number;listings:number;activeStores:number;videos:number;banners:number;stores:number;pending:number;newListings:Record<Range,{current:number;previous:number}>;promotions:number|null;categories:Array<{name:string;count:number}>;advertiserSegments:{free:number;paid:number;virtualStore:number}|null;finance:FinanceTotals};

type Props = {
  totals:OverviewTotals|null;
  adminName: string;
  listings: PortalListing[];
  usersCount: number;
  activeStores: number;
  analytics: OverviewAnalytics;
  pendingCount: number;
  categories: Array<{ name: string; count: number }>;
  tasks: Task[];
  onTasksChange: (next: Task[]) => void;
  onNavigate: (section: string) => void;
  onCreateListing: () => void;
};

const CHART_COLORS = ["#d71920", "#12161f", "#f5a524", "#12805c", "#6b7384", "#c9cdd6"];
const DAY = 86_400_000;
const rangeDays: Record<Range, number> = { "7d": 7, "30d": 30, "90d": 90 };

const integer = new Intl.NumberFormat("pt-BR");
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"});
const countLabel=(n:number|null|undefined)=>n==null?"—":integer.format(n);

function timeOf(item: PortalListing) {
  const value = item.createdAt ? Date.parse(item.createdAt) : NaN;
  return Number.isFinite(value) ? value : null;
}

function isPaid(item: PortalListing) {
  return /approved|paid|aprovado|pago/i.test(item.paymentStatus || "");
}

function percentChange(current: number, previous: number) {
  if (!previous) return current ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

function Delta({ value }: { value: number }) {
  const rounded = Math.round(value);
  const tone = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
  const Icon = tone === "up" ? ArrowUpRight : tone === "down" ? ArrowDownRight : Minus;
  return (
    <span className={`bx-delta bx-delta--${tone}`}>
      <Icon aria-hidden="true" />
      {Math.abs(rounded)}%
      <span className="bx-sr-only">{tone === "up" ? "de aumento" : tone === "down" ? "de queda" : "sem variação"} em relação ao período anterior</span>
    </span>
  );
}

function Spark({ data, color }: { data: number[]; color: string }) {
  const points = data.map((value, index) => ({ index, value }));
  return (
    <div className="bx-spark" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 4, right: 2, bottom: 4, left: 2 }}>
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function Kpi({ label, value, icon: Icon, hint, delta, spark, sparkColor = "#d71920", tone, onClick }: {
  label: string;
  value: string;
  icon: LucideIcon;
  hint: string;
  delta?: number;
  spark?: number[];
  sparkColor?: string;
  tone?: "hero";
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="bx-kpi-top">
        <span className="bx-kpi-label"><span className="bx-kpi-icon"><Icon aria-hidden="true" /></span>{label}</span>
        {delta !== undefined ? <Delta value={delta} /> : null}
      </div>
      <strong className="bx-kpi-value">{value}</strong>
      <div className="bx-kpi-foot">
        <small>{hint}</small>
        {spark && spark.some(Boolean) ? <Spark data={spark} color={sparkColor} /> : null}
      </div>
    </>
  );
  const className = `bx-kpi ${tone === "hero" ? "bx-kpi--hero" : ""}`.trim();
  return onClick
    ? <button type="button" className={className} onClick={onClick}>{content}</button>
    : <article className={className}>{content}</article>;
}

function ChartTooltip({ active, payload, label, suffix }: { active?: boolean; payload?: Array<{ value: number; name?: string }>; label?: string; suffix: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bx-tooltip">
      <strong>{integer.format(Number(payload[0].value || 0))} {suffix}</strong>
      <span>{label}</span>
    </div>
  );
}

function statusBadge(item: PortalListing) {
  const status = item.status || "";
  if (status === "pending_review") return <span className="bx-badge bx-badge--warning">Em revisão</span>;
  if (status === "awaiting_payment" || item.paymentStatus === "pending") return <span className="bx-badge bx-badge--warning">Aguardando pagamento</span>;
  if (/reject|recus/i.test(status)) return <span className="bx-badge bx-badge--danger">Recusado</span>;
  if (/inactive|paused|expired|draft/i.test(status)) return <span className="bx-badge bx-badge--neutral">Inativo</span>;
  return <span className="bx-badge bx-badge--success">Publicado</span>;
}

export default function AdminOverview({ totals, adminName, listings, usersCount, activeStores, analytics, pendingCount, categories, tasks, onTasksChange, onNavigate, onCreateListing }: Props) {
  const [range, setRange] = useState<Range>("30d");
  const [taskText, setTaskText] = useState("");
  const [openedAt] = useState(() => Date.now());

  const metrics = useMemo(() => {
    const days = rangeDays[range];
    // Anchor the window to the newest listing so the charts stay meaningful
    // even when the catalog was imported in bulk.
    const latest = listings.reduce((max, item) => Math.max(max, timeOf(item) ?? 0), 0);
    const now = Math.max(openedAt, latest);
    const start = now - days * DAY;
    const previousStart = start - days * DAY;

    const buckets = Array.from({ length: days }, (_, index) => {
      const date = new Date(start + (index + 1) * DAY);
      return { key: date.toISOString().slice(0, 10), label: date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", ""), anuncios: 0, receita: 0 };
    });
    const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));

    let current = 0;
    let previous = 0;
    let revenue = 0;
    let previousRevenue = 0;
    let paidCount = 0;
    for (const item of listings) {
      const time = timeOf(item);
      if (time === null) continue;
      const cents = isPaid(item) ? Number(item.paymentAmountCents || 0) : 0;
      if (time > start) {
        current += 1;
        revenue += cents;
        if (cents) paidCount += 1;
        const bucket = byKey.get(new Date(time).toISOString().slice(0, 10));
        if (bucket) { bucket.anuncios += 1; bucket.receita += cents / 100; }
      } else if (time > previousStart) {
        previous += 1;
        previousRevenue += cents;
      }
    }

    const engagementTotals = listings.reduce((sum, item) => {
      const a = item.analytics;
      if (!a) return sum;
      return { views: sum.views + (a.views || a.pageViews || 0), phone: sum.phone + (a.phoneClicks || 0), whatsapp: sum.whatsapp + (a.whatsappClicks || 0) };
    }, { views: 0, phone: 0, whatsapp: 0 });

    const pending = totals?.pending??pendingCount;
    const awaitingPayment = listings.filter((item) => item.status === "awaiting_payment" || item.paymentStatus === "pending").length;
    const featured = listings.filter((item) => item.featured).length;
    const withVideo = listings.filter((item) => Boolean(item.videoUrl)).length;
    const sparkSlice = buckets.slice(-14).map((bucket) => bucket.anuncios);
    const revenueSpark = buckets.slice(-14).map((bucket) => bucket.receita);

    const recent = listings
      .filter((item) => timeOf(item) !== null)
      .slice()
      .sort((a, b) => (timeOf(b) ?? 0) - (timeOf(a) ?? 0))
      .slice(0, 6);

    const topByViews = analytics?.listings?.length
      ? analytics.listings.slice(0, 6).map((item) => ({ id: item.id, title: item.title, value: item.pageviews }))
      : listings
        .filter((item) => item.analytics && (item.analytics.views || item.analytics.pageViews))
        .slice()
        .sort((a, b) => ((b.analytics?.views || b.analytics?.pageViews || 0) - (a.analytics?.views || a.analytics?.pageViews || 0)))
        .slice(0, 6)
        .map((item) => ({ id: item.id, title: item.title, value: item.analytics?.views || item.analytics?.pageViews || 0 }));

    return {
      buckets, current, previous, revenue, previousRevenue, paidCount, totals:engagementTotals, pending, awaitingPayment, featured, withVideo,
      sparkSlice, revenueSpark, recent, topByViews,
      ticket: paidCount ? revenue / paidCount : 0,
    };
  }, [listings, range, analytics, openedAt, pendingCount,totals?.pending]);

  const categoryData = useMemo(() => {
    const sorted = (totals?.categories||[]).filter((item) => item.count > 0).slice().sort((a, b) => b.count - a.count);
    const top = sorted.slice(0, 5);
    const rest = sorted.slice(5).reduce((sum, item) => sum + item.count, 0);
    return rest ? [...top, { name: "Outras", count: rest }] : top;
  }, [totals?.categories]);
  const categoryTotal = categoryData.reduce((sum, item) => sum + item.count, 0);

  const topPages = (analytics?.topPages || []).slice(0, 6).map((page) => ({ name: page.path.length > 26 ? `${page.path.slice(0, 25)}…` : page.path, value: page.pageviews }));
  const advertiserData=totals?.advertiserSegments?[
    {name:"Anunciantes gratuitos",count:totals.advertiserSegments.free},
    {name:"Anunciantes pagos",count:totals.advertiserSegments.paid},
    {name:"Com loja virtual",count:totals.advertiserSegments.virtualStore},
  ]:[];
  const advertiserTotal=advertiserData.reduce((sum,item)=>sum+item.count,0);
  const finance=totals?.finance;
  const received=finance?.revenueCents?.[range];
  const periodListings=totals?.newListings?.[range];
  const currentListings=periodListings?.current??metrics.current;
  const previousListings=periodListings?.previous??metrics.previous;
  const contacts = metrics.totals.phone + metrics.totals.whatsapp;
  const conversion = metrics.totals.views ? (contacts / metrics.totals.views) * 100 : 0;
  const maxFunnel = Math.max(metrics.totals.views, 1);

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = taskText.trim();
    if (!text) return;
    onTasksChange([{ id: crypto.randomUUID(), text, done: false }, ...tasks]);
    setTaskText("");
  }

  const quickActions: Array<{ label: string; icon: LucideIcon; action: () => void; primary?: boolean }> = [
    { label: "Novo anúncio", icon: Plus, action: onCreateListing, primary: true },
    { label: "Novo cliente", icon: Users, action: () => onNavigate("usuarios") },
    { label: "Nova categoria", icon: FolderTree, action: () => onNavigate("categorias") },
    { label: "Novo banner", icon: ImageIcon, action: () => onNavigate("banners") },
    { label: "Novo vídeo", icon: Video, action: () => onNavigate("videos") },
    { label: "Nova loja virtual", icon: Store, action: () => onNavigate("lojas") },
  ];

  return (
    <div className="bx-ov">
      <div className="bx-ov-head">
        <div>
          <h1>Olá, {adminName}</h1>
          <p>Resumo do desempenho do portal e das tarefas que precisam da sua atenção.</p>
        </div>
        <div className="bx-ov-head-actions">
          <div className="bx-seg" role="group" aria-label="Período dos indicadores">
            {(Object.keys(rangeDays) as Range[]).map((key) => (
              <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>
                {key === "7d" ? "7 dias" : key === "30d" ? "30 dias" : "90 dias"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="bx-kpis" aria-label="Indicadores principais">
        <Kpi tone="hero" label="Total de anúncios" icon={LayoutGrid} value={totals?integer.format(totals.listings):"—"} hint="Classificados e lojas · ver todos" onClick={() => onNavigate("anuncios")} />
        <Kpi label="Novos anúncios" icon={Plus} value={totals?integer.format(currentListings):"—"} hint={`Nos últimos ${rangeDays[range]} dias`} delta={totals?percentChange(currentListings,previousListings):undefined} onClick={() => onNavigate("anuncios")} />
        <Kpi label="Anúncios pendentes" icon={Clock} value={totals?integer.format(totals.pending):"—"} hint="Clique para moderar" onClick={() => onNavigate("pendentes")} />
        <Kpi label="Visitantes no site" icon={Activity} value={analytics ? integer.format(analytics.summary.activeVisitors) : "—"} hint={analytics ? `Agora · ${compact.format(analytics.summary.sessions)} sessões no período` : "Aguardando dados do analytics"} onClick={() => onNavigate("analytics")} />
      </section>

      <section className="bx-kpis bx-kpis--totals" aria-label="Totais do catálogo">
        <Kpi label="Total de anunciantes" icon={Users} value={totals?integer.format(totals.advertisers):"—"} hint="Contas de anunciantes" onClick={()=>onNavigate("usuarios")}/>
        <Kpi label="Lojas ativas" icon={Store} value={totals?integer.format(totals.activeStores):"—"} hint="Lojas virtuais e modelos ativos" onClick={()=>onNavigate("lojas")}/>
        <Kpi label="Banners cadastrados" icon={ImageIcon} value={totals?integer.format(totals.banners):"—"} hint="Banners não excluídos" onClick={()=>onNavigate("banners")}/>
        <Kpi label="Vídeos cadastrados" icon={Video} value={totals?integer.format(totals.videos):"—"} hint="Vídeos no catálogo" onClick={()=>onNavigate("videos")}/>
        <Kpi label="Promoções cadastradas" icon={Tags} value={countLabel(totals?.promotions)} hint="Achadinhos Balcão" onClick={()=>onNavigate("achadinhos")}/>
      </section>

      <PortalHealth />
      <div className="bx-ov-section-title"><h2>Financeiro</h2><p>Pagamentos, cobranças e receita confirmada.</p></div>
      <section className="bx-kpis" aria-label="Indicadores financeiros">
        <Kpi label="Anúncios aguardando pagamento" icon={Clock} value={countLabel(finance?.listingPaymentsPending)} hint="Publicações com pagamento pendente" onClick={()=>onNavigate("pagamentos:listing")}/>
        <Kpi label="Pagamentos pendentes" icon={CreditCard} value={countLabel(finance?.pendingInvoices)} hint={finance?.pendingPayments==null?"Cobranças em aberto":`${integer.format(finance.pendingPayments)} transações pendentes`} onClick={()=>onNavigate("pagamentos:pending")}/>
        <Kpi label="Pagamentos confirmados" icon={CreditCard} value={countLabel(finance?.paidInvoices)} hint={finance?.paidPayments==null?"Faturas pagas":`${integer.format(finance.paidPayments)} transações confirmadas`} onClick={()=>onNavigate("pagamentos:paid")}/>
        <Kpi label="Receita do período" icon={Wallet} value={received==null?"—":currency.format(received/100)} hint={finance?.undatedPaidInvoices?`${integer.format(finance.undatedPaidInvoices)} faturas pagas sem data fora do período`:`Últimos ${rangeDays[range]} dias · pagamentos confirmados`} onClick={()=>onNavigate("pagamentos:paid")}/>
      </section>
      <div className="bx-ov-section-title"><h2>Pendências por serviço</h2><p>Contratos e solicitações que precisam de atenção.</p></div>
      <section className="bx-kpis bx-kpis--services" aria-label="Pendências financeiras por serviço">
        <Kpi label="Lojas virtuais pendentes" icon={Store} value={countLabel(finance?.pendingStoreContracts)} hint={finance?.pendingStoreRenewals==null?"Contratos pendentes":`${integer.format(finance.pendingStoreRenewals)} solicitações de renovação`} onClick={()=>onNavigate("pagamentos:store")}/>
        <Kpi label="Banners pagos pendentes" icon={ImageIcon} value={countLabel(finance?.pendingBannerContracts)} hint={finance?.paidBannerContracts==null?"Contratos pendentes":`${integer.format(finance.paidBannerContracts)} contratos pagos`} onClick={()=>onNavigate("pagamentos:banner")}/>
        <Kpi label="Vídeos pagos pendentes" icon={Video} value={countLabel(finance?.pendingVideoContracts)} hint={finance?.paidVideoContracts==null?"Contratos pendentes":`${integer.format(finance.paidVideoContracts)} contratos pagos`} onClick={()=>onNavigate("pagamentos:video")}/>
      </section>

      <div className="bx-panels">
        <section className="bx-panel bx-span-12" aria-labelledby="ov-publications">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-publications">Anúncios publicados</h2>
              <p>Volume diário de novos anúncios no período selecionado</p>
            </div>
            <button type="button" onClick={() => onNavigate("anuncios")}>Gerenciar<ChevronRight aria-hidden="true" /></button>
          </div>
          <div className="bx-chart-total">
            <strong>{integer.format(metrics.current)}</strong>
            <span>novos anúncios</span>
            <Delta value={percentChange(metrics.current, metrics.previous)} />
          </div>
          <div className="bx-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.buckets} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="bx-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#d71920" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#d71920" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#e6e8ee" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6b7384" }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6b7384" }} />
                <Tooltip content={<ChartTooltip suffix="anúncios" />} cursor={{ stroke: "#d5d9e2" }} />
                <Area type="monotone" dataKey="anuncios" stroke="#d71920" strokeWidth={2.5} fill="url(#bx-area)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bx-panel bx-span-6" aria-labelledby="ov-categories">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-categories">Catálogo por categoria</h2>
              <p>Distribuição dos anúncios cadastrados</p>
            </div>
            <button type="button" onClick={() => onNavigate("categorias")}>Categorias<ChevronRight aria-hidden="true" /></button>
          </div>
          {categoryData.length ? (
            <div className="bx-donut-wrap">
              <div className="bx-donut">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryData} dataKey="count" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} stroke="none" isAnimationActive={false}>
                      {categoryData.map((entry, index) => <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="bx-donut-center"><strong>{integer.format(categoryTotal)}</strong><span>anúncios</span></div>
              </div>
              <ul className="bx-legend">
                {categoryData.map((entry, index) => (
                  <li key={entry.name}>
                    <i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} aria-hidden="true" />
                    <span>{entry.name}</span>
                    <strong>{integer.format(entry.count)} · {Math.round((entry.count / categoryTotal) * 100)}%</strong>
                  </li>
                ))}
              </ul>
            </div>
           ) : <p className="bx-muted">{totals?"Nenhum anúncio cadastrado ainda.":"Aguardando o total do catálogo."}</p>}
        </section>

        <section className="bx-panel bx-span-6" aria-labelledby="ov-advertisers">
          <div className="bx-panel-head">
            <div><h2 id="ov-advertisers">Anunciantes por tipo</h2><p>Contas gratuitas, com pagamento confirmado e com loja virtual ativa, sem duplicação</p></div>
            <button type="button" onClick={()=>onNavigate("usuarios")}>Anunciantes<ChevronRight aria-hidden="true"/></button>
          </div>
          {advertiserTotal>0 ? <div className="bx-donut-wrap">
            <div className="bx-donut"><ResponsiveContainer width="100%" height="100%"><PieChart>
              <Pie data={advertiserData.filter(x=>x.count>0)} dataKey="count" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} stroke="none" isAnimationActive={false}>
                {advertiserData.filter(x=>x.count>0).map(entry=><Cell key={entry.name} fill={CHART_COLORS[advertiserData.findIndex(x=>x.name===entry.name)]}/>)}
              </Pie>
            </PieChart></ResponsiveContainer><div className="bx-donut-center"><strong>{integer.format(advertiserTotal)}</strong><span>anunciantes</span></div></div>
            <ul className="bx-legend">{advertiserData.map((entry,index)=><li key={entry.name}><i style={{background:CHART_COLORS[index]}} aria-hidden="true"/><span>{entry.name}</span><strong>{integer.format(entry.count)} · {Math.round(entry.count/advertiserTotal*100)}%</strong></li>)}</ul>
          </div>:<p className="bx-muted">{totals?"Nenhum anunciante cadastrado ainda.":"Aguardando dados dos anunciantes."}</p>}
        </section>

        <section className="bx-panel bx-span-4" aria-labelledby="ov-engagement">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-engagement">Engajamento dos anúncios</h2>
              <p>Das visualizações aos contatos com anunciantes</p>
            </div>
          </div>
          <div className="bx-funnel">
            <div className="bx-funnel-row">
              <div><span><Eye aria-hidden="true" width={14} height={14} /> Visualizações</span><strong>{integer.format(metrics.totals.views)}</strong></div>
              <div className="bx-bar"><i style={{ width: metrics.totals.views ? "100%" : "0%" }} /></div>
            </div>
            <div className="bx-funnel-row">
              <div><span><MessageCircle aria-hidden="true" width={14} height={14} /> Cliques no WhatsApp</span><strong>{integer.format(metrics.totals.whatsapp)}</strong></div>
              <div className="bx-bar bx-bar--success"><i style={{ width: `${(metrics.totals.whatsapp / maxFunnel) * 100}%` }} /></div>
            </div>
            <div className="bx-funnel-row">
              <div><span><Phone aria-hidden="true" width={14} height={14} /> Cliques no telefone</span><strong>{integer.format(metrics.totals.phone)}</strong></div>
              <div className="bx-bar bx-bar--brand"><i style={{ width: `${(metrics.totals.phone / maxFunnel) * 100}%` }} /></div>
            </div>
            <div className="bx-funnel-rate">
              <span><MousePointerClick aria-hidden="true" width={14} height={14} /> Taxa de contato</span>
              <strong>{conversion.toFixed(1).replace(".", ",")}%</strong>
            </div>
          </div>
        </section>

        <section className="bx-panel bx-span-4" aria-labelledby="ov-pages">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-pages">Páginas mais acessadas</h2>
              <p>Page views no período do analytics</p>
            </div>
            <button type="button" onClick={() => onNavigate("analytics")}>Analytics<ChevronRight aria-hidden="true" /></button>
          </div>
          {topPages.length ? (
            <div className="bx-chart bx-chart--sm">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topPages} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={120} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#3b4352" }} />
                  <Tooltip content={<ChartTooltip suffix="page views" />} cursor={{ fill: "#f4f5f8" }} />
                  <Bar dataKey="value" fill="#12161f" radius={[0, 4, 4, 0]} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="bx-muted">As páginas aparecerão aqui assim que o analytics registrar acessos.</p>}
        </section>

        <section className="bx-panel bx-span-4" aria-labelledby="ov-health">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-health">Saúde do portal</h2>
              <p>Base de clientes e inventário</p>
            </div>
          </div>
          <div className="bx-health">
            <div><span>Usuários</span><strong>{totals?integer.format(totals.advertisers):integer.format(usersCount)}</strong></div>
            <div><span>Lojas ativas</span><strong>{totals?integer.format(totals.activeStores):integer.format(activeStores)}</strong></div>
            <div><span>Destaques</span><strong>{integer.format(metrics.featured)}</strong></div>
          </div>
          <div className="bx-funnel">
            <div className="bx-funnel-row">
              <div><span>Anúncios com destaque</span><strong>{listings.length ? Math.round((metrics.featured / listings.length) * 100) : 0}%</strong></div>
              <div className="bx-bar bx-bar--amber"><i style={{ width: `${listings.length ? (metrics.featured / listings.length) * 100 : 0}%` }} /></div>
            </div>
            <div className="bx-funnel-row">
              <div><span>Anúncios com vídeo</span><strong>{listings.length ? Math.round((metrics.withVideo / listings.length) * 100) : 0}%</strong></div>
              <div className="bx-bar"><i style={{ width: `${listings.length ? (metrics.withVideo / listings.length) * 100 : 0}%` }} /></div>
            </div>
            <div className="bx-funnel-row">
              <div><span>Pendentes de moderação</span><strong>{integer.format(metrics.pending)}</strong></div>
              <div className="bx-bar bx-bar--brand"><i style={{ width: `${listings.length ? (metrics.pending / listings.length) * 100 : 0}%` }} /></div>
            </div>
          </div>
        </section>

        <section className="bx-panel bx-span-8" aria-labelledby="ov-recent">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-recent">Últimos anúncios</h2>
              <p>Cadastros mais recentes no portal</p>
            </div>
            <button type="button" onClick={() => onNavigate("anuncios")}>Ver todos<ChevronRight aria-hidden="true" /></button>
          </div>
          {metrics.recent.length ? (
            <div className="bx-table-wrap">
              <table className="bx-table">
                <thead>
                  <tr><th scope="col">Anúncio</th><th scope="col">Status</th><th scope="col" className="bx-num">Preço</th><th scope="col" className="bx-num">Data</th></tr>
                </thead>
                <tbody>
                  {metrics.recent.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <a className="bx-cell-listing" href={item.url || listingPath(item.slug || "")} target="_blank" rel="noreferrer">
                          <img src={item.image} alt="" width="48" height="40" loading="lazy" />
                          <div><strong>{item.title}</strong><small>{item.category}{item.sellerName ? ` · ${item.sellerName}` : ""}</small></div>
                        </a>
                      </td>
                      <td>{statusBadge(item)}</td>
                      <td className="bx-num">{item.price > 0 ? item.priceLabel : "A combinar"}</td>
                      <td className="bx-num">{item.createdAt ? new Date(item.createdAt).toLocaleDateString("pt-BR") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="bx-muted">Nenhum anúncio cadastrado ainda.</p>}
        </section>

        <section className="bx-panel bx-span-4" aria-labelledby="ov-top">
          <div className="bx-panel-head">
            <div>
              <h2 id="ov-top">Anúncios mais vistos</h2>
              <p>Ranking por visualizações</p>
            </div>
          </div>
          {metrics.topByViews.length ? (
            <ol className="bx-rank">
              {metrics.topByViews.map((item, index) => (
                <li key={item.id}><b>{index + 1}</b><span>{item.title}</span><strong>{compact.format(item.value)}</strong></li>
              ))}
            </ol>
          ) : <p className="bx-muted">O ranking aparecerá quando os anúncios receberem visualizações.</p>}
        </section>

        <section className="bx-panel bx-span-6" aria-labelledby="ov-actions">
          <div className="bx-panel-head"><div><h2 id="ov-actions">Ações rápidas</h2><p>Atalhos para as tarefas mais comuns</p></div></div>
          <div className="bx-quick">
            {quickActions.map(({ label, icon: Icon, action, primary }) => (
              <button key={label} type="button" className={primary ? "bx-quick-primary" : ""} onClick={action}><Icon aria-hidden="true" />{label}</button>
            ))}
            <button type="button" onClick={() => onNavigate("pagamentos")}><CreditCard aria-hidden="true" />Pagamentos</button>
            <button type="button" onClick={() => onNavigate("chat-ia")}><MessageCircle aria-hidden="true" />Atendimento IA</button>
          </div>
        </section>

        <section className="bx-panel bx-span-6 bx-tasks" aria-labelledby="ov-tasks">
          <div className="bx-panel-head"><div><h2 id="ov-tasks">Minhas tarefas</h2><p>{tasks.filter((task) => !task.done).length} pendentes</p></div></div>
          <form onSubmit={addTask}>
            <input type="text" value={taskText} onChange={(event) => setTaskText(event.target.value)} placeholder="Adicionar uma nova tarefa" aria-label="Nova tarefa" />
            <button className="bx-btn bx-btn-dark bx-btn-sm" type="submit"><Plus aria-hidden="true" />Adicionar</button>
          </form>
          {tasks.length ? (
            <ul>
              {tasks.map((task) => (
                <li key={task.id} className={task.done ? "done" : ""}>
                  <label>
                    <input type="checkbox" checked={task.done} onChange={() => onTasksChange(tasks.map((item) => item.id === task.id ? { ...item, done: !item.done } : item))} />
                    <span>{task.text}</span>
                  </label>
                  <button type="button" aria-label={`Excluir tarefa: ${task.text}`} onClick={() => onTasksChange(tasks.filter((item) => item.id !== task.id))}><Trash2 aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          ) : <p className="bx-muted">Nenhuma tarefa cadastrada.</p>}
        </section>
      </div>
    </div>
  );
}
