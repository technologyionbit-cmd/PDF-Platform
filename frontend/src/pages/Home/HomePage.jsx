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

const STEPS = [
  { art: 'merge-pdf', title: 'Pick a tool', text: 'Choose one of the tools – each has its own page with the settings it needs.' },
  { art: 'jpg-to-pdf', title: 'Add your files', text: 'Drop files onto the page or browse. Reorder, remove or replace them before you start.' },
  { art: 'compress-pdf', title: 'Download the result', text: 'Get the finished file straight away. It also stays in My Files until you delete it.' },
];

const BENEFITS = [
  { icon: 'layers', title: `${TOOL_COUNT} focused tools`, text: 'Organize, optimize, convert, edit and secure PDFs without switching apps.' },
  { icon: 'folder', title: 'Your files in one place', text: 'Results are saved to My Files, with a processing history and notifications.' },
  { icon: 'devices', title: 'Works on any screen', text: 'The same tools on desktop, tablet and phone, in light or dark mode.' },
  { icon: 'shield-check', title: 'Private by design', text: 'Only you can download your files. Sessions use secure, HttpOnly cookies.' },
];

const PRIVACY = [
  'Processed files are stored in private server storage, not in a public folder.',
  'Downloads are checked against your account – nobody else can fetch your files.',
  'Your session lives in an HttpOnly cookie that page scripts cannot read.',
  'Passwords are stored as hashes, never in plain text.',
  'You can delete any file from My Files at any time.',
  'Office conversions (Word, Excel, PowerPoint) are performed by an external conversion service when that service is enabled on the server.',
];

const FAQ = [
  { q: 'Do I need an account?', a: 'Yes. Processing runs on your account so that results can be saved privately to My Files and listed in your history. You can browse every tool without one.' },
  { q: 'Which file types can I use?', a: 'PDF for most tools, plus JPG and PNG images, Word (.doc, .docx), Excel (.xls, .xlsx) and PowerPoint (.pptx) for the conversion tools. Each tool page lists exactly what it accepts.' },
  { q: 'Where do my processed files go?', a: 'You download the result directly from the tool page. A copy is kept in My Files on your dashboard until you delete it.' },
  { q: 'Why does a tool say it is unavailable?', a: 'Some tools rely on extra server components, such as a PDF rendering engine or a document conversion service. If one is not configured on this server, the tool tells you instead of failing silently.' },
  { q: 'Can I change the text that is already in a PDF?', a: 'Yes – Edit PDF Text lets you click existing text and change it. To add new text, shapes, images or drawings, use Edit PDF.' },
  { q: 'Is there a file size limit?', a: 'Yes. The server sets upload limits per file type. If a file is too large, the tool says so in its error message (usually including the limit).' },
];

export default function HomePage() {
  useDocumentTitle('');
  const { user } = useAuth();
  const popular = POPULAR_TOOL_IDS.map(getTool);
  return (
    <div className="home">
      {/* Hero */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true" /> {TOOL_COUNT} PDF tools in one workspace</p>
            <h1 id="hero-title">Every PDF task, finished in one place.</h1>
            <p className="hero-lead">
              Merge, split, compress, convert, edit and sign documents online – each tool on its own clear page,
              with your results saved to your account.
            </p>
            <div className="hero-actions">
              <Link to="/#tools" className="btn btn-primary btn-lg">Explore all tools <Icon name="arrow-right" size={18} /></Link>
              {user ? (
                <Link to="/dashboard" className="btn btn-secondary btn-lg"><Icon name="grid" size={18} /> Go to dashboard</Link>
              ) : (
                <Link to="/register" className="btn btn-secondary btn-lg">Create an account</Link>
              )}
            </div>
            <ul className="hero-quick" aria-label="Popular tools">
              {popular.slice(0, 4).map((t) => (
                <li key={t.id}><Link to={`/tools/${t.id}`} className="quick-chip">{t.name} <Icon name="arrow-right" size={15} /></Link></li>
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
            <p className="section-kicker">Most used</p>
            <h2 id="popular-title">Start with a popular tool</h2>
          </div>
          <div className="tool-grid tool-grid-featured">
            {popular.map((t) => <ToolCard key={t.id} tool={t} size="lg" />)}
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="section section-tinted" id="tools" aria-labelledby="tools-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">All tools</p>
            <h2 id="tools-title">{TOOL_COUNT} tools, {CATEGORIES.length} categories</h2>
            <p>Find a tool by name or browse by what you want to do.</p>
          </div>
          <ToolGallery headingLevel={3} />
        </div>
      </section>

      {/* How it works */}
      <section className="section" id="how-it-works" aria-labelledby="how-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">How it works</p>
            <h2 id="how-title">Three steps, no learning curve</h2>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="step">
                <span className="step-art"><ToolArt toolId={s.art} size={120} /></span>
                <span className="step-num" aria-hidden="true">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Benefits */}
      <section className="section section-tinted" aria-labelledby="benefits-title">
        <div className="container">
          <div className="section-head">
            <p className="section-kicker">Why Fileaholic</p>
            <h2 id="benefits-title">Built for getting documents done</h2>
          </div>
          <ul className="benefits">
            {BENEFITS.map((b) => (
              <li key={b.title} className="benefit">
                <span className="benefit-icon"><Icon name={b.icon} size={22} /></span>
                <h3>{b.title}</h3>
                <p>{b.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Privacy */}
      <section className="section" id="privacy" aria-labelledby="privacy-title">
        <div className="container privacy-grid">
          <div>
            <p className="section-kicker">Privacy &amp; security</p>
            <h2 id="privacy-title">Your files stay yours</h2>
            <p className="privacy-lead">How Fileaholic handles your documents today – stated plainly, without promises it can’t keep.</p>
            <span className="privacy-art" aria-hidden="true"><ToolArt toolId="protect-pdf" size={200} /></span>
          </div>
          <ul className="check-list">
            {PRIVACY.map((p) => (
              <li key={p}><Icon name="check-circle" size={20} /> <span>{p}</span></li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section className="section section-tinted" id="faq" aria-labelledby="faq-title">
        <div className="container faq-wrap">
          <div className="section-head">
            <p className="section-kicker">FAQ</p>
            <h2 id="faq-title">Questions, answered</h2>
          </div>
          <div className="faq">
            {FAQ.map((f) => (
              <details key={f.q} className="faq-item">
                <summary><span>{f.q}</span><Icon name="chevron-down" size={18} className="faq-caret" /></summary>
                <p>{f.a}</p>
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
              <h2>Ready when your documents are.</h2>
              <p>Pick a tool and drop in your first file.</p>
            </div>
            <div className="cta-actions">
              <Link to="/tools" className="btn btn-on-dark btn-lg">Browse tools <Icon name="arrow-right" size={18} /></Link>
              {!user && <Link to="/register" className="btn btn-outline-on-dark btn-lg">Sign up</Link>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
