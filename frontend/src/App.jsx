import { Routes, Route } from "react-router-dom";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import {
  ShieldCheck,
  LockKeyhole,
  FileCheck,
  Users,
  ArrowUpRight,
  ArrowRight,
  Fingerprint,
  Shield,
  Clock3,
  Menu,
  X,
} from "lucide-react";

import { useState } from "react";
import "./App.css";

function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="landing-page">
      {/* Navigation */}
      <nav className="navbar">
        <a href="#" className="brand">
          <span className="brand-icon">
            <ShieldCheck size={23} />
          </span>
          <span>TrustVault</span>
        </a>

        <div className={`nav-links ${menuOpen ? "nav-open" : ""}`}>
          <a href="#features" onClick={() => setMenuOpen(false)}>
            Features
          </a>
          <a href="#security" onClick={() => setMenuOpen(false)}>
            Security
          </a>
          <a href="#about" onClick={() => setMenuOpen(false)}>
            About
          </a>
        </div>

        <div className="nav-actions">
          <a href="/login" className="nav-login">
            Log in
          </a>
          <a href="/register" className="nav-cta">
            Get started <ArrowUpRight size={16} />
          </a>
        </div>

        <button
          className="menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation"
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
      </nav>

      {/* Hero */}
      <section className="hero-section" id="about">
        <div className="hero-content">
          <div className="eyebrow">
            <span className="eyebrow-dot"></span>
            YOUR PRIVATE DIGITAL SPACE
          </div>

          <h1>
            Your documents.
            <br />
            <span>Your trust.</span>
            <br />
            Our priority.
          </h1>

          <p className="hero-description">
            Keep your important documents protected, share them
            with confidence, and stay in control of who has access.
          </p>

          <div className="hero-buttons">
            <a href="/register" className="primary-button">
              Create your vault <ArrowUpRight size={18} />
            </a>
            <a href="#features" className="secondary-button">
              Explore features <ArrowRight size={17} />
            </a>
          </div>

          <div className="hero-trust">
            <ShieldCheck size={17} />
            <span>Private storage. Controlled access. Complete visibility.</span>
          </div>
        </div>

        {/* Vault illustration */}
        <div className="vault-visual">
          <div className="vault-glow"></div>

          <div className="vault-orbit orbit-one"></div>
          <div className="vault-orbit orbit-two"></div>

          <div className="vault-card">
            <div className="vault-top">
              <span>TRUSTVAULT</span>
              <ShieldCheck size={21} />
            </div>

            <div className="vault-circle">
              <div className="vault-inner">
                <LockKeyhole size={55} strokeWidth={1.3} />
              </div>
            </div>

            <div className="vault-bottom">
              <div>
                <span className="vault-caption">YOUR PRIVATE SPACE</span>
                <h3>Secure by design.</h3>
              </div>
              <Fingerprint size={36} strokeWidth={1.2} />
            </div>
          </div>

          
        </div>
      </section>

      {/* Trust strip */}
      <section className="trust-strip" id="security">
        <div>
          <Shield size={21} />
          <span>Server-side access control</span>
        </div>
        <div>
          <LockKeyhole size={21} />
          <span>Private document storage</span>
        </div>
        <div>
          <FileCheck size={21} />
          <span>Auditable document activity</span>
        </div>
      </section>

      {/* Features */}
      <section className="features-section" id="features">
        <div className="section-heading">
          <span className="section-label">THE TRUSTVAULT EXPERIENCE</span>
          <h2>
            More than storage.
            <br />
            <em>It's control.</em>
          </h2>
          <p>
            Your documents deserve more than a place to live.
            They deserve a space where access is intentional.
          </p>
        </div>

        <div className="feature-grid">
          <article className="feature-card">
            <div className="feature-icon">
              <LockKeyhole size={25} />
            </div>
            <span className="feature-number">01</span>
            <h3>Private storage</h3>
            <p>
              Keep your documents in private storage and
              manage them from one secure workspace.
            </p>
          </article>

          <article className="feature-card featured-card">
            <div className="feature-icon">
              <Users size={25} />
            </div>
            <span className="feature-number">02</span>
            <h3>Controlled sharing</h3>
            <p>
              Share documents with registered users and
              choose whether they can view or download.
            </p>
          </article>

          <article className="feature-card">
            <div className="feature-icon">
              <Clock3 size={25} />
            </div>
            <span className="feature-number">03</span>
            <h3>Access accountability</h3>
            <p>
              Review document activity through an
              audit trail designed to detect tampering.
            </p>
          </article>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="closing-section">
        <div>
          <span className="section-label">YOUR DOCUMENTS, YOUR RULES</span>
          <h2>A more thoughtful way to protect what matters.</h2>
        </div>
        <a href="/register" className="closing-button">
          Enter TrustVault <ArrowUpRight size={18} />
        </a>
      </section>

      {/* Footer */}
      <footer className="footer">
        <a href="#" className="brand footer-brand">
          <span className="brand-icon">
            <ShieldCheck size={20} />
          </span>
          <span>TrustVault</span>
        </a>
        <p>Designed for privacy. Built for trust.</p>
        <span>© 2026 TrustVault</span>
      </footer>
    </main>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/dashboard" element={<Dashboard />} />
    </Routes>
  );
}

export default App;
