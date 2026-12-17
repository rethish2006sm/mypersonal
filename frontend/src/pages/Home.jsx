
import { useState } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function Home() {
  const navigate = useNavigate();

  const [showBoards, setShowBoards] = useState(false);
  const [showStandards, setShowStandards] = useState(false);
  const [selectedBoard, setSelectedBoard] = useState("");
  const [selectedStandard, setSelectedStandard] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const logout = async () => {
    setLoggingOut(true);

    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      navigate("/", { replace: true });
    }
  };

  const selectBoard = (board) => {
    setSelectedBoard(board);
    setSelectedStandard(null);
    setShowStandards(board === "SSC");
  };

  return (
    <main className="min-h-screen bg-[#f8f9fc] text-[#25283b]">

      {/* Navbar */}
      <nav className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-gray-100 bg-white px-5 sm:px-10 lg:px-20">

        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#ff7417] text-lg font-black text-white shadow-lg shadow-orange-100">
            TP
          </div>

          <div>
            <h2 className="text-sm font-extrabold tracking-tight">
              Teacher Portal
            </h2>
            <p className="text-[11px] text-gray-400">
              Learning Management
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-6">
          <div className="hidden items-center gap-2 sm:flex">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-orange-50 font-bold text-[#ff7417]">
              R
            </div>

            <div>
              <p className="text-xs font-bold">Rethish Sir</p>
              <p className="text-[10px] text-gray-400">Administrator</p>
            </div>
          </div>

          <button
            onClick={logout}
            disabled={loggingOut}
            className="rounded-lg border border-gray-200 px-4 py-2.5 text-xs font-semibold text-gray-600 transition hover:border-orange-200 hover:bg-orange-50 hover:text-[#ff7417] disabled:opacity-50"
          >
            {loggingOut ? "Logging out..." : "↗ Log out"}
          </button>
        </div>
      </nav>

      {/* Main */}
      <section className="mx-auto w-[90%] max-w-[850px] pb-10 pt-16 sm:pt-24">

        {/* Welcome */}
        <div className="mb-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-4 py-2 text-[10px] font-extrabold tracking-[1.5px] text-[#ed741f]">
            <span className="h-2 w-2 rounded-full bg-[#ff7417]" />
            YOUR LEARNING SPACE
          </div>

          <h1 className="mt-7 text-4xl font-black leading-[1.15] tracking-tight sm:text-5xl">
            What would you like
            <br />
            to <span className="text-[#ff7417]">explore today?</span>
          </h1>

          <p className="mt-5 max-w-lg text-sm leading-7 text-gray-400">
            Select your education board and standard to get started.
            Your learning journey begins here.
          </p>
        </div>

        {/* Board Selection */}
        <div className="space-y-4">

          <button
            onClick={() => {
              setShowBoards(!showBoards);
              setShowStandards(false);
              setSelectedBoard("");
              setSelectedStandard(null);
            }}
            className={`flex w-full items-center justify-between rounded-2xl border bg-white p-5 text-left transition duration-300 hover:border-orange-300 hover:shadow-lg hover:shadow-orange-50 ${
              showBoards
                ? "border-orange-300 shadow-md shadow-orange-50"
                : "border-gray-100"
            }`}
          >
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-orange-50 text-2xl text-[#ff7417]">
                ▦
              </div>

              <div>
                <h3 className="text-sm font-bold">
                  Explore education boards
                </h3>
                <p className="mt-1 text-xs text-gray-400">
                  Choose your preferred board
                </p>
              </div>
            </div>

            <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-50 text-xl text-[#ff7417]">
              {showBoards ? "−" : "+"}
            </span>
          </button>

          {/* Boards */}
          {showBoards && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">

              {/* ICSE */}
              <button
                onClick={() => selectBoard("ICSE")}
                className={`group relative flex min-h-[145px] items-start gap-4 rounded-2xl border bg-white p-5 text-left transition duration-300 hover:-translate-y-1 hover:border-[#ff7417] hover:shadow-xl hover:shadow-orange-50 ${
                  selectedBoard === "ICSE"
                    ? "border-[#ff7417] shadow-lg shadow-orange-50"
                    : "border-gray-100"
                }`}
              >
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-indigo-50 text-xl font-black text-indigo-500">
                  I
                </div>

                <div className="pr-4">
                  <h3 className="text-lg font-extrabold">ICSE</h3>
                  <p className="mt-1 text-xs leading-5 text-gray-400">
                    Indian Certificate of Secondary Education
                  </p>
                  <span className="mt-3 inline-block rounded-full bg-gray-100 px-3 py-1 text-[10px] font-bold text-gray-500">
                    Coming soon
                  </span>
                </div>

                <span className="absolute right-5 top-5 text-gray-300 transition group-hover:text-[#ff7417]">
                  →
                </span>
              </button>

              {/* SSC */}
              <button
                onClick={() => selectBoard("SSC")}
                className={`group relative flex min-h-[145px] items-start gap-4 rounded-2xl border bg-white p-5 text-left transition duration-300 hover:-translate-y-1 hover:border-[#ff7417] hover:shadow-xl hover:shadow-orange-50 ${
                  selectedBoard === "SSC"
                    ? "border-[#ff7417] shadow-lg shadow-orange-50"
                    : "border-gray-100"
                }`}
              >
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-orange-50 text-xl font-black text-[#ff7417]">
                  S
                </div>

                <div className="pr-4">
                  <h3 className="text-lg font-extrabold">SSC</h3>
                  <p className="mt-1 text-xs leading-5 text-gray-400">
                    Maharashtra State Board
                  </p>
                  <span className="mt-3 inline-block rounded-full bg-green-50 px-3 py-1 text-[10px] font-bold text-green-600">
                    Available
                  </span>
                </div>

                <span className="absolute right-5 top-5 text-gray-300 transition group-hover:text-[#ff7417]">
                  →
                </span>
              </button>

            </div>
          )}

          {/* Standards */}
          {showStandards && (
            <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">

              <div className="mb-7 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-extrabold tracking-[1.5px] text-[#ff7417]">
                    SSC EDUCATION
                  </p>

                  <h2 className="mt-2 text-xl font-extrabold">
                    Select your standard
                  </h2>

                  <p className="mt-1 text-xs text-gray-400">
                    Choose a class to continue.
                  </p>
                </div>

                <div className="text-3xl">📚</div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[8, 9, 10].map((standard) => (
                  <button
                    key={standard}
                    onClick={() => setSelectedStandard(standard)}
                    className={`rounded-xl border p-3 transition duration-200 hover:-translate-y-1 hover:border-[#ff7417] sm:p-5 ${
                      selectedStandard === standard
                        ? "border-[#ff7417] bg-orange-50 text-[#ff7417]"
                        : "border-gray-100 bg-gray-50 text-gray-700 hover:bg-orange-50"
                    }`}
                  >
                    <div className="text-2xl font-black sm:text-3xl">
                      {standard}
                    </div>

                    <p className="mt-2 text-[10px] font-bold sm:text-xs">
                      Standard {standard}
                    </p>
                  </button>
                ))}
              </div>

              {selectedStandard && (
                <div className="mt-6 flex flex-col justify-between gap-4 rounded-xl bg-orange-50 p-4 sm:flex-row sm:items-center">
                  <p className="text-xs font-semibold text-gray-700">
                    Selected: SSC Standard {selectedStandard}
                  </p>

                  <button
                    onClick={() => {
                      // Add your actual navigation route here.
                    }}
                    className="rounded-lg bg-[#ff7417] px-5 py-3 text-xs font-bold text-white shadow-md shadow-orange-100 transition hover:bg-orange-600"
                  >
                    Continue →
                  </button>
                </div>
              )}

            </div>
          )}

        </div>

        {/* Footer */}
        <footer className="mt-20 flex flex-col items-center justify-between gap-3 border-t border-gray-200 pt-6 text-[11px] text-gray-400 sm:flex-row">
          <span>© {new Date().getFullYear()} Teacher Portal</span>
          <span>Learn. Grow. Achieve.</span>
        </footer>

      </section>
    </main>
  );
}
