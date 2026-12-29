import Link from "next/link";

const examples = [
  { number: "01", title: "Portraits, with a lighter touch", text: "Bring back detail and balance the light while keeping the character of the original." },
  { number: "02", title: "Built around the original", text: "The aim is a careful edit that keeps the feeling of the photograph." },
  { number: "03", title: "Simple controls", text: "Start with a small set of adjustments, then compare the result with your source." },
];

export default function Home() {
  return (
    <main>
      <header className="topbar wrap">
        <Link className="brand" href="/" aria-label="AI Photo Enhanced home"><span className="brand-mark">✳</span> photo enhanced</Link>
        <nav className="nav-links" aria-label="Main navigation"><a href="#how-it-works">How it works</a><a href="#privacy">Your photos</a></nav>
        <div className="nav-actions"><Link className="text-link" href="/login">Sign in</Link><Link className="button button-dark button-small" href="/studio">Open editor <span>↗</span></Link></div>
      </header>

      <section className="hero wrap">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> A calmer way to restore a photo</p>
          <h1>Good photos<br />deserve <em>another look.</em></h1>
          <p className="hero-lede">Bring out the light, recover small details, and keep the feeling that made you save the photo in the first place.</p>
          <div className="hero-actions"><Link className="button button-dark" href="/studio">Try the editor <span>↗</span></Link><a className="quiet-link" href="#how-it-works">See how it works <span>↓</span></a></div>
          <p className="microcopy">AI Photo Enhanced · App concept preview</p>
        </div>
        <div className="hero-art" aria-label="Abstract photographic light study">
          <div className="art-sun" /><div className="art-hill art-hill-back" /><div className="art-hill art-hill-front" />
          <div className="art-caption"><span>LIGHT STUDY № 01</span><span>SOFTEN / RESTORE</span></div>
          <div className="art-note">Keep the<br />moment.</div>
        </div>
      </section>

      <section className="trust-strip wrap"><span>MADE FOR THE PHOTOS YOU KEEP</span><div><i />Old scans <i />Everyday portraits <i />Travel memories</div></section>

      <section className="features wrap" id="how-it-works">
        <div className="section-heading"><p className="eyebrow">A SMALL STUDIO FOR YOUR PHOTOS</p><h2>Make a little room<br />for the details.</h2></div>
        <div className="feature-list">{examples.map((item) => <article className="feature" key={item.number}><span className="feature-number">{item.number}</span><div><h3>{item.title}</h3><p>{item.text}</p></div><span className="feature-arrow">↗</span></article>)}</div>
      </section>

      <section className="privacy-band" id="privacy"><div className="wrap privacy-inner"><span className="privacy-icon">◌</span><div><p className="eyebrow">BEFORE CLOUD EDITING</p><h2>Clear choices first.</h2><p>This is an early app preview. Photo uploads and cloud processing are not active; storage and deletion options will be defined before they are enabled.</p></div><Link className="quiet-link" href="/studio">View the preview <span>↗</span></Link></div></section>
      <footer className="footer wrap"><Link className="brand" href="/"><span className="brand-mark">✳</span> photo enhanced</Link><span>Thoughtful tools for the photos that matter.</span><div><Link href="/login">Account</Link><a href="#privacy">Privacy</a></div></footer>
    </main>
  );
}
