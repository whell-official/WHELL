"use client";
import { useState } from 'react';
import { Send, Lock, CalendarClock, RotateCcw, Plus, Trash2, ExternalLink } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { fmtDateTime } from '@/lib/admin/data';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Switch, TabList, Tabs, TabContent, Textarea } from '@/components/admin/ui';
import type { WebsiteSettings } from '@/types/admin';

export default function WebsiteBuilder() {
  const { db, saveWebsite, publishWebsite } = useAppStore();
  const site = db.website;
  const [device, setDevice] = useState('desktop');
  const [tab, setTab] = useState('hero');
  const [history, setHistory] = useState(false);
  const [schedule, setSchedule] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');
  const [notice, setNotice] = useState('');
  const patch = (p: Partial<WebsiteSettings>) => saveWebsite(p);
  const demoProduct = db.products.find(p => p.id === site.heroProductId);
  const width = device === 'mobile' ? 360 : device === 'tablet' ? 660 : '100%';

  const rollback = (versionId: string) => {
    const version = site.versions.find(v => v.id === versionId);
    if (!version) return;
    saveWebsite({ ...version.data });
    setHistory(false); setNotice('Version restored as draft. Publish to update the storefront.');
  };

  return <div className="animate-in">
    <PageHeader eyebrow="Creative studio / website" title="Website builder" description="Manage the existing WHELL storefront structure without editing source code. Changes stay in draft until published." actions={<>
      <Select value={device} onValueChange={setDevice} options={[{ value: 'desktop', label: 'Desktop preview' }, { value: 'tablet', label: 'Tablet preview' }, { value: 'mobile', label: 'Mobile preview' }]} className="w-[160px]" />
      <Button onClick={() => setHistory(true)}>Version history</Button>
      <Button onClick={() => setSchedule(true)}><CalendarClock size={14} /> Schedule</Button>
      <Button variant="primary" onClick={() => { publishWebsite(); setNotice('Published. Storefront cache invalidated and the live website now uses this version.'); }}><Send size={14} /> Publish changes</Button>
    </>} />
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 text-[11px]"><Badge tone={site.status === 'PUBLISHED' ? 'success' : 'warning'}>{site.status}</Badge><span className="text-[var(--muted)]">Last published {fmtDateTime(site.publishedAt)}</span><span className="ml-auto flex items-center gap-1 text-[var(--faint)]"><Lock size={12} /> First three gallery slides and homepage hierarchy are protected</span></div>
    {notice && <div className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-xs text-[var(--muted)]">{notice}</div>}
    <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Card className="overflow-hidden"><Tabs value={tab} onValueChange={setTab}><div className="px-3 pt-3"><TabList items={[{ value: 'hero', label: 'Hero' }, { value: 'sections', label: 'Sections' }, { value: 'content', label: 'Content' }, { value: 'links', label: 'Links' }]} /></div>
        <div className="max-h-[740px] overflow-y-auto p-4"><TabContent value="hero" className="space-y-4 pt-0">
          <Field label="Homepage demo product" hint="Exactly one product can be the active 3D hero."><Select value={site.heroProductId} onValueChange={v => patch({ heroProductId: v })} options={db.products.map(p => ({ value: p.id, label: p.name }))} /></Field>
          <Field label="Headline"><Input value={site.headline} onChange={e => patch({ headline: e.target.value })} /></Field>
          <Field label="Tagline"><Textarea className="min-h-[60px]" value={site.tagline} onChange={e => patch({ tagline: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2"><Field label="CTA text"><Input value={site.ctaText} onChange={e => patch({ ctaText: e.target.value })} /></Field><Field label="CTA destination"><Input value={site.ctaHref} onChange={e => patch({ ctaHref: e.target.value })} /></Field></div>
          <Field label="Background colour"><div className="flex gap-2"><input type="color" value={site.heroBackground} onChange={e => patch({ heroBackground: e.target.value })} className="h-9 w-12" /><Input value={site.heroBackground} onChange={e => patch({ heroBackground: e.target.value })} /></div></Field>
          <Field label="Ambient light"><input type="range" min={0} max={2} step={0.1} value={site.ambient} onChange={e => patch({ ambient: Number(e.target.value) })} className="w-full" /></Field>
          <div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"><span className="text-xs">Auto-rotation</span><Switch checked={site.autoRotate} onCheckedChange={v => patch({ autoRotate: v })} /></div>
          <div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"><span className="text-xs">Cursor responsiveness</span><Switch checked={site.cursorResponsive} onCheckedChange={v => patch({ cursorResponsive: v })} /></div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[10px] leading-relaxed text-[var(--muted)]"><strong className="text-[var(--text)]">Hierarchy rule:</strong> the 3D hero must remain the first full-width section. Static banners above it are not available.</div>
        </TabContent>
        <TabContent value="sections" className="space-y-2 pt-0">{site.sections.map((s, i) => <div key={s.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3"><div className="flex items-center gap-2"><span className="font-mono text-[10px] text-[var(--faint)]">{String(i + 1).padStart(2, '0')}</span><span className="min-w-0 flex-1 truncate text-xs font-medium">{s.name}</span>{i < 3 && <Lock size={11} className="text-[var(--faint)]" />}<Switch checked={s.enabled} onCheckedChange={v => patch({ sections: site.sections.map(x => x.id === s.id ? { ...x, enabled: v } : x) })} /></div><div className="mt-3 grid gap-2"><Input className="h-8 text-xs" value={s.title} onChange={e => patch({ sections: site.sections.map(x => x.id === s.id ? { ...x, title: e.target.value } : x) })} /><Input className="h-8 text-xs" value={s.subtitle} onChange={e => patch({ sections: site.sections.map(x => x.id === s.id ? { ...x, subtitle: e.target.value } : x) })} placeholder="Subtitle" /></div></div>)}</TabContent>
        <TabContent value="content" className="space-y-4 pt-0"><Field label="Announcement message"><Textarea className="min-h-[60px]" value={site.announcement} onChange={e => patch({ announcement: e.target.value })} /></Field><Field label="Brand story"><Textarea value={site.brandStory} onChange={e => patch({ brandStory: e.target.value })} /></Field><Field label="Newsletter copy"><Textarea className="min-h-[60px]" value={site.newsletterCopy} onChange={e => patch({ newsletterCopy: e.target.value })} /></Field><Field label="Contact email"><Input type="email" value={site.contactEmail} onChange={e => patch({ contactEmail: e.target.value })} /></Field></TabContent>
        <TabContent value="links" className="space-y-4 pt-0"><div><p className="mb-2 text-xs font-medium">Navigation links</p>{site.navLinks.map((l, i) => <div key={i} className="mb-2 flex gap-2"><Input className="h-8 text-xs" value={l.label} onChange={e => patch({ navLinks: site.navLinks.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} /><Input className="h-8 text-xs" value={l.href} onChange={e => patch({ navLinks: site.navLinks.map((x, j) => j === i ? { ...x, href: e.target.value } : x) })} /><Button size="icon" variant="ghost" onClick={() => patch({ navLinks: site.navLinks.filter((_, j) => j !== i) })}><Trash2 size={13} /></Button></div>)}<Button size="sm" onClick={() => patch({ navLinks: [...site.navLinks, { label: 'New link', href: '/' }] })}><Plus size={13} /> Add link</Button></div>
          <div><p className="mb-2 text-xs font-medium">Footer links</p>{site.footerLinks.map((l, i) => <div key={i} className="mb-2 flex gap-2"><Input className="h-8 text-xs" value={l.label} onChange={e => patch({ footerLinks: site.footerLinks.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} /><Input className="h-8 text-xs" value={l.href} onChange={e => patch({ footerLinks: site.footerLinks.map((x, j) => j === i ? { ...x, href: e.target.value } : x) })} /></div>)}</div>
          <div><p className="mb-2 text-xs font-medium">Social links</p>{site.social.map((l, i) => <div key={i} className="mb-2 flex gap-2"><Input className="h-8 text-xs" value={l.label} onChange={e => patch({ social: site.social.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} /><Input className="h-8 text-xs" value={l.href} onChange={e => patch({ social: site.social.map((x, j) => j === i ? { ...x, href: e.target.value } : x) })} /></div>)}</div>
        </TabContent>
        </div></Tabs></Card>

      <Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3"><div><p className="text-xs font-semibold">Storefront preview</p><p className="text-[10px] text-[var(--faint)]">{site.status === 'DRAFT' ? 'Unpublished draft — live site unchanged' : 'Matches published version'}</p></div><a href="https://whell.example" target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[11px] text-[var(--accent)]"><ExternalLink size={12} /> Live site</a></div>
        <div className="overflow-auto bg-[#0D0E10] p-5"><div className="mx-auto overflow-hidden rounded-xl border border-[#33373D] bg-[#101113] text-[#F8F8F4]" style={{ width, maxWidth: '100%' }}>
          <div className="bg-[#E8FF65] py-2 text-center font-mono text-[9px] font-semibold text-[#101113]">{site.announcement}</div>
          <div className="flex items-center justify-between px-6 py-4"><span className="font-display text-sm font-bold tracking-widest">WHELL</span><div className="hidden gap-5 sm:flex">{site.navLinks.map(l => <span key={l.label} className="text-[10px] text-[#A1A1AA]">{l.label}</span>)}</div></div>
          <div className="relative flex min-h-[380px] flex-col justify-end px-6 pb-10 pt-8" style={{ background: `linear-gradient(145deg, ${site.heroBackground}, #202329)` }}>
            <div className="absolute right-6 top-8 h-56 w-56 opacity-80"><div className="h-full w-full rounded-full border border-[#3A3E44] bg-[#1B1E22]" /><img src={demoProduct?.images[0]} alt="" className="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] object-contain" /><span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-[var(--accent)] px-2 py-1 font-mono text-[8px] text-[#101113]">INTERACTIVE 3D</span></div>
            <p className="font-mono text-[10px] uppercase tracking-[.25em] text-[var(--accent)]">FIT RAT · DROP 001</p><h2 className="mt-2 max-w-md font-display text-4xl font-semibold leading-tight">{site.headline}</h2><p className="mt-2 max-w-sm text-xs text-[#A1A1AA]">{site.tagline}</p><button className="mt-6 w-fit rounded-lg bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[#101113]">{site.ctaText}</button>
          </div>
          {site.sections.filter(s => s.enabled).slice(3).map((s, i) => <div key={s.id} className="border-t border-[#2B2E33] px-6 py-8"><p className="font-mono text-[9px] uppercase tracking-widest text-[#6C7078]">{String(i + 4).padStart(2, '0')} · {s.name}</p><h3 className="mt-2 font-display text-xl font-semibold">{s.title}</h3><p className="mt-1 text-[11px] text-[#A1A1AA]">{s.subtitle}</p>{i === 0 && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{db.products.map(p => <img key={p.id} src={p.images[0]} alt="" className="aspect-square rounded-lg border border-[#33373D] object-cover" />)}</div>}</div>)}
          <div className="border-t border-[#2B2E33] bg-[#17191C] px-6 py-6"><p className="text-sm font-semibold">{site.newsletterCopy}</p><div className="mt-3 flex gap-2"><input className="h-9 flex-1 rounded border border-[#3A3E44] bg-[#22252A] px-3 text-[10px] text-white" placeholder="Email address" /><button className="rounded bg-[var(--accent)] px-4 text-[10px] font-semibold text-[#101113]">Subscribe</button></div><div className="mt-5 flex flex-wrap gap-4 text-[10px] text-[#A1A1AA]">{site.footerLinks.map(l => <span key={l.label}>{l.label}</span>)}</div></div>
        </div></div>
      </Card>
    </div>
    <Modal open={history} onOpenChange={setHistory} title="Website version history" description="Restore a prior published or draft version." footer={<Button onClick={() => setHistory(false)}>Close</Button>}><div className="space-y-2">{site.versions.map(v => <div key={v.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"><div><p className="text-xs font-medium">{v.label}</p><p className="font-mono text-[10px] text-[var(--faint)]">{fmtDateTime(v.at)}</p></div><Button size="sm" onClick={() => rollback(v.id)}><RotateCcw size={13} /> Restore</Button></div>)}</div></Modal>
    <Modal open={schedule} onOpenChange={setSchedule} title="Schedule publishing" description="Storefront release times are enforced server-side in production." footer={<><Button onClick={() => setSchedule(false)}>Cancel</Button><Button variant="primary" onClick={() => { setSchedule(false); setNotice(`Scheduled for ${fmtDateTime(scheduleAt || new Date().toISOString())}. The API would enforce this release time.`); }}>Schedule</Button></>}><Field label="Publish at"><Input type="datetime-local" value={scheduleAt} onChange={e => setScheduleAt(e.target.value)} /></Field><p className="mt-3 text-[11px] text-[var(--muted)]">Local demo records the intent. Production scheduling is handled by BullMQ workers and server-side release validation.</p></Modal>
  </div>;
}
