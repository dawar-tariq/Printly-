import Link from 'next/link';
import { SnowyCard } from '@/components/SnowyCard';
import { SeasonalSnow } from '@/components/SeasonalSnow';

export const metadata = { title: 'Winter preview · Printly', robots: { index: false, follow: false } };
export default function WinterPreview() {
  return <main className="min-h-screen bg-[#fcfaf7] text-slate-900">
    <SeasonalSnow preview />
    <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-7">
      <Link href="/" className="text-2xl font-black tracking-tight">printly<span className="text-orange-600">.</span></Link>
      <span className="rounded-full border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-bold text-orange-800">WINTER PREVIEW</span>
    </header>
    <section className="relative mx-4 overflow-hidden rounded-[32px] bg-[#102e2c] px-7 py-20 text-center text-white sm:mx-8 sm:py-28">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-bold tracking-[.24em] text-emerald-100/80">A LITTLE WINTER MAGIC</p>
        <h1 className="mt-7 text-5xl font-extrabold leading-[1.08] tracking-tight sm:text-7xl">Warm wishes.<br /><span className="text-[#f9bc7b]">Fresh prints.</span></h1>
        <p className="mx-auto mt-7 max-w-md text-base leading-7 text-emerald-50/75">Move your cursor, or swipe on your phone, and watch the snow drift with you. Your files, payments and orders work just as before.</p>
        <Link href="#winter-details" className="mt-9 inline-flex min-h-12 items-center rounded-full bg-orange-500 px-7 font-bold text-white hover:bg-orange-600">Feel the snowfall <span aria-hidden="true" className="ml-3">↗</span></Link>
        <p className="mt-5 text-xs text-emerald-100/60">Design preview only · No order or payment is created</p>
      </div>
    </section>
    <section id="winter-details" className="mx-auto grid max-w-5xl gap-5 px-6 py-12 sm:grid-cols-3">
      {[['01', 'Gentle by design', 'Layers of snow follow your movement with a soft, natural drift. Buttons and scrolling still work.'], ['02', 'Your choice', 'Turn snow off anytime. Your preference stays on this device.'], ['03', 'Business as usual', 'No checkout changes. No festive effects on printed documents.']].map(([n,title,copy])=><article key={n} className="rounded-2xl border border-stone-200 bg-white p-6"><span className="text-xs font-bold text-orange-700">{n} / WINTER AT PRINTLY</span><h2 className="mt-4 text-lg font-extrabold">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-500">{copy}</p></article>)}
    </section>
    <section className="mx-auto max-w-md px-6 pb-16 pt-6">
      <p className="mb-8 text-center text-sm text-slate-600">Brush the snow off the card’s top edge. It settles back after a few seconds.</p>
      <SnowyCard enabled className="rounded-3xl border border-stone-200 bg-white p-8 shadow-xl shadow-stone-200/40">
        <span className="text-xs font-bold tracking-widest text-orange-700">INTERACTIVE CARD PREVIEW</span>
        <h2 className="mt-5 text-3xl font-extrabold tracking-tight">Welcome back.</h2>
        <p className="mt-2 text-sm text-slate-500">A little winter on your workspace.</p>
        <div className="mt-7 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-slate-400">Email · preview only</div>
        <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-slate-400">Password · preview only</div>
        <p className="mt-5 text-xs leading-5 text-slate-500">No credentials needed. The real sign-in form stays clear and fully usable.</p>
      </SnowyCard>
    </section>
    <p className="px-6 pb-12 text-center text-xs text-slate-500">Animation respects your device’s reduced-motion setting. Preview available at any time of year.</p>
  </main>;
}
