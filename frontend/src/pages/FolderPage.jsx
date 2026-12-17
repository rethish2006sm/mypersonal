import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Nav, api } from "./contentApi.jsx";

export default function FolderPage() {
  const { standard, subject, folderId } = useParams();
  const navigate = useNavigate();
  const [folder, setFolder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [linkModal, setLinkModal] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");

  useEffect(() => {
    api(`/api/content/folders?board=SSC&standard=${standard}&subject=${encodeURIComponent(subject || "Science 1")}`)
      .then((result) => setFolder((result.folders || []).find((item) => item.id === folderId) || null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [standard, folderId]);

  const logout = async () => { await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {}); navigate("/", { replace: true }); };
  const addLink = async (event) => { event.preventDefault(); if (!title.trim() || !/^https?:\/\//i.test(url.trim())) { setError("Enter a title and a valid http(s) link."); return; } try { const result = await api(`/api/content/folders/${folderId}/links`, { method: "POST", body: JSON.stringify({ title: title.trim(), url: url.trim() }) }); setFolder((current) => ({ ...current, links: [...(current.links || []), result.link].sort((a, b) => a.title.localeCompare(b.title)) })); setTitle(""); setUrl(""); setLinkModal(false); } catch (e) { setError(e.message); } };
  const removeLink = async (id) => { const link = folder?.links?.find((item) => item.id === id); if (!window.confirm(`Delete "${link?.title || "this link"}"?`)) return; try { await api(`/api/content/links/${id}`, { method: "DELETE" }); setFolder((current) => ({ ...current, links: current.links.filter((item) => item.id !== id) })); } catch (e) { setError(e.message); } };

  if (loading) return <main className="min-h-screen bg-[#f8f9fc]"><Nav onLogout={logout} /><p className="p-12 text-center text-sm text-gray-400">Loading folder...</p></main>;
  if (!folder) return <main className="min-h-screen bg-[#f8f9fc]"><Nav onLogout={logout} /><p className="p-12 text-center text-sm text-red-500">{error || "Folder not found."}</p></main>;

  return <main className="min-h-screen bg-[#f8f9fc]"><Nav onLogout={logout} /><section className="mx-auto w-[90%] max-w-[900px] pb-16 pt-10"><button onClick={() => navigate(`/ssc/${standard}`)} className="text-xs font-bold text-gray-400 hover:text-[#ff7417]">← Back to folders</button><div className="mt-8 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm sm:p-9"><p className="text-[10px] font-extrabold tracking-widest text-[#ff7417]">SSC STANDARD {standard}</p><h1 className="mt-2 text-3xl font-black">{folder.name}</h1>{error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}<div className="mt-10 flex items-center justify-between"><div><h2 className="text-lg font-extrabold">Links and resources</h2><p className="mt-1 text-xs text-gray-400">Sorted alphabetically by title.</p></div><button onClick={() => setLinkModal(true)} className="rounded-xl bg-orange-50 px-4 py-3 text-xs font-bold text-[#ff7417] hover:bg-[#ff7417] hover:text-white">+ Add link</button></div>{folder.links?.length ? <div className="mt-5 space-y-2">{folder.links.map((link) => <div key={link.id} className="flex items-center gap-3 rounded-xl bg-gray-50 p-4"><span className="text-[#ff7417]">↗</span><a href={link.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-bold hover:text-[#ff7417]">{link.title}</a><button onClick={() => removeLink(link.id)} className="text-gray-400 hover:text-red-500">×</button></div>)}</div> : <p className="mt-6 rounded-xl border border-dashed p-10 text-center text-sm text-gray-400">No links yet. Press “+ Add link” to create one.</p>}</div></section>{linkModal && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"><form onSubmit={addLink} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"><div className="flex justify-between"><h2 className="font-extrabold">Add link</h2><button type="button" onClick={() => setLinkModal(false)} className="text-2xl text-gray-400">×</button></div><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="mt-5 w-full rounded-xl border px-4 py-3" /><input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" className="mt-3 w-full rounded-xl border px-4 py-3" /><button className="mt-5 w-full rounded-xl bg-[#ff7417] py-3 font-bold text-white">Save link</button></form></div>}</main>;
}
