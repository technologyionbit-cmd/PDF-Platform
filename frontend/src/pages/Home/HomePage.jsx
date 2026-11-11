import '../../styles/home.css';
import HeroArt from '../../components/illustrations/HeroArt';
import ToolArt from '../../components/illustrations/ToolArt';
import ToolCard from '../../components/tools/ToolCard';
import ToolGallery from '../../components/tools/ToolGallery';
import Icon from '../../components/common/Icon';
import { Link } from '../../lib/router';
import { getTool, POPULAR_TOOL_IDS, TOOL_COUNT, CATEGORIES } from '../../config/tools';
import { useAuth } from '../../context/AuthContext';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { useT } from '../../i18n';
import { toolText } from '../../i18n/tools';

const STEPS = [{ art: 'merge-pdf', key: 'pick' }, { art: 'jpg-to-pdf', key: 'add' }, { art: 'compress-pdf', key: 'download' }];
const BENEFITS = [{ icon: 'layers', key: 'tools' }, { icon: 'folder', key: 'files' }, { icon: 'devices', key: 'screens' }, { icon: 'shield-check', key: 'private' }];
const PRIVACY = ['storage', 'downloads', 'session', 'passwords', 'delete', 'office'];
const FAQ = ['account', 'types', 'where', 'unavailable', 'editText', 'limit'];

export default function HomePage() {
  const t = useT();
  useDocumentTitle('');
  const { user } = useAuth();
  const popular = POPULAR_TOOL_IDS.map(getTool);
  return (
    <div className="home">
      {/* Hero */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true" /> {t('home.eyebrow', { count: TOOL_COUNT })}</p>
            <h1 id="hero-title">{t('home.title')}</h1>
            <p className="hero-lead">{t('home.lead')}</p>
            <div className="hero-actions">
              <Link to="/#tools" className="btn btn-primary btn-lg">{t('home.explore')} <Icon name="arrow-right" size={18} /></Link>
              {user ? (
                <Link to="/dashboard" className="btn btn-secondary btn-lg"><Icon name="grid" size={18} /> {t('home.goDashboard')}</Link>
              ) : (
                <Link to="/register" className="btn btn-secondary btn-lg">{t('home.createAccount')}</Link>
              )}
            </div>
            <ul className="hero-quick" aria-label={t('home.popularLabel')}>
              {popular.slice(0, 4).map((tool) => (
                <li key={tool.id}><Link to={`/tools/${tool.id}`} className="quick-chip">{toolText(t, tool)} <Icon name="arrow-right" size={15} /></Link></li>
              ))}
            </ul>
          </div>
          <div className="hero-visual">
            <HeroArt />
          </div>
        </div>
      </section>

      {/* Popular */}
      <section className="section" aria-labelledby="popular-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">{t('home.popularKicker')}</p>
            <h2 id="popular-title">{t('home.popularTitle')}</h2>
          </div>
          <div className="tool-grid tool-grid-featured">
            {popular.map((tool) => <ToolCard key={tool.id} tool={tool} size="lg" />)}
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="section section-tinted" id="tools" aria-labelledby="tools-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">{t('gallery.all')}</p>
            <h2 id="tools-title">{t('home.galleryTitle', { tools: TOOL_COUNT, categories: CATEGORIES.length })}</h2>
            <p>{t('home.galleryLead')}</p>
          </div>
          <ToolGallery headingLevel={3} />
        </div>
      </section>

      {/* How it works */}
      <section className="section" id="how-it-works" aria-labelledby="how-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">{t('footer.howItWorks')}</p>
            <h2 id="how-title">{t('home.howTitle')}</h2>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.key} className="step">
                <span className="step-art"><ToolArt toolId={s.art} size={120} /></span>
                <span className="step-num" aria-hidden="true">{i + 1}</span>
                <h3>{t(`home.step.${s.key}.title`)}</h3>
                <p>{t(`home.step.${s.key}.text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Benefits */}
      <section className="section section-tinted" aria-labelledby="benefits-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">{t('home.whyKicker')}</p>
            <h2 id="benefits-title">{t('home.whyTitle')}</h2>
          </div>
          <ul className="benefits">
            {BENEFITS.map((b) => (
              <li key={b.key} className="benefit">
                <span className="benefit-icon"><Icon name={b.icon} size={22} /></span>
                <h3>{t(`home.benefit.${b.key}.title`, { count: TOOL_COUNT })}</h3>
                <p>{t(`home.benefit.${b.key}.text`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Privacy */}
      <section className="section" id="privacy" aria-labelledby="privacy-title">
        <div className="container privacy-grid">
          <div>
            <p className="section-kicker">{t('footer.privacy')}</p>
            <h2 id="privacy-title">{t('home.privacyTitle')}</h2>
            <p className="privacy-lead">{t('home.privacyLead')}</p>
            <span className="privacy-art" aria-hidden="true"><ToolArt toolId="protect-pdf" size={200} /></span>
          </div>
          <ul className="check-list">
            {PRIVACY.map((key) => (
              <li key={key}><Icon name="check-circle" size={20} /> <span>{t(`home.privacy.${key}`)}</span></li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section className="section section-tinted" id="faq" aria-labelledby="faq-title">
        <div className="container faq-wrap">
          <div className="section-head">
            <p className="section-kicker">{t('footer.faq')}</p>
            <h2 id="faq-title">{t('home.faqTitle')}</h2>
          </div>
          <div className="faq">
            {FAQ.map((key) => (
              <details key={key} className="faq-item">
                <summary><span>{t(`home.faq.${key}.q`)}</span><Icon name="chevron-down" size={18} className="faq-caret" /></summary>
                <p>{t(`home.faq.${key}.a`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="section">
        <div className="container">
          <div className="cta-band">
            <div>
              <h2>{t('home.ctaTitle')}</h2>
              <p>{t('home.ctaText')}</p>
            </div>
            <div className="cta-actions">
              <Link to="/tools" className="btn btn-on-dark btn-lg">{t('home.ctaBrowse')} <Icon name="arrow-right" size={18} /></Link>
              {!user && <Link to="/register" className="btn btn-outline-on-dark btn-lg">{t('nav.signup')}</Link>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
