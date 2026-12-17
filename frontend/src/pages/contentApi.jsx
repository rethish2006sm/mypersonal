import rethishLogo from "../assets/RETHISH SIR HOME PAGE IMG.png";
const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const api = async (path, options = {}) => {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`${API_URL}${path}`, { credentials: "include", ...options, headers: { ...(isForm ? {} : { "Content-Type": "application/json" }), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
};
export function Nav({ onLogout }) { return <nav className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-gray-100 bg-white px-5 sm:px-10 lg:px-20"><img src={rethishLogo} alt="Rethish Sir" className="h-11 w-11 rounded-xl object-cover" /><div className="text-center"><p className="text-sm font-extrabold">Welcome Rethish sir</p><p className="text-[10px] text-gray-400">Administrator</p></div><button onClick={onLogout} className="rounded-lg border border-gray-200 px-4 py-2.5 text-xs font-semibold text-gray-600 hover:border-orange-200 hover:bg-orange-50 hover:text-[#ff7417]">↗ Log out</button></nav>; }
