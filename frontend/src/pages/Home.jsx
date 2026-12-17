import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const api = async (path, options = {}) => {
  const headers =
    options.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" };
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body;
};

export default function Home() {
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const [showBoards, setShowBoards] = useState(false);
  const [selectedBoard, setSelectedBoard] = useState("");
  const [selectedStandard, setSelectedStandard] = useState(null);
  const [folders, setFolders] = useState([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [message, setMessage] = useState("");
  const [menuId, setMenuId] = useState(null);
  const [modal, setModal] = useState(null);
  const [folderName, setFolderName] = useState("");
  const [uploadFolderId, setUploadFolderId] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadFolders = async (board, standard) => {
    setLoadingFolders(true);
    setMessage("");
    try {
      const result = await api(
        `/api/content/folders?board=${board}&standard=${standard}`,
      );
      setFolders(result.folders);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoadingFolders(false);
    }
  };

  const selectBoard = (board) => {
    setSelectedBoard(board);
    setSelectedStandard(null);
    setFolders([]);
    setMessage(board === "ICSE" ? "ICSE content is coming soon." : "");
  };
  const selectStandard = (standard) => {
    setSelectedStandard(standard);
    if (selectedBoard === "SSC") loadFolders("SSC", standard);
  };
  const openCreate = () => {
    setFolderName("");
    setModal({ mode: "create" });
    setMenuId(null);
  };
  const openEdit = (folder) => {
    setFolderName(folder.name);
    setModal({ mode: "edit", folder });
    setMenuId(null);
  };
  const saveFolder = async (event) => {
    event.preventDefault();
    if (!folderName.trim()) return;
    try {
      const result =
        modal.mode === "create"
          ? await api("/api/content/folders", {
              method: "POST",
              body: JSON.stringify({
                board: selectedBoard,
                standard: selectedStandard,
                name: folderName.trim(),
              }),
            })
          : await api(`/api/content/folders/${modal.folder.id}`, {
              method: "PATCH",
              body: JSON.stringify({ name: folderName.trim() }),
            });
      setFolders((current) =>
        modal.mode === "create"
          ? [...current, result.folder]
          : current.map((folder) =>
              folder.id === result.folder.id ? result.folder : folder,
            ),
      );
      setModal(null);
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    }
  };
  const deleteFolder = async (folder) => {
    if (!window.confirm(`Delete the folder “${folder.name}” and its images?`))
      return;
    try {
      await api(`/api/content/folders/${folder.id}`, { method: "DELETE" });
      setFolders((current) => current.filter((item) => item.id !== folder.id));
      setMenuId(null);
    } catch (error) {
      setMessage(error.message);
    }
  };
  const chooseImage = (folderId) => {
    setUploadFolderId(folderId);
    fileInput.current?.click();
  };
  const uploadImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !uploadFolderId) return;
    try {
      const form = new FormData();
      form.append("image", file);
      const result = await api(
        `/api/content/folders/${uploadFolderId}/images`,
        { method: "POST", body: form },
      );
      setFolders((current) =>
        current.map((folder) =>
          folder.id === uploadFolderId
            ? { ...folder, images: [result.image, ...(folder.images || [])] }
            : folder,
        ),
      );
      setMessage("Image converted to WebP and saved.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setUploadFolderId(null);
    }
  };
  const logout = async () => {
    setLoggingOut(true);
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } finally {
      navigate("/", { replace: true });
    }
  };

  return (
    <main className="min-h-screen bg-[#f8f9fc] text-[#25283b]">
      <nav className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-gray-100 bg-white px-5 sm:px-10 lg:px-20">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#ff7417] text-lg font-black text-white shadow-lg shadow-orange-100">
          TP
        </div>
        <div className="text-center">
          <p className="text-sm font-extrabold">Welcome Rethish sir</p>
          <p className="text-[10px] text-gray-400">Administrator</p>
        </div>
        <button
          onClick={logout}
          disabled={loggingOut}
          className="rounded-lg border border-gray-200 px-4 py-2.5 text-xs font-semibold text-gray-600 transition hover:border-orange-200 hover:bg-orange-50 hover:text-[#ff7417] disabled:opacity-50"
        >
          {loggingOut ? "Logging out..." : "↗ Log out"}
        </button>
      </nav>

      <section className="mx-auto w-[90%] max-w-[900px] pb-14 pt-12 sm:pt-20">
        <div className="mb-9">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-4 py-2 text-[10px] font-extrabold tracking-[1.5px] text-[#ed741f]">
            <span className="h-2 w-2 rounded-full bg-[#ff7417]" />
            YOUR LEARNING SPACE
          </div>
          <h1 className="mt-6 text-4xl font-black leading-[1.15] tracking-tight sm:text-5xl">
            What would you like
            <br />
            to <span className="text-[#ff7417]">explore today?</span>
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-7 text-gray-400">
            Select a board and standard to manage your learning folders.
          </p>
        </div>
        <div className="space-y-4">
          <button
            onClick={() => setShowBoards((value) => !value)}
            className="flex w-full items-center justify-between rounded-2xl border border-gray-100 bg-white p-5 text-left shadow-sm transition hover:border-orange-300"
          >
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-orange-50 text-2xl text-[#ff7417]">
                ▦
              </div>
              <div>
                <h3 className="text-sm font-bold">Explore education boards</h3>
                <p className="mt-1 text-xs text-gray-400">
                  Choose your preferred board
                </p>
              </div>
            </div>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-50 text-xl text-[#ff7417]">
              {showBoards ? "−" : "+"}
            </span>
          </button>
          {showBoards && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <BoardCard
                title="ICSE"
                description="Indian Certificate of Secondary Education"
                selected={selectedBoard === "ICSE"}
                onClick={() => selectBoard("ICSE")}
                icon="I"
              />
              <BoardCard
                title="SSC"
                description="Maharashtra State Board"
                selected={selectedBoard === "SSC"}
                onClick={() => selectBoard("SSC")}
                icon="S"
              />
            </div>
          )}
          {selectedBoard === "ICSE" && message && (
            <p className="rounded-xl bg-orange-50 p-4 text-sm text-orange-700">
              {message}
            </p>
          )}
          {selectedBoard === "SSC" && showBoards && (
            <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
              <p className="text-[10px] font-extrabold tracking-[1.5px] text-[#ff7417]">
                SSC EDUCATION
              </p>
              <h2 className="mt-2 text-xl font-extrabold">
                Select your standard
              </h2>
              <p className="mt-1 text-xs text-gray-400">
                Choose a class to manage its folders.
              </p>
              <div className="mt-6 grid grid-cols-3 gap-3">
                {[8, 9, 10].map((standard) => (
                  <button
                    key={standard}
                    onClick={() => selectStandard(standard)}
                    className={`rounded-xl border p-3 transition sm:p-5 ${selectedStandard === standard ? "border-[#ff7417] bg-orange-50 text-[#ff7417]" : "border-gray-100 bg-gray-50 hover:border-orange-300"}`}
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
            </div>
          )}
          {selectedStandard && selectedBoard === "SSC" && (
            <FolderWorkspace
              standard={selectedStandard}
              folders={folders}
              loading={loadingFolders}
              message={message}
              onCreate={openCreate}
              onEdit={openEdit}
              onDelete={deleteFolder}
              onUpload={chooseImage}
              menuId={menuId}
              setMenuId={setMenuId}
            />
          )}
        </div>
      </section>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={uploadImage}
      />
      {modal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4">
          <form
            onSubmit={saveFolder}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">
                {modal.mode === "create" ? "Create folder" : "Edit folder"}
              </h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="text-2xl text-gray-400"
              >
                ×
              </button>
            </div>
            <p className="mt-2 text-sm text-gray-400">
              SSC Standard {selectedStandard}
            </p>
            <input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder="Folder name"
              maxLength={80}
              className="mt-5 w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-orange-400"
            />
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl px-4 py-3 text-sm font-bold text-gray-500"
              >
                Cancel
              </button>
              <button className="rounded-xl bg-[#ff7417] px-5 py-3 text-sm font-bold text-white">
                {modal.mode === "create" ? "Create folder" : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

function BoardCard({ title, description, selected, onClick, icon }) {
  return (
    <button
      onClick={onClick}
      className={`group relative flex min-h-[125px] items-start gap-4 rounded-2xl border bg-white p-5 text-left transition hover:-translate-y-1 hover:border-[#ff7417] ${selected ? "border-[#ff7417] shadow-lg shadow-orange-50" : "border-gray-100"}`}
    >
      <div
        className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-xl font-black ${title === "SSC" ? "bg-orange-50 text-[#ff7417]" : "bg-indigo-50 text-indigo-500"}`}
      >
        {icon}
      </div>
      <div className="pr-4">
        <h3 className="text-lg font-extrabold">{title}</h3>
        <p className="mt-1 text-xs leading-5 text-gray-400">{description}</p>
        <span className="mt-3 inline-block rounded-full bg-green-50 px-3 py-1 text-[10px] font-bold text-green-600">
          {title === "SSC" ? "Available" : "Coming soon"}
        </span>
      </div>
    </button>
  );
}

function FolderWorkspace({
  standard,
  folders,
  loading,
  message,
  onCreate,
  onEdit,
  onDelete,
  onUpload,
  menuId,
  setMenuId,
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-extrabold tracking-[1.5px] text-[#ff7417]">
            SSC STANDARD WORKSPACE
          </p>
          <h2 className="mt-2 text-xl font-extrabold">Your folders</h2>
          <p className="mt-1 text-xs text-gray-400">
            Create folders and add images for Standard {standard}.
          </p>
        </div>
        <button
          onClick={onCreate}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ff7417] text-2xl font-light text-white shadow-lg shadow-orange-100"
          title="Create folder"
        >
          +
        </button>
      </div>
      {message && (
        <p className="mt-4 rounded-lg bg-orange-50 p-3 text-xs text-orange-700">
          {message}
        </p>
      )}
      {loading ? (
        <p className="py-10 text-center text-sm text-gray-400">
          Loading folders...
        </p>
      ) : folders.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">
          No folders yet. Press <strong>+</strong> to create the first folder.
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {folders.map((folder) => (
            <div
              key={folder.id}
              className="relative rounded-xl border border-gray-100 bg-gray-50 p-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-2xl">📁</span>
                  <h3 className="mt-2 text-sm font-extrabold">{folder.name}</h3>
                </div>
                <div className="relative">
                  <button
                    onClick={() =>
                      setMenuId(menuId === folder.id ? null : folder.id)
                    }
                    className="rounded-lg px-2 py-1 text-xl text-gray-400 hover:bg-white"
                  >
                    ⋯
                  </button>
                  {menuId === folder.id && (
                    <div className="absolute right-0 top-9 z-10 w-28 rounded-lg border border-gray-100 bg-white p-1 shadow-xl">
                      <button
                        onClick={() => onEdit(folder)}
                        className="block w-full rounded px-3 py-2 text-left text-xs hover:bg-orange-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => onDelete(folder)}
                        className="block w-full rounded px-3 py-2 text-left text-xs text-red-500 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {(folder.images || []).map((image) => (
                  <img
                    key={image.id}
                    src={image.dataUrl}
                    alt={image.filename}
                    className="aspect-square w-full rounded-lg object-cover"
                  />
                ))}
                <button
                  onClick={() => onUpload(folder.id)}
                  className="grid aspect-square place-items-center rounded-lg border border-dashed border-orange-300 bg-orange-50 text-2xl text-[#ff7417]"
                  title="Add image"
                >
                  +
                </button>
              </div>
              <p className="mt-3 text-[10px] text-gray-400">
                {folder.images?.length || 0} image(s)
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
