import { useT } from '../i18n-context'
import { formatProPriceLabel } from '../lib/billing'
import { APP_NAME, BRAND_FAMILY_MARK, TRIAL_DAYS } from '../lib/brand'
import { goToPublicRoute } from '../lib/app-route'
import { btnGhost, btnPrimary } from '../lib/ui'
import { LanguageSelect } from './LanguageSelect'

type LandingPageProps = {
  onEnter: (options?: { create?: boolean }) => void
}

export function LandingPage({ onEnter }: LandingPageProps) {
  const t = useT()
  const price = formatProPriceLabel(t)

  return (
    <div className="landing min-h-dvh bg-paper text-ink">
      <header className="landing-nav absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4 sm:px-8">
        <p className="font-display text-xl font-bold tracking-tight text-cream sm:text-2xl">{APP_NAME}</p>
        <div className="flex items-center gap-2">
          <LanguageSelect tone="onDark" className="shrink-0" />
          <button type="button" className={btnGhost('border-white/25 bg-white/10 text-cream hover:border-cream')} onClick={() => onEnter()}>
            {t('landing.enter')}
          </button>
          <button type="button" className={btnPrimary('hidden sm:inline-flex')} onClick={() => onEnter({ create: true })}>
            {t('landing.tryDays', { n: TRIAL_DAYS })}
          </button>
        </div>
      </header>

      <section className="landing-hero relative isolate min-h-dvh overflow-hidden pt-20 sm:pt-24">
        <div className="landing-hero-bg absolute inset-0 -z-10" aria-hidden="true" />

        <div className="mx-auto grid min-h-[calc(100dvh-5rem)] w-full max-w-6xl items-center gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10 lg:py-14">
          <div className="landing-hero-copy relative z-10 max-w-xl lg:max-w-none">
            <p className="font-display text-4xl font-bold tracking-tight text-cream sm:text-6xl lg:text-7xl">
              {APP_NAME}
            </p>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-cream sm:text-3xl lg:text-4xl">
              {t('landing.heroTitle')}
            </h1>
            <p className="mt-3 max-w-md text-base text-cream/80 sm:text-lg">
              {t('landing.heroBody', { tagline: t('brand.appTagline'), n: TRIAL_DAYS })}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button
                type="button"
                className={btnPrimary('min-w-[10.5rem] px-5 py-3 text-base')}
                onClick={() => onEnter({ create: true })}
              >
                {t('landing.tryDaysFree', { n: TRIAL_DAYS })}
              </button>
              <a
                href="#precios"
                className={btnGhost(
                  'min-w-[10.5rem] border-white/30 bg-white/10 px-5 py-3 text-base text-cream hover:border-cream',
                )}
              >
                {t('landing.seePro', { price })}
              </a>
            </div>
          </div>

          <PosHeroVisual />
        </div>
      </section>

      <section className="landing-section mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{t('landing.madeForCounter')}</h2>
        <p className="mt-3 max-w-2xl text-muted sm:text-lg">{t('landing.madeForCounterBody')}</p>
        <ul className="mt-10 grid gap-8 sm:grid-cols-3">
          {[
            { title: t('landing.featureCash'), body: t('landing.featureCashBody') },
            { title: t('landing.featureTeam'), body: t('landing.featureTeamBody') },
            { title: t('landing.featureNumbers'), body: t('landing.featureNumbersBody') },
          ].map((item) => (
            <li key={item.title} className="landing-reveal border-t border-line pt-5">
              <h3 className="text-lg font-bold tracking-tight">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-y border-line bg-cream/60">
        <div className="landing-section mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{t('landing.stepsTitle')}</h2>
          <p className="mt-3 max-w-xl text-muted sm:text-lg">{t('landing.stepsBody')}</p>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3">
            {[
              {
                step: '1',
                title: t('landing.step1'),
                body: t('landing.step1Body', { n: TRIAL_DAYS }),
              },
              {
                step: '2',
                title: t('landing.step2'),
                body: t('landing.step2Body'),
              },
              {
                step: '3',
                title: t('landing.step3'),
                body: t('landing.step3Body'),
              },
            ].map((item) => (
              <li key={item.step} className="landing-reveal">
                <span className="font-display text-4xl font-bold text-brand">{item.step}</span>
                <h3 className="mt-2 text-lg font-bold tracking-tight">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">{item.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="precios" className="landing-section mx-auto max-w-6xl scroll-mt-8 px-5 py-16 sm:px-8 sm:py-24">
        <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{t('landing.pricingTitle')}</h2>
        <p className="mt-3 max-w-xl text-muted sm:text-lg">{t('landing.pricingBody', { n: TRIAL_DAYS })}</p>

        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <article className="landing-reveal flex flex-col rounded-2xl border border-line bg-card p-6 shadow-panel sm:p-8">
            <h3 className="text-xl font-bold tracking-tight">{t('landing.trialTitle')}</h3>
            <p className="mt-1 text-3xl font-bold tracking-tight">{t('landing.trialDays', { n: TRIAL_DAYS })}</p>
            <p className="mt-2 text-sm text-muted">{t('landing.trialBody')}</p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm text-ink">
              <li>{t('landing.trialBullet1')}</li>
              <li>{t('landing.trialBullet2')}</li>
              <li>{t('landing.trialBullet3')}</li>
              <li>{t('landing.trialBullet4')}</li>
            </ul>
            <button type="button" className={btnGhost('mt-8 w-full')} onClick={() => onEnter({ create: true })}>
              {t('landing.startTrial', { n: TRIAL_DAYS })}
            </button>
          </article>

          <article className="landing-reveal landing-plan-pro relative flex flex-col overflow-hidden rounded-2xl border border-brand bg-brand p-6 text-cream shadow-panel sm:p-8">
            <p className="text-sm font-semibold tracking-wide text-cream/80 uppercase">{t('landing.subLabel')}</p>
            <h3 className="mt-1 text-xl font-bold tracking-tight">Pro</h3>
            <p className="mt-1 text-3xl font-bold tracking-tight">{price}</p>
            <p className="mt-2 text-sm text-cream/80">{t('landing.proBody')}</p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm text-cream">
              <li>{t('landing.proBullet1')}</li>
              <li>{t('landing.proBullet2')}</li>
              <li>{t('landing.proBullet3')}</li>
              <li>{t('landing.proBullet4')}</li>
              <li>{t('landing.proBullet5')}</li>
            </ul>
            <button
              type="button"
              className="mt-8 inline-flex w-full items-center justify-center rounded-xl bg-cream px-3.5 py-2.5 font-bold text-brand-dark transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
              onClick={() => onEnter({ create: true })}
            >
              {t('landing.startThenPro')}
            </button>
          </article>
        </div>
      </section>

      <section className="landing-cta relative overflow-hidden border-t border-line">
        <div className="landing-cta-bg absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto flex max-w-6xl flex-col items-start gap-5 px-5 py-16 sm:px-8 sm:py-20">
          <p className="font-display text-3xl font-bold tracking-tight text-cream sm:text-5xl">
            {t('landing.ctaTitle')}
          </p>
          <p className="max-w-lg text-cream/80 sm:text-lg">
            {t('landing.ctaBody', { brand: BRAND_FAMILY_MARK, app: APP_NAME, n: TRIAL_DAYS })}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-xl bg-cream px-5 py-3 font-bold text-brand-dark transition-colors hover:bg-white"
              onClick={() => onEnter({ create: true })}
            >
              {t('landing.tryDaysFree', { n: TRIAL_DAYS })}
            </button>
            <button
              type="button"
              className={btnGhost('border-white/30 bg-transparent px-5 py-3 text-cream hover:border-cream')}
              onClick={() => onEnter()}
            >
              {t('landing.haveAccount')}
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-line px-5 py-8 text-sm text-muted sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-display text-base font-bold text-ink">{APP_NAME}</p>
          <p>
            {BRAND_FAMILY_MARK} · {t('brand.appTagline')}
          </p>
          <button type="button" className="text-left text-brand hover:underline sm:text-right" onClick={() => goToPublicRoute('app')}>
            {t('landing.enterSystem')}
          </button>
        </div>
      </footer>
    </div>
  )
}

function PosHeroVisual() {
  const t = useT()
  return (
    <div className="landing-pos relative w-full min-w-0" aria-hidden="true">
      <div className="landing-pos-frame relative mx-auto w-full max-w-xl lg:max-w-none">
        <div className="landing-pos-glow absolute -inset-6 rounded-[2rem] opacity-70" />
        <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-ink/40 shadow-panel backdrop-blur-sm">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <span className="font-display text-sm font-bold text-cream">{APP_NAME}</span>
            <span className="rounded-full bg-brand/40 px-2.5 py-0.5 text-[11px] font-semibold text-cream">
              {t('landing.openRegister')}
            </span>
          </div>
          <div className="grid grid-cols-[1.1fr_0.9fr] gap-3 p-3 sm:p-4">
            <div className="grid grid-cols-2 content-start gap-2">
              {['Café', 'Medialuna', 'Jugo', 'Tostado', 'Agua', 'Cookie'].map((name, i) => (
                <div
                  key={name}
                  className="landing-pos-tile rounded-xl border border-white/10 bg-white/10 px-2.5 py-3"
                  style={{ animationDelay: `${0.12 * i}s` }}
                >
                  <p className="text-xs font-semibold text-cream sm:text-sm">{name}</p>
                  <p className="mt-1 text-[11px] text-cream/60">
                    ${(800 + i * 350).toLocaleString('es-AR')}
                  </p>
                </div>
              ))}
            </div>
            <div className="flex flex-col rounded-xl border border-white/10 bg-paper/95 p-3 text-ink">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t('landing.ticket')}</p>
              <ul className="mt-3 flex-1 space-y-2 text-sm">
                <li className="flex justify-between gap-2">
                  <span>Café × 2</span>
                  <span>$2.300</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>Medialuna</span>
                  <span>$1.150</span>
                </li>
                <li className="flex justify-between gap-2 text-muted">
                  <span>{t('common.discount')} 10%</span>
                  <span>−$345</span>
                </li>
              </ul>
              <div className="border-t border-line pt-3">
                <div className="flex items-end justify-between">
                  <span className="text-sm text-muted">{t('common.total')}</span>
                  <strong className="font-display text-2xl tracking-tight text-brand">$3.105</strong>
                </div>
                <div className="mt-3 h-10 rounded-xl bg-brand text-center text-sm font-bold leading-10 text-white">
                  {t('landing.charge')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
