

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
} from "lucide-react";
import api from "../services/api";
import "./Register.css";

function Register() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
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

  const handleRegister = async (e) => {
  e.preventDefault();

  setError("");
  setSuccess("");

  const name = formData.name.trim();
  const email = formData.email.trim();

  if (!name) {
    setError("Please enter your full name.");
    return;
  }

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
    setError("Please create a password.");
    return;
  }

  if (formData.password.length < 8) {
    setError("Password must be at least 8 characters.");
    return;
  }

  if (!formData.confirmPassword) {
    setError("Please confirm your password.");
    return;
  }

  if (formData.password !== formData.confirmPassword) {
    setError("Passwords do not match.");
    return;
  }

  setLoading(true);
  try {
    const response = await api.post("/auth/register", { name, email, password: formData.password });
    setSuccess(response.data.message || "Account created successfully.");
    navigate("/dashboard", { replace: true });
  } catch (requestError) {
    setError(
      requestError.response?.data?.message ||
      "Unable to create your account. Check your connection and try again."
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
          <span className="section-label">A SPACE YOU CAN TRUST</span>
          <h1>
            Your documents.
            <br />
            Your <em>control.</em>
          </h1>
          <p>
            Create your private workspace and take control of
            how your important documents are stored and shared.
          </p>
          <div className="auth-visual-icon">
            <ShieldCheck size={58} strokeWidth={1.2} />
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
          <span className="section-label">CREATE YOUR ACCOUNT</span>
          <h2>Get started</h2>
          <p className="auth-subtitle">
            Set up your TrustVault account to manage your documents.
          </p>

          <form className="auth-form" onSubmit={handleRegister} noValidate >
            <div className="auth-field">
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                name="name"
                type="text"
                placeholder="Enter your full name"
                autoComplete="name"
                value={formData.name}
                onChange={handleChange}
                required
              />
            </div>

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
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="password">Password</label>
              <div className="password-input-wrapper">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Create a password"
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="confirmPassword">Confirm password</label>
              <div className="password-input-wrapper">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowConfirmPassword(!showConfirmPassword)
                  }
                  aria-label={
                    showConfirmPassword ? "Hide password" : "Show password"
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff size={18} />
                  ) : (
                    <Eye size={18} />
                  )}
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
              {loading ? "Creating account..." : "Create account"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>

          <div className="auth-switch">
            Already have an account?
            <Link to="/login">Sign in</Link>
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


export default Register;
