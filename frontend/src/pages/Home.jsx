import { useState } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function Home() {
  const navigate = useNavigate();
  const [showBoards, setShowBoards] = useState(false);
  const [showStandards, setShowStandards] = useState(false);

  const logout = async () => {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    navigate("/", { replace: true });
  };

  return (
    <main className="home-page">
      <nav className="home-navbar">
        <div className="home-brand">
          <span className="brand-mark">TP</span>
          <span>Teacher Portal</span>
        </div>
        <div className="home-nav-actions">
          <span className="welcome-text">Welcome Rethish sir</span>
          <button className="secondary home-logout" onClick={logout}>Log out</button>
        </div>
      </nav>

      <section className="home-content">
        <p className="eyebrow">YOUR LEARNING SPACE</p>
        <h1>What would you like to explore?</h1>
        <p className="muted">Choose a board to continue. These options are dummy placeholders for now.</p>

        <button className="board-trigger" onClick={() => setShowBoards((value) => !value)}>
          <span><span className="board-icon">▦</span> Explore boards</span>
          <span>{showBoards ? "−" : "+"}</span>
        </button>

        {showBoards && (
          <div className="board-grid">
            <button className="board-card" onClick={() => setShowStandards(false)}>
              <span className="board-card-icon icse">I</span>
              <span><strong>ICSE</strong><small>Indian Certificate of Secondary Education</small></span>
            </button>
            <button className={`board-card ${showStandards ? "selected" : ""}`} onClick={() => setShowStandards((value) => !value)}>
              <span className="board-card-icon ssc">S</span>
              <span><strong>SSC</strong><small>Choose a standard</small></span>
              <span className="card-arrow">{showStandards ? "−" : "+"}</span>
            </button>
          </div>
        )}

        {showStandards && (
          <div className="standards-panel">
            <p className="eyebrow">SSC STANDARDS</p>
            <div className="standard-grid">
              {[8, 9, 10].map((standard) => (
                <button className="standard-button" key={standard} onClick={() => {}}>
                  Std {standard}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
