

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import api from "../services/api";
import "./Login.css";

function Login() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!error && !success) return;

    const timer = setTimeout(() => {
      setError("");
      setSuccess("");
    }, 4000);

    return () => clearTimeout(timer);
  }, [error, success]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });

    setError("");
    setSuccess("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    const email = formData.email.trim();

    if (!email) {
      setError("Please enter your email address.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    if (!emailRegex.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (!formData.password) {
      setError("Please enter your password.");
      return;
    }

    try {
      setLoading(true);

      const response = await api.post("/auth/login", {
        email,
        password: formData.password,
      });

      if (response.data.success) {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to log in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-visual">
        <Link to="/" className="auth-brand">
          <ShieldCheck size={25} />
          <span>TrustVault</span>
        </Link>

        <div className="auth-visual-content">
          <span className="section-label">YOUR PRIVATE DIGITAL SPACE</span>
          <h1>
            Welcome back
            <br />
            to your <em>private space.</em>
          </h1>
          <p>
            Your documents are right where you left them.
            Sign in to access your vault and stay in control.
          </p>

          <div className="auth-visual-icon">
            <LockKeyhole size={58} strokeWidth={1.2} />
          </div>
        </div>

        <p className="auth-visual-footer">
          Private storage. Controlled access. Complete visibility.
        </p>
      </section>

      <section className="auth-form-section">
        <Link to="/" className="auth-back-link">
          <ArrowLeft size={16} />
          Back to home
        </Link>

        <div className="auth-form-container">
          <span className="section-label">ACCOUNT ACCESS</span>
          <h2>Sign in</h2>
          <p className="auth-subtitle">
            Enter your credentials to access your TrustVault account.
          </p>

          <form
            className="auth-form"
            onSubmit={handleLogin}
            noValidate
          >
            <div className="auth-field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
              />
            </div>

            <div className="auth-field">
              <label htmlFor="password">Password</label>
              <div className="password-input-wrapper">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleChange}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <p className="auth-message error" role="alert">
                {error}
              </p>
            )}

            {success && (
              <p className="auth-message success" role="status">
                {success}
              </p>
            )}

            <button
              type="submit"
              className="auth-submit-button"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign in"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>

          <div className="auth-switch">
            Don't have an account?
            <Link to="/register">Create an account</Link>
          </div>

          <div className="auth-security-note">
            <ShieldCheck size={17} />
            <span>Your account access is protected.</span>
          </div>
        </div>

        <p className="auth-copyright">© 2026 TrustVault</p>
      </section>
    </main>
  );
}

export default Login;
