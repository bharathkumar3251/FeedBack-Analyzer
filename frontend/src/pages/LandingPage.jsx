import { Link } from 'react-router-dom';

export default function LandingPage() {
  return (
    <main className="page-shell">
      <section className="landing-box">
        <h1 className="landing-title">
          AI Feedback Analyzer for Apple Products
        </h1>
        <p className="landing-description">
          Share your experience with iPhone, MacBook, or AirPods in one quick
          form so we can understand issues and improve product quality.
        </p>
        <div className="landing-actions">
          <Link to="/feedback" className="btn btn-primary">
            Give Feedback
          </Link>
          <Link to="/admin/login" className="small-link">
            Admin Login
          </Link>
        </div>
      </section>
    </main>
  );
}
