import { useId, useRef, useState } from 'react'

export type WorkspaceMode = 'Command'|'Personal'|'Sheets'|'Stocks'|'Portfolio'|'Fundamentals'|'Dividends'|'Risk'|'Screener'|'Wealth'|'Planner'|'SpendingInsights'|'InvestmentRoadmap'|'Rebalancing'|'Stress'|'Security'
type PersonalPage = 'Overview'|'Transactions'
type NavItem = {mode:WorkspaceMode; label:string; icon:string}
const groups: {name:string; items:NavItem[]}[] = [
  {name:'Workspace',items:[{mode:'Command',label:'Command Center',icon:'dashboard'},{mode:'Planner',label:'Financial Planner',icon:'target'},{mode:'SpendingInsights',label:'Spending Insights',icon:'pie'},{mode:'InvestmentRoadmap',label:'Investment Roadmap',icon:'trend'},{mode:'Stress',label:'Scenario Analysis',icon:'shield'}]},
  {name:'Data sources',items:[{mode:'Sheets',label:'Google Sheets',icon:'table'},{mode:'Personal',label:'Personal Local',icon:'list'}]},
  {name:'Security',items:[{mode:'Security',label:'Security & Backups',icon:'lock'}]},
  {name:'Market analytics',items:[{mode:'Stocks',label:'Stock Market',icon:'chart'},{mode:'Portfolio',label:'Portfolio',icon:'wallet'},{mode:'Rebalancing',label:'Portfolio Rebalancing',icon:'swap'},{mode:'Fundamentals',label:'Fundamentals',icon:'file'},{mode:'Dividends',label:'Dividends',icon:'coins'},{mode:'Risk',label:'Risk Analytics',icon:'shield'},{mode:'Screener',label:'Stock Screener',icon:'search'},{mode:'Wealth',label:'Wealth Management',icon:'layers'}]},
]
const paths:Record<string,string>={dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',target:'M12 3a9 9 0 1 0 9 9 M12 7a5 5 0 1 0 5 5 M12 12l8-8 M17 4h3v3',pie:'M11 3v10h10A10 10 0 1 1 11 3 M15 3a7 7 0 0 1 6 6h-6z',trend:'M3 18l6-6 4 4 8-11 M15 5h6v6',shield:'M12 3l8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z M9 12l2 2 4-4',table:'M4 4h16v16H4z M4 9h16 M10 9v11 M4 15h16',list:'M8 5h12 M8 12h12 M8 19h12 M4 5h.1 M4 12h.1 M4 19h.1',chart:'M4 20h16 M7 4v12 M12 7v9 M17 3v13 M5 8h4v5H5z M10 9h4v4h-4z M15 6h4v6h-4z',wallet:'M3 6h16v14H3z M3 6l14-3v3 M19 10h2v6h-6v-6z M17 13h.1',swap:'M4 7h16 M16 3l4 4-4 4 M20 17H4 M8 13l-4 4 4 4',file:'M5 3h9l5 5v13H5z M14 3v5h5 M8 12h8 M8 16h8',coins:'M4 7a6 3 0 1 0 12 0a6 3 0 1 0-12 0 M4 7v5a6 3 0 0 0 12 0V7 M8 17a6 3 0 0 0 12 0v-5 M16 10a6 3 0 0 1 4 2',search:'M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M15 15l5 5',layers:'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',lock:'M6 10h12v10H6z M9 10V7a3 3 0 0 1 6 0v3',chevron:'M9 6l6 6-6 6'}
function NavIcon({name}:{name:string}){return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]??paths.dashboard}/></svg>}
export function WorkspaceNavigation({mode,page,onMode,onPage}:{mode:WorkspaceMode;page:PersonalPage;onMode:(m:WorkspaceMode)=>void;onPage:(p:PersonalPage)=>void}){
 const [query,setQuery]=useState('')
 const [expanded,setExpanded]=useState(false)
 const navId=useId()
 const toggleRef=useRef<HTMLButtonElement>(null)
 function closeMenu(){
   setExpanded(false);setQuery('')
   if(window.matchMedia('(max-width: 850px)').matches) toggleRef.current?.focus({preventScroll:true})
 }
 const q=query.trim().toLowerCase()
 const visible=groups.map(g=>({...g,items:g.items.filter(i=>!q||`${g.name} ${i.label}`.toLowerCase().includes(q))})).filter(g=>g.items.length)
 return <aside className={`sidebar finora-sidebar ${expanded?'mobile-expanded':'mobile-collapsed'}`} onKeyDown={e=>{if(e.key==='Escape'&&expanded){e.preventDefault();closeMenu()}}}>
   <div className="mobile-brand-row">
   <div className="finora-brand"><div className="finora-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="29" height="29" fill="none"><path d="M8 24V8h16M8 16h11" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"/><path d="M20 22l4-4v6h-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></div><div><div className="brand">finora<span>.</span></div><p className="brand-subtitle">FINANCIAL WORKSPACE</p></div></div>
   <button type="button" ref={toggleRef} className="mobile-menu-toggle" aria-expanded={expanded} aria-controls={navId} onClick={()=>{if(expanded)closeMenu();else setExpanded(true)}}><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d={expanded?'M6 6l12 12M18 6L6 18':'M4 6h16M4 12h16M4 18h16'}/></svg><span>{expanded?'Close':'Menu'}</span></button></div>
   <div className="mobile-nav-body" id={navId}>
   <div className="nav-search"><NavIcon name="search"/><input aria-label="Find a module" placeholder="Find a module…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="Clear search" onClick={()=>setQuery('')}>×</button>}</div>
   <nav aria-label="Finora modules" className="finora-nav">
   {visible.map(g=><div className="nav-group" key={g.name}><p className="menu-label">{g.name}</p>{g.items.map(i=><div key={i.mode}><button type="button" aria-current={mode===i.mode?'page':undefined} className={`nav-item ${mode===i.mode?'active':''}`} onClick={()=>{if(mode!==i.mode)onMode(i.mode);closeMenu()}}><NavIcon name={i.icon}/><span>{i.label}</span>{mode===i.mode&&<span className="nav-active-dot" aria-hidden="true"/>}</button>{i.mode==='Personal'&&mode==='Personal'&&<div className="personal-subnav">{(['Overview','Transactions'] as const).map(p=><button type="button" key={p} className={page===p?'active':''} aria-current={page===p?'page':undefined} onClick={()=>{onPage(p);closeMenu()}}>{p}</button>)}</div>}</div>)}</div>)}
   {!visible.length&&<p className="nav-empty">No matching modules.</p>}
   </nav>
   <div className="sidebar-footer"><div className="workspace-private"><NavIcon name="lock"/><div><strong>Private workspace</strong><small>Local desktop or private sign-in · V6.0</small></div></div><p>Encrypted backups available in Security & Backups.</p></div>
   </div>
 </aside>
}
export function WorkspaceHeader({mode,page,onMode}:{mode:WorkspaceMode;page:PersonalPage;onMode:(m:WorkspaceMode)=>void}){
 const group=groups.find(g=>g.items.some(i=>i.mode===mode))
 const label=group?.items.find(i=>i.mode===mode)?.label??mode
 return <header className="topbar finora-topbar"><div className="workspace-breadcrumb"><span className="breadcrumb-root">{group?.name}</span><NavIcon name="chevron"/><strong>{mode==='Personal'?`${label} / ${page}`:label}</strong></div><div className="mode-switch" aria-label="Quick access">{(['Command','Sheets','Stocks'] as const).map(m=><button type="button" key={m} aria-pressed={mode===m} className={mode===m?'selected':''} onClick={()=>{if(mode!==m)onMode(m)}}>{m==='Command'?'Home':m==='Sheets'?'Sheets':'Market'}</button>)}</div></header>
}
