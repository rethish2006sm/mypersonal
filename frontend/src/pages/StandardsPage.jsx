import { useNavigate } from "react-router-dom";
import { Nav, api } from "./contentApi.jsx";

export default function StandardsPage({ board = "SSC" }) {
  const navigate = useNavigate(); const boardName = board.toUpperCase(); const basePath = `/${boardName.toLowerCase()}`;
  const logout = async () => { await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {}); navigate("/", { replace: true }); };
  return <main className="min-h-screen bg-[#f8f9fc]"><Nav onLogout={logout} /><section className="mx-auto w-[90%] max-w-[900px] pb-16 pt-12 sm:pt-20"><button onClick={() => navigate("/home")} className="text-xs font-bold text-gray-400 hover:text-[#ff7417]">← Back to boards</button><p className="mt-10 text-[10px] font-extrabold tracking-[1.5px] text-[#ff7417]">{boardName} EDUCATION</p><h1 className="mt-3 text-4xl font-black">Select your standard</h1><p className="mt-3 text-sm text-gray-400">Choose a standard to open its dedicated folder page.</p><div className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-3">{[8, 9, 10].map((standard) => <button key={standard} onClick={() => navigate(`${basePath}/${standard}`)} className="rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm transition hover:-translate-y-1 hover:border-[#ff7417] hover:shadow-lg"><div className="text-5xl font-black text-[#ff7417]">{standard}</div><p className="mt-3 text-sm font-bold text-gray-700">Standard {standard}</p><p className="mt-1 text-xs text-gray-400">Open folders →</p></button>)}</div></section></main>;
}
