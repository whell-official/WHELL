"use client";
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from '@/components/admin/router';
import { Undo2, Redo2, RotateCcw, Save, Send, Copy, Palette, CheckCircle2, AlertTriangle, Monitor, Tablet, Smartphone, Droplet } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { defaultThemeTokens, inr } from '@/lib/admin/data';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Select, TabList, Tabs, TabContent, Tip } from '@/components/admin/ui';
import type { ThemeTokens, Product } from '@/types/admin';

const FONTS = ['Space Grotesk', 'Inter', 'JetBrains Mono', 'Georgia', 'Arial'];
const PRESETS: { name: string; tokens: Partial<ThemeTokens> }[] = [
  { name: 'WHELL Acid', tokens: { mode: 'dark', pageBackground: '#101113', gradientTo: '#1B1D21', accent: '#E8FF65', primaryText: '#F8F8F4', secondaryText: '#A1A1AA' } },
  { name: 'Monsoon', tokens: { mode: 'dark', pageBackground: '#0E1714', gradientTo: '#16261F', accent: '#8FD8A4', primaryText: '#F2F7F3', secondaryText: '#9DB6A8' } },
  { name: 'Terracotta', tokens: { mode: 'light', pageBackground: '#F7F1EA', gradientTo: '#EBDCCF', accent: '#C2643A', primaryText: '#241A14', secondaryText: '#6B5A4E' } },
  { name: 'Midnight', tokens: { mode: 'dark', pageBackground: '#0B1020', gradientTo: '#141C34', accent: '#8FB7FF', primaryText: '#F4F6FF', secondaryText: '#9AA6C4' } },
];
const hexToRgb = (hex: string) => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }; };
const lum = (hex: string) => { const { r, g, b } = hexToRgb(hex); const f = (c: number) => { const v = c / 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
const contrast = (a: string, b: string) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); };

function ThemePreview({ product, tokens, device }: { product: Product; tokens: ThemeTokens; device: string }) {
  const style = {
    '--p-bg': tokens.pageBackground, '--p-bg2': tokens.gradientTo, '--p-text': tokens.primaryText, '--p-muted': tokens.secondaryText,
    '--p-accent': tokens.accent, '--p-head': tokens.headingFont, '--p-body': tokens.bodyFont, '--p-hsize': `${tokens.headingSize}px`,
    '--p-bsize': `${tokens.bodySize}px`, '--p-btn': tokens.buttonBackground, '--p-btn-text': tokens.buttonText,
    '--p-btn-border': tokens.buttonBorder, '--p-btn-radius': `${tokens.buttonRadius}px`, '--p-gallery': tokens.galleryBackground,
    '--p-arrow': tokens.galleryArrow, '--p-indicator': tokens.galleryIndicator, '--p-card': tokens.cardBackground,
    '--p-spacing': `${tokens.sectionSpacing}px`, '--p-radius': `${tokens.cardRadius}px`,
    backgroundImage: tokens.backgroundImage ? `linear-gradient(${tokens.pageBackground}cc,${tokens.pageBackground}cc), url(${tokens.backgroundImage})` : `linear-gradient(145deg, ${tokens.pageBackground}, ${tokens.gradientTo})`,
  } as React.CSSProperties;
  const width = device === 'mobile' ? 360 : device === 'tablet' ? 660 : '100%';
  return <div className="mx-auto overflow-hidden rounded-xl border border-[#33373D] transition-all" style={{ ...style, width, maxWidth: '100%', fontFamily: tokens.bodyFont, color: 'var(--p-text)' }}>
    <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,.09)' }}><span className="font-display text-sm font-bold tracking-widest">WHELL</span><span className="font-mono text-[9px]" style={{ color: 'var(--p-muted)' }}>FIT RAT / DROP 001</span></div>
    <div className="grid md:grid-cols-2" style={{ gap: 'calc(var(--p-spacing) / 3)', padding: 'calc(var(--p-spacing) / 2)' }}>
      <div className="relative overflow-hidden" style={{ background: 'var(--p-gallery)', borderRadius: 'var(--p-radius)', minHeight: device === 'mobile' ? 250 : 340 }}>
        <img src={product.images[0] || '/images/products/fit-rat-01.webp'} alt="" className="h-full w-full object-cover mix-blend-normal" />
        <span className="absolute left-3 top-3 rounded-full px-2 py-1 font-mono text-[9px]" style={{ background: 'var(--p-accent)', color: '#101113' }}>3D · SLIDE 1</span>
        <span className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1">{['3D', 'Layers', 'Features'].map((s, i) => <span key={s} className="h-1.5 w-1.5 rounded-full" style={{ background: i === 0 ? 'var(--p-indicator)' : 'rgba(255,255,255,.35)' }} />)}</span>
      </div>
      <div className="flex flex-col justify-center py-3">
        <p className="font-mono text-[10px] uppercase tracking-[.2em]" style={{ color: 'var(--p-accent)' }}>FIT RAT · DROP 001</p>
        <h2 className="mt-3 font-display font-semibold leading-tight" style={{ fontSize: 'min(var(--p-hsize), 9vw)', fontFamily: 'var(--p-head)' }}>{product.name}</h2>
        <p className="mt-3 leading-relaxed" style={{ fontSize: 'var(--p-bsize)', color: 'var(--p-muted)' }}>{product.shortDescription || product.description}</p>
        <p className="mt-5 font-mono text-lg" style={{ color: 'var(--p-accent)' }}>{inr(product.price)}</p>
        <div className="mt-5 flex flex-wrap gap-2">{[6, 7, 8, 9, 10, 11].map(s => <span key={s} className="rounded-md border px-3 py-2 font-mono text-[10px]" style={{ borderColor: 'var(--p-btn-border)', color: 'var(--p-text)' }}>UK {s}</span>)}</div>
        <button className="mt-5 px-5 py-3 text-sm font-semibold" style={{ background: 'var(--p-btn)', color: 'var(--p-btn-text)', border: `1px solid ${tokens.buttonBorder}`, borderRadius: 'var(--p-btn-radius)' }}>Add to cart — leave a legacy</button>
        <div className="mt-6 grid grid-cols-2 gap-2">{product.features.slice(0, 2).map(f => <div key={f.id} className="p-3" style={{ background: 'var(--p-card)', borderRadius: 'var(--p-radius)' }}><p className="text-xs font-semibold">{f.title}</p><p className="mt-1 text-[10px]" style={{ color: 'var(--p-muted)' }}>{f.description}</p></div>)}</div>
      </div>
    </div>
  </div>;
}

export default function ThemeStudio() {
  const { db, saveTheme, restoreThemeVersion } = useAppStore();
  const [params, setParams] = useSearchParams();
  const productId = params.get('product') || db.products[0]?.id || '';
  const product = db.products.find(p => p.id === productId) || db.products[0];
  const theme = db.themes.find(t => t.productId === productId);
  const [tokens, setTokens] = useState<ThemeTokens>(theme?.tokens || defaultThemeTokens());
  const [undo, setUndo] = useState<ThemeTokens[]>([]);
  const [redo, setRedo] = useState<ThemeTokens[]>([]);
  const [device, setDevice] = useState('desktop');
  const [tab, setTab] = useState('colors');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedComponent, setSelectedComponent] = useState('Page background');
  const [notice, setNotice] = useState('');
  const imageRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setTokens(theme ? JSON.parse(JSON.stringify(theme.tokens)) : defaultThemeTokens()); setUndo([]); setRedo([]); }, [productId, theme?.updatedAt]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
    };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, [undo, redo]);

  const patch = (p: Partial<ThemeTokens>) => { setUndo(u => [...u.slice(-29), tokens]); setRedo([]); setTokens(t => ({ ...t, ...p })); };
  const doUndo = () => { if (!undo.length) return; setRedo(r => [tokens, ...r]); setTokens(undo[undo.length - 1]); setUndo(u => u.slice(0, -1)); };
  const doRedo = () => { if (!redo.length) return; setUndo(u => [...u, tokens]); setTokens(redo[0]); setRedo(r => r.slice(1)); };
  const extractPalette = () => {
    if (!product?.images[0]) return;
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      try { const canvas = document.createElement('canvas'); canvas.width = 60; canvas.height = 60; const ctx = canvas.getContext('2d')!; ctx.drawImage(img, 0, 0, 60, 60); const data = ctx.getImageData(0, 0, 60, 60).data;
        const colors: string[] = []; for (let i = 0; i < data.length; i += 4 * 97) colors.push(`#${[data[i], data[i + 1], data[i + 2]].map(c => c.toString(16).padStart(2, '0')).join('')}`);
        patch({ accent: colors[1] || '#E8FF65', pageBackground: colors[0] || '#101113', galleryBackground: colors[2] || '#191B1F' });
        setNotice('Palette sampled from product photograph — review contrast before publishing.');
      } catch { setNotice('Palette sampling unavailable for this image.'); }
    };
    img.src = product.images[0];
  };
  const colorField = (key: keyof ThemeTokens, label: string) => <Field label={label}><div className="flex gap-2"><input type="color" value={String(tokens[key])} onChange={e => patch({ [key]: e.target.value } as Partial<ThemeTokens>)} className="h-9 w-12" /><Input value={String(tokens[key])} onChange={e => patch({ [key]: e.target.value } as Partial<ThemeTokens>)} className="font-mono text-xs" /></div></Field>;
  const rangeField = (key: keyof ThemeTokens, label: string, min: number, max: number) => <Field label={`${label}: ${String(tokens[key])}`}><input type="range" min={min} max={max} value={Number(tokens[key])} onChange={e => patch({ [key]: Number(e.target.value) } as Partial<ThemeTokens>)} className="w-full" /></Field>;
  if (!product) return <EmptyState title="No product selected" />;
  const textContrast = contrast(tokens.primaryText, tokens.pageBackground);
  const buttonContrast = contrast(tokens.buttonText, tokens.buttonBackground);

  return <div className="animate-in">
    <PageHeader eyebrow="Creative studio / product themes" title="Product theme studio" description="Each product has an independent, scoped theme. Publishing here never changes another product page." actions={<>
      <Select value={productId} onValueChange={v => setParams({ product: v })} options={db.products.map(p => ({ value: p.id, label: p.name }))} className="w-[240px]" />
      <Tip label="Undo (Ctrl+Z)"><Button size="icon" onClick={doUndo} disabled={!undo.length}><Undo2 size={15} /></Button></Tip>
      <Tip label="Redo (Ctrl+Shift+Z)"><Button size="icon" onClick={doRedo} disabled={!redo.length}><Redo2 size={15} /></Button></Tip>
      <Button onClick={() => { setTokens(theme?.tokens ? JSON.parse(JSON.stringify(theme.tokens)) : defaultThemeTokens()); setUndo([]); setRedo([]); }}><RotateCcw size={14} /> Reset</Button>
      <Button onClick={() => setHistoryOpen(true)}>Versions</Button>
      <Button onClick={() => { saveTheme(productId, tokens, false, 'Theme draft saved'); setNotice('Draft saved. The public storefront is unchanged.'); }}><Save size={14} /> Save draft</Button>
      <Button variant="primary" onClick={() => { saveTheme(productId, tokens, true, 'Theme published'); setNotice(`${product.name} theme published. Other products are unchanged.`); }}><Send size={14} /> Publish theme</Button>
    </>} />
    {notice && <div className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-xs text-[var(--muted)]"><CheckCircle2 size={14} className="text-[var(--accent)]" />{notice}<button onClick={() => setNotice('')} className="ml-auto text-[var(--faint)]">×</button></div>}
    <div className="grid gap-4 xl:grid-cols-[290px_minmax(0,1fr)_260px]">
      <Card className="overflow-hidden"><Tabs value={tab} onValueChange={setTab}><div className="px-3 pt-3"><TabList items={[{ value: 'colors', label: 'Colour' }, { value: 'type', label: 'Type' }, { value: 'layout', label: 'Layout' }, { value: 'presets', label: 'Presets' }]} /></div>
        <div className="max-h-[720px] overflow-y-auto p-4"><TabContent value="colors" className="space-y-4 pt-0">
          {colorField('pageBackground', 'Page background')}{colorField('gradientTo', 'Gradient end')}{colorField('primaryText', 'Primary text')}{colorField('secondaryText', 'Secondary text')}{colorField('accent', 'Accent colour')}
          <Field label="Background image URL"><Input value={tokens.backgroundImage} onChange={e => patch({ backgroundImage: e.target.value })} className="text-xs" /></Field>
          <Button size="sm" onClick={extractPalette}><Droplet size={13} /> Extract palette from photo</Button>
          <div className="rounded-lg border border-[var(--border)] p-3"><p className="mb-2 text-[10px] uppercase tracking-wider text-[var(--faint)]">Contrast checker</p><div className="flex items-center justify-between text-[11px]"><span>Text / background</span><span className={textContrast >= 4.5 ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>{textContrast.toFixed(2)}:1 {textContrast >= 4.5 ? 'AA' : 'below AA'}</span></div><div className="mt-1 flex items-center justify-between text-[11px]"><span>Button text / button</span><span className={buttonContrast >= 4.5 ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>{buttonContrast.toFixed(2)}:1 {buttonContrast >= 4.5 ? 'AA' : 'below AA'}</span></div></div>
        </TabContent>
        <TabContent value="type" className="space-y-4 pt-0"><Field label="Heading font"><Select value={tokens.headingFont} onValueChange={v => patch({ headingFont: v })} options={FONTS.map(f => ({ value: f, label: f }))} /></Field><Field label="Body font"><Select value={tokens.bodyFont} onValueChange={v => patch({ bodyFont: v })} options={FONTS.map(f => ({ value: f, label: f }))} /></Field>{rangeField('headingSize', 'Heading size', 24, 80)}{rangeField('bodySize', 'Body size', 12, 24)}</TabContent>
        <TabContent value="layout" className="space-y-4 pt-0"><Field label="Mode"><Select value={tokens.mode} onValueChange={v => patch({ mode: v as ThemeTokens['mode'] })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} /></Field>{colorField('buttonBackground', 'Button background')}{colorField('buttonText', 'Button text')}{colorField('buttonBorder', 'Button border')}{colorField('galleryBackground', 'Gallery background')}{colorField('galleryArrow', 'Gallery arrow')}{colorField('galleryIndicator', 'Gallery indicator')}{colorField('cardBackground', 'Card background')}{rangeField('buttonRadius', 'Button radius', 0, 30)}{rangeField('cardRadius', 'Card radius', 0, 32)}{rangeField('sectionSpacing', 'Section spacing', 24, 120)}</TabContent>
        <TabContent value="presets" className="space-y-2 pt-0">{PRESETS.map(p => <button key={p.name} onClick={() => patch(p.tokens)} className="flex w-full items-center gap-3 rounded-lg border border-[var(--border)] p-3 text-left hover:bg-[var(--surface-2)]"><Palette size={15} /><span className="flex-1 text-xs">{p.name}</span><span className="h-5 w-5 rounded" style={{ background: p.tokens.accent }} /></button>)}<p className="pt-3 text-[10px] leading-relaxed text-[var(--faint)]">Presets are starting points. Product photographs and original sneaker designs are never recoloured.</p></TabContent>
        </div></Tabs></Card>

      <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3"><div><p className="text-xs font-semibold">Live product page preview</p><p className="text-[10px] text-[var(--faint)]">Scoped to {product.name} only</p></div><div className="flex gap-1">{[{ id: 'desktop', icon: Monitor }, { id: 'tablet', icon: Tablet }, { id: 'mobile', icon: Smartphone }].map(d => <button key={d.id} onClick={() => setDevice(d.id)} className={`rounded-md p-1.5 ${device === d.id ? 'bg-[var(--accent)] text-[#101113]' : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'}`}><d.icon size={14} /></button>)}</div></div><div ref={imageRef} className="hero-noise overflow-auto bg-[#0D0E10] p-5"><ThemePreview product={product} tokens={tokens} device={device} /></div></Card>

      <Card className="overflow-hidden"><CardHeader title="Component properties" subtitle="Selected layer" /><div className="space-y-4 p-4"><Field label="Component"><Select value={selectedComponent} onValueChange={setSelectedComponent} options={['Page background', 'Typography', 'Primary button', 'Gallery', 'Cards', 'Accent'].map(v => ({ value: v, label: v }))} /></Field>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3"><p className="font-mono text-[10px] uppercase tracking-wider text-[var(--faint)]">Scoped CSS variables</p><code className="mt-2 block whitespace-pre-wrap break-all text-[9px] leading-relaxed text-[var(--muted)]">#theme-{product.slug} {'{'}{'\n'}  --accent: {tokens.accent};{'\n'}  --bg: {tokens.pageBackground};{'\n'}  --text: {tokens.primaryText};{'\n'}{'}'}</code></div>
        {selectedComponent === 'Primary button' && <div className="space-y-3">{colorField('buttonBackground', 'Background')}{colorField('buttonText', 'Text colour')}{colorField('buttonBorder', 'Border colour')}{rangeField('buttonRadius', 'Radius', 0, 30)}</div>}
        {selectedComponent === 'Gallery' && <div className="space-y-3">{colorField('galleryBackground', 'Gallery background')}{colorField('galleryArrow', 'Arrow colour')}{colorField('galleryIndicator', 'Indicator colour')}</div>}
        {selectedComponent === 'Cards' && <div className="space-y-3">{colorField('cardBackground', 'Card background')}{rangeField('cardRadius', 'Card radius', 0, 32)}{rangeField('sectionSpacing', 'Section spacing', 24, 120)}</div>}
        {selectedComponent === 'Typography' && <div className="space-y-3"><Field label="Heading font"><Select value={tokens.headingFont} onValueChange={v => patch({ headingFont: v })} options={FONTS.map(f => ({ value: f, label: f }))} /></Field>{rangeField('headingSize', 'Heading size', 24, 80)}</div>}
        {(selectedComponent === 'Page background' || selectedComponent === 'Accent') && <div className="space-y-3">{colorField('pageBackground', 'Background')}{colorField('accent', 'Accent')}</div>}
        <div className="border-t border-[var(--border)] pt-3"><Button size="sm" className="w-full" onClick={() => { saveTheme(productId, tokens, false, 'Theme duplicated as new draft'); setNotice('Theme copied to draft. Publish when ready.'); }}><Copy size={13} /> Duplicate theme</Button></div>
        <p className="text-[10px] leading-relaxed text-[var(--faint)]">Theme status: <Badge tone={theme?.status === 'PUBLISHED' ? 'success' : 'warning'}>{theme?.status || 'NONE'}</Badge></p>
        {buttonContrast < 4.5 && <p className="flex gap-2 rounded-lg border border-[rgba(245,158,11,.25)] p-2 text-[10px] text-[#F59E0B]"><AlertTriangle size={12} className="shrink-0" />Button contrast is below WCAG AA. Adjust before publishing.</p>}
      </div></Card>
    </div>
    <Modal open={historyOpen} onOpenChange={setHistoryOpen} title="Theme version history" description={`Versions for ${product.name} only`} footer={<Button onClick={() => setHistoryOpen(false)}>Close</Button>}>
      <div className="space-y-2">{theme?.versions.map(v => <div key={v.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"><div><p className="text-xs font-medium">{v.label}</p><p className="font-mono text-[10px] text-[var(--faint)]">{new Date(v.at).toLocaleString('en-IN')} · accent {v.tokens.accent}</p></div><Button size="sm" onClick={() => { restoreThemeVersion(productId, v.id); setHistoryOpen(false); setNotice('Version restored as draft. Publish to make it live.'); }}>Restore</Button></div>)}</div>
    </Modal>
  </div>;
}
