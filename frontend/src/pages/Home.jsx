import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

const api = async (path, options = {}) => {
  const isForm = options.body instanceof FormData;

  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...options,
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }

  return data;
};

export default function Home() {
  const navigate = useNavigate();

  const imageInput = useRef(null);
  const coverInput = useRef(null);

  const [showBoards, setShowBoards] = useState(false);
  const [selectedBoard, setSelectedBoard] = useState("");
  const [selectedStandard, setSelectedStandard] = useState(null);

  const [folders, setFolders] = useState([]);
  const [selectedFolder, setSelectedFolder] = useState(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const [menuId, setMenuId] = useState(null);
  const [modal, setModal] = useState(null);
  const [folderName, setFolderName] = useState("");
  const [linkModal, setLinkModal] = useState(false);
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const [uploadFolderId, setUploadFolderId] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Load folders whenever the selected standard changes.
  useEffect(() => {
    if (selectedBoard === "SSC" && selectedStandard) {
      loadFolders(selectedBoard, selectedStandard);
    }
  }, [selectedBoard, selectedStandard]);

  const loadFolders = async (board, standard) => {
    setLoading(true);
    setMessage("");

    try {
      const result = await api(
        `/api/content/folders?board=${board}&standard=${standard}`,
      );

      setFolders(result.folders || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };

  const selectBoard = (board) => {
    setSelectedBoard(board);
    setSelectedStandard(null);
    setSelectedFolder(null);
    setFolders([]);
    setMessage(board === "ICSE" ? "ICSE content is coming soon." : "");
  };

  const selectStandard = (standard) => {
    setSelectedStandard(standard);
    setSelectedFolder(null);
    setFolders([]);
    setMessage("");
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

    if (!folderName.trim()) {
      setMessage("Please enter a folder name.");
      return;
    }

    setSaving(true);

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
              body: JSON.stringify({
                name: folderName.trim(),
              }),
            });

      if (modal.mode === "create") {
        setFolders((current) => [...current, result.folder]);
      } else {
        setFolders((current) =>
          current.map((folder) =>
            folder.id === result.folder.id ? result.folder : folder,
          ),
        );

        setSelectedFolder((current) =>
          current?.id === result.folder.id ? result.folder : current,
        );
      }

      setModal(null);
      setFolderName("");
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteFolder = async (folder) => {
    const confirmed = window.confirm(
      `Delete "${folder.name}" and all its images?`,
    );

    if (!confirmed) return;

    try {
      await api(`/api/content/folders/${folder.id}`, {
        method: "DELETE",
      });

      setFolders((current) => current.filter((item) => item.id !== folder.id));

      setSelectedFolder(null);
      setMenuId(null);
      setMessage("Folder deleted successfully.");
    } catch (error) {
      setMessage(error.message);
    }
  };

  // Select an image belonging INSIDE a folder.
  const chooseInsideImage = (folderId) => {
    setUploadFolderId(folderId);
    imageInput.current?.click();
  };

  // Upload images inside the opened folder.
  const uploadInsideImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !uploadFolderId) return;

    const folderId = uploadFolderId;
    setSaving(true);

    try {
      const form = new FormData();
      form.append("image", file);

      const result = await api(`/api/content/folders/${folderId}/images`, {
        method: "POST",
        body: form,
      });

      setFolders((current) =>
        current.map((folder) =>
          folder.id === folderId
            ? {
                ...folder,
                images: [result.image, ...(folder.images || [])],
              }
            : folder,
        ),
      );

      setMessage("Image uploaded successfully.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setUploadFolderId(null);
      setSaving(false);
    }
  };

  // Select a COVER image for the folder itself.
  const chooseCover = (folderId) => {
    setUploadFolderId(folderId);
    coverInput.current?.click();
  };

  // Upload folder cover separately from inside images.
  const uploadCover = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !uploadFolderId) return;

    const folderId = uploadFolderId;
    setSaving(true);

    try {
      const form = new FormData();
      form.append("image", file);

      const result = await api(`/api/content/folders/${folderId}/images`, {
        method: "POST",
        body: form,
      });

      setFolders((current) =>
        current.map((folder) =>
          folder.id === folderId
            ? {
                ...folder,
                cover: result.cover,
                coverUrl:
                  result.cover?.url || result.cover?.dataUrl || result.coverUrl,
                images: [result.image, ...(folder.images || [])],
              }
            : folder,
        ),
      );

      setMessage("Folder cover updated successfully.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setUploadFolderId(null);
      setSaving(false);
    }
  };

  const openLinkModal = () => { setLinkTitle(""); setLinkUrl(""); setLinkModal(true); };
  const saveLink = async (event) => {
    event.preventDefault();
    if (!selectedFolder || !linkTitle.trim() || !/^https?:\/\//i.test(linkUrl.trim())) { setMessage("Enter a title and a valid link starting with http:// or https://."); return; }
    setSaving(true);
    try {
      const result = await api(`/api/content/folders/${selectedFolder.id}/links`, { method: "POST", body: JSON.stringify({ title: linkTitle.trim(), url: linkUrl.trim() }) });
      const updated = { ...selectedFolder, links: [...(selectedFolder.links || []), result.link].sort((a, b) => a.title.localeCompare(b.title)) };
      setFolders((current) => current.map((folder) => folder.id === updated.id ? updated : folder)); setSelectedFolder(updated); setLinkModal(false); setMessage("Link added successfully.");
    } catch (error) { setMessage(error.message); } finally { setSaving(false); }
  };
  const deleteLink = async (link) => { try { await api(`/api/content/links/${link.id}`, { method: "DELETE" }); const updated = { ...selectedFolder, links: (selectedFolder.links || []).filter((item) => item.id !== link.id) }; setFolders((current) => current.map((folder) => folder.id === updated.id ? updated : folder)); setSelectedFolder(updated); } catch (error) { setMessage(error.message); } };

  const logout = async () => {
    setLoggingOut(true);

    try {
      await api("/api/auth/logout", {
        method: "POST",
        body: "{}",
      });
    } catch (error) {
      setMessage(error.message);
    } finally {
      navigate("/", { replace: true });
    }
  };

  const updateSelectedFolder = (folderId) => {
    const updated = folders.find((folder) => folder.id === folderId);

    if (updated) setSelectedFolder(updated);
  };

  // Keep the opened folder synchronized with uploaded images.
  useEffect(() => {
    if (selectedFolder) {
      updateSelectedFolder(selectedFolder.id);
    }
  }, [folders]);

  const getCover = (folder) =>
    folder.coverUrl ||
    folder.cover?.url ||
    folder.cover?.dataUrl ||
    folder.coverImage ||
    folder.images?.[0]?.dataUrl ||
    "";

  const getImage = (image) =>
    image.url || image.dataUrl || image.imageUrl || "";

  return (
    <main className="min-h-screen bg-[#f8f9fc] text-[#25283b]">
      {/* NAVBAR */}
      <nav className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-gray-100 bg-white px-5 sm:px-10 lg:px-20">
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

      <section className="mx-auto w-[92%] max-w-[1000px] pb-16 pt-12 sm:pt-20">
        {/* HEADER */}
        <div className="mb-9">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-4 py-2 text-[10px] font-extrabold tracking-[1.5px] text-[#ed741f]">
            <span className="h-2 w-2 rounded-full bg-[#ff7417]" />
            YOUR LEARNING SPACE
          </div>

          <h1 className="mt-6 text-4xl font-black leading-tight tracking-tight sm:text-5xl">
            What would you like
            <br />
            to <span className="text-[#ff7417]">explore today?</span>
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-7 text-gray-400">
            Select a board and standard to manage your folders and images.
          </p>
        </div>

        {/* BOARD SELECTOR */}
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
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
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

        {selectedBoard === "ICSE" && (
          <p className="mt-4 rounded-xl bg-orange-50 p-4 text-sm text-orange-700">
            ICSE content is coming soon.
          </p>
        )}

        {/* STANDARD SELECTOR */}
        {selectedBoard === "SSC" && showBoards && (
          <div className="mt-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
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
                  className={`rounded-xl border p-3 transition sm:p-5 ${
                    selectedStandard === standard
                      ? "border-[#ff7417] bg-orange-50 text-[#ff7417]"
                      : "border-gray-100 bg-gray-50 hover:border-orange-300"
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
          </div>
        )}

        {/* FOLDER WORKSPACE */}
        {selectedStandard && selectedBoard === "SSC" && (
          <div className="mt-5">
            {selectedFolder ? (
              <FolderDetails
                folder={selectedFolder}
                standard={selectedStandard}
                saving={saving}
                message={message}
                onBack={() => {
                  setSelectedFolder(null);
                  setMessage("");
                }}
                onUpload={() => chooseInsideImage(selectedFolder.id)}
                onAddLink={openLinkModal}
                onDeleteLink={deleteLink}
              />
            ) : (
              <FolderWorkspace
                standard={selectedStandard}
                folders={folders}
                loading={loading}
                message={message}
                saving={saving}
                onCreate={openCreate}
                onOpen={(folder) => {
                  setSelectedFolder(folder);
                  setMessage("");
                }}
                onEdit={openEdit}
                onDelete={deleteFolder}
                onCover={chooseCover}
                menuId={menuId}
                setMenuId={setMenuId}
                getCover={getCover}
              />
            )}
          </div>
        )}
      </section>

      {/* INSIDE IMAGE INPUT */}
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={uploadInsideImage}
      />

      {/* FOLDER COVER INPUT */}
      <input
        ref={coverInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={uploadCover}
      />

      {/* CREATE / EDIT MODAL */}
      {modal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setModal(null);
            }
          }}
        >
          <form
            onSubmit={saveFolder}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">
                {modal.mode === "create" ? "Create new folder" : "Edit folder"}
              </h2>

              <button
                type="button"
                onClick={() => setModal(null)}
                className="text-2xl text-gray-400 hover:text-gray-700"
              >
                ×
              </button>
            </div>

            <p className="mt-2 text-sm text-gray-400">
              SSC Standard {selectedStandard}
            </p>

            <label className="mt-6 block text-xs font-bold text-gray-600">
              Folder name
            </label>

            <input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder="Example: Physics"
              maxLength={80}
              className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none transition focus:border-orange-400 focus:ring-4 focus:ring-orange-50"
            />

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl px-4 py-3 text-sm font-bold text-gray-500 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                disabled={saving || !folderName.trim()}
                className="rounded-xl bg-[#ff7417] px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-600 disabled:opacity-50"
              >
                {saving
                  ? "Saving..."
                  : modal.mode === "create"
                    ? "Create folder"
                    : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}
      {linkModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveLink} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold">Add link</h2><button type="button" onClick={() => setLinkModal(false)} className="text-2xl text-gray-400">×</button></div>
            <p className="mt-2 text-sm text-gray-400">Add a named resource to {selectedFolder?.name}.</p>
            <label className="mt-5 block text-xs font-bold text-gray-600">Title<input autoFocus value={linkTitle} onChange={(event) => setLinkTitle(event.target.value)} placeholder="Example: Mathematics notes" className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-orange-400" /></label>
            <label className="mt-4 block text-xs font-bold text-gray-600">Link<input type="url" value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://example.com/resource" className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-orange-400" /></label>
            <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setLinkModal(false)} className="rounded-xl px-4 py-3 text-sm font-bold text-gray-500">Cancel</button><button disabled={saving} className="rounded-xl bg-[#ff7417] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving..." : "Add link"}</button></div>
          </form>
        </div>
      )}
    </main>
  );
}

// BOARD CARD
function BoardCard({ title, description, selected, onClick, icon }) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-[125px] items-start gap-4 rounded-2xl border bg-white p-5 text-left transition hover:-translate-y-1 hover:border-[#ff7417] ${
        selected
          ? "border-[#ff7417] shadow-lg shadow-orange-50"
          : "border-gray-100"
      }`}
    >
      <div
        className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-xl font-black ${
          title === "SSC"
            ? "bg-orange-50 text-[#ff7417]"
            : "bg-indigo-50 text-indigo-500"
        }`}
      >
        {icon}
      </div>

      <div>
        <h3 className="text-lg font-extrabold">{title}</h3>
        <p className="mt-1 text-xs leading-5 text-gray-400">{description}</p>

        <span className="mt-3 inline-block rounded-full bg-green-50 px-3 py-1 text-[10px] font-bold text-green-600">
          {title === "SSC" ? "Available" : "Coming soon"}
        </span>
      </div>
    </button>
  );
}

// FOLDER WORKSPACE
function FolderWorkspace({
  standard,
  folders,
  loading,
  message,
  saving,
  onCreate,
  onOpen,
  onEdit,
  onDelete,
  onCover,
  menuId,
  setMenuId,
  getCover,
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-extrabold tracking-[1.5px] text-[#ff7417]">
            SSC STANDARD WORKSPACE
          </p>

          <h2 className="mt-2 text-xl font-extrabold">
            Standard {standard} folders
          </h2>

          <p className="mt-1 text-xs text-gray-400">
            {folders.length} folders created
          </p>
        </div>

        <button
          onClick={onCreate}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#ff7417] text-3xl font-light text-white shadow-lg shadow-orange-100 transition hover:scale-105 hover:bg-orange-600"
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

      {saving && <p className="mt-3 text-xs text-gray-400">Uploading...</p>}

      {loading ? (
        <p className="py-12 text-center text-sm text-gray-400">
          Loading folders...
        </p>
      ) : folders.length === 0 ? (
        <div className="mt-7 rounded-2xl border border-dashed border-gray-200 p-10 text-center">
          <div className="text-5xl">📂</div>
          <h3 className="mt-4 text-sm font-bold text-gray-700">
            No folders yet
          </h3>
          <p className="mt-2 text-xs text-gray-400">
            Create your first folder using the + button.
          </p>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {folders.map((folder) => (
            <div
              key={folder.id}
              className="group relative overflow-visible rounded-2xl border border-gray-100 bg-white transition hover:-translate-y-1 hover:border-orange-200 hover:shadow-xl hover:shadow-orange-50"
            >
              {/* FOLDER COVER - NOT INSIDE IMAGE */}
              <div
                onClick={() => onOpen(folder)}
                className="relative flex h-40 cursor-pointer items-center justify-center overflow-hidden rounded-t-2xl bg-orange-50"
              >
                {getCover(folder) ? (
                  <img
                    src={getCover(folder)}
                    alt={`${folder.name} folder cover`}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="text-center">
                    <div className="text-6xl">📁</div>
                    <p className="mt-2 text-[10px] font-bold text-orange-400">
                      NO COVER IMAGE
                    </p>
                  </div>
                )}

                <span className="absolute bottom-3 left-3 rounded-lg bg-black/50 px-3 py-1 text-[10px] font-bold text-white backdrop-blur">
                  FOLDER COVER
                </span>
              </div>

              <div className="relative p-4">
                <div className="flex items-start justify-between gap-2">
                  <button
                    onClick={() => onOpen(folder)}
                    className="min-w-0 text-left"
                  >
                    <h3 className="truncate text-sm font-extrabold text-gray-800 hover:text-[#ff7417]">
                      {folder.name}
                    </h3>

                    <p className="mt-1 text-xs text-gray-400">
                      {folder.images?.length || 0} images
                    </p>
                  </button>

                  {/* THREE DOT MENU */}
                  <div className="relative">
                    <button
                      onClick={() =>
                        setMenuId(menuId === folder.id ? null : folder.id)
                      }
                      className="rounded-lg px-3 py-1 text-xl text-gray-400 hover:bg-gray-100"
                    >
                      ⋯
                    </button>

                    {menuId === folder.id && (
                      <div className="absolute right-0 top-9 z-20 w-40 rounded-xl border border-gray-100 bg-white p-1 shadow-xl">
                        <button
                          onClick={() => onEdit(folder)}
                          className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-gray-600 hover:bg-orange-50 hover:text-orange-600"
                        >
                          ✏️ Edit name
                        </button>

                        <button
                          onClick={() => {
                            setMenuId(null);
                            onCover(folder.id);
                          }}
                          className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-gray-600 hover:bg-orange-50 hover:text-orange-600"
                        >
                          🖼️ Change cover
                        </button>

                        <button
                          onClick={() => onDelete(folder)}
                          className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-red-500 hover:bg-red-50"
                        >
                          🗑️ Delete folder
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => onOpen(folder)}
                  className="mt-4 w-full rounded-xl bg-orange-50 py-2.5 text-xs font-bold text-[#ff7417] transition hover:bg-[#ff7417] hover:text-white"
                >
                  Open folder →
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// FOLDER CONTENTS
function FolderDetails({
  folder,
  standard,
  saving,
  message,
  onBack,
  onUpload,
  onAddLink,
  onDeleteLink,
}) {
  const images = folder.images || [];
  const links = folder.links || [];

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
      <button
        onClick={onBack}
        className="mb-6 text-xs font-bold text-gray-400 transition hover:text-[#ff7417]"
      >
        ← Back to folders
      </button>

      {/* FOLDER HEADER */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="h-28 w-28 shrink-0 overflow-hidden rounded-2xl bg-orange-50">
          {folder.coverUrl ||
          folder.cover?.url ||
          folder.cover?.dataUrl ||
          folder.coverImage ||
          images[0]?.dataUrl ? (
            <img
              src={
                folder.coverUrl ||
                folder.cover?.url ||
                folder.cover?.dataUrl ||
                folder.coverImage ||
                images[0]?.dataUrl
              }
              alt={`${folder.name} cover`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full place-items-center text-5xl">📁</div>
          )}
        </div>

        <div className="flex-1">
          <p className="text-[10px] font-extrabold tracking-widest text-[#ff7417]">
            STANDARD {standard}
          </p>

          <h2 className="mt-2 text-2xl font-black">{folder.name}</h2>

          <p className="mt-2 text-xs text-gray-400">
            {images.length} images in this folder
          </p>
        </div>

        <button
          onClick={onUpload}
          disabled={saving}
          className="rounded-xl bg-[#ff7417] px-5 py-3 text-xs font-bold text-white shadow-lg shadow-orange-100 transition hover:bg-orange-600 disabled:opacity-50"
        >
          + Add image
        </button>
      </div>

      {message && (
        <p className="mt-5 rounded-lg bg-orange-50 p-3 text-xs text-orange-700">
          {message}
        </p>
      )}

      {/* IMAGES INSIDE FOLDER */}
      <div className="mt-9">
        <h3 className="text-sm font-extrabold">Folder contents</h3>

        {images.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-gray-200 p-10 text-center">
            <div className="text-4xl">🖼️</div>
            <p className="mt-3 text-sm font-bold text-gray-600">
              No images uploaded
            </p>
            <p className="mt-2 text-xs text-gray-400">
              Add images to this folder using the button above.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((image) => (
              <div
                key={image.id}
                className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50"
              >
                <img
                  src={image.url || image.dataUrl || image.imageUrl}
                  alt={image.filename || "Folder image"}
                  className="aspect-square w-full object-cover"
                />

                <p className="truncate px-3 py-2 text-[10px] text-gray-500">
                  {image.filename || "Image"}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-10 border-t border-gray-100 pt-7">
        <div className="flex items-center justify-between gap-3">
          <div><h3 className="text-sm font-extrabold">Links and resources</h3><p className="mt-1 text-xs text-gray-400">Resources are shown alphabetically by title.</p></div>
          <button onClick={onAddLink} className="rounded-xl bg-orange-50 px-4 py-2.5 text-xs font-bold text-[#ff7417] hover:bg-[#ff7417] hover:text-white">+ Add link</button>
        </div>
        {links.length === 0 ? <p className="mt-5 rounded-xl border border-dashed border-gray-200 p-6 text-center text-xs text-gray-400">No links added yet.</p> : <div className="mt-4 space-y-2">{links.map((link) => <div key={link.id} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-orange-100 text-sm text-[#ff7417]">↗</span><a href={link.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-xs font-bold text-gray-700 hover:text-[#ff7417]">{link.title}</a><button onClick={() => onDeleteLink(link)} className="text-xs text-gray-400 hover:text-red-500" title="Delete link">×</button></div>)}</div>}
      </div>
    </div>
  );
}
