import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, Nav } from "./contentApi.jsx";

const COLORS = [
  "#25283b",
  "#ff7417",
  "#e53935",
  "#1976d2",
  "#2e7d32",
  "#8e44ad",
  "#000000",
  "#ffffff",
];

const createBlankData = () => ({
  version: 1,
  viewport: { x: 0, y: 0, zoom: 1 },
  objects: [],
});

const clone = (value) => JSON.parse(JSON.stringify(value));

export default function WhiteboardPage() {
  const navigate = useNavigate();

  const canvasRef = useRef(null);
  const wrapRef = useRef(null);

  const dataRef = useRef(createBlankData());
  const actionRef = useRef(null);
  const draftRef = useRef(null);

  const historyRef = useRef([]);
  const redoRef = useRef([]);

  const saveTimerRef = useRef(null);
  const pendingSaveRef = useRef(null);
  const activeBoardIdRef = useRef(null);

  const [boards, setBoards] = useState([]);
  const [board, setBoard] = useState(null);

  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#25283b");
  const [size, setSize] = useState(4);
  const [zoom, setZoom] = useState(1);

  const [status, setStatus] = useState("Saved");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [showBoards, setShowBoards] = useState(false);

  // --------------------------------------------------
  // CANVAS RENDERING
  // --------------------------------------------------

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapRef.current;

    if (!canvas || !wrapper) return;

    const rect = wrapper.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);

    const requiredWidth = Math.round(width * dpr);
    const requiredHeight = Math.round(height * dpr);

    if (
      canvas.width !== requiredWidth ||
      canvas.height !== requiredHeight
    ) {
      canvas.width = requiredWidth;
      canvas.height = requiredHeight;
    }

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const viewport = dataRef.current.viewport;

    ctx.save();

    ctx.translate(
      width / 2 + viewport.x,
      height / 2 + viewport.y
    );

    ctx.scale(viewport.zoom, viewport.zoom);

    const renderObject = (obj) => {
      ctx.save();

      ctx.strokeStyle = obj.color || "#25283b";
      ctx.fillStyle = obj.color || "#25283b";
      ctx.lineWidth = obj.width || 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = obj.opacity ?? 1;

      if (obj.type === "stroke") {
        const points = obj.points || [];

        if (points.length) {
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);

          if (points.length === 1) {
            ctx.lineTo(points[0].x + 0.1, points[0].y + 0.1);
          } else {
            for (let i = 1; i < points.length; i++) {
              ctx.lineTo(points[i].x, points[i].y);
            }
          }

          ctx.stroke();
        }
      }

      if (obj.type === "line") {
        ctx.beginPath();
        ctx.moveTo(obj.x, obj.y);
        ctx.lineTo(obj.x + obj.w, obj.y + obj.h);
        ctx.stroke();
      }

      if (obj.type === "rect") {
        ctx.strokeRect(obj.x, obj.y, obj.w, obj.h);
      }

      if (obj.type === "circle") {
        ctx.beginPath();

        ctx.ellipse(
          obj.x + obj.w / 2,
          obj.y + obj.h / 2,
          Math.abs(obj.w / 2),
          Math.abs(obj.h / 2),
          0,
          0,
          Math.PI * 2
        );

        ctx.stroke();
      }

      if (obj.type === "text") {
        ctx.font = `${obj.size || 24}px Arial`;
        ctx.fillText(obj.text || "", obj.x, obj.y);
      }

      ctx.restore();
    };

    dataRef.current.objects.forEach(renderObject);

    if (draftRef.current) {
      renderObject(draftRef.current);
    }

    ctx.restore();
  }, []);

  // --------------------------------------------------
  // COORDINATE CONVERSION
  // --------------------------------------------------

  const screenToWorld = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    const viewport = dataRef.current.viewport;

    return {
      x:
        (event.clientX -
          rect.left -
          rect.width / 2 -
          viewport.x) /
        viewport.zoom,

      y:
        (event.clientY -
          rect.top -
          rect.height / 2 -
          viewport.y) /
        viewport.zoom,
    };
  };

  // --------------------------------------------------
  // UNDO / REDO
  // --------------------------------------------------

  const saveHistory = () => {
    historyRef.current.push(
      clone(dataRef.current.objects)
    );

    if (historyRef.current.length > 80) {
      historyRef.current.shift();
    }

    redoRef.current = [];
  };

  const undo = () => {
    if (!historyRef.current.length) return;

    redoRef.current.push(
      clone(dataRef.current.objects)
    );

    dataRef.current.objects = historyRef.current.pop();

    draw();
    scheduleSave();
  };

  const redo = () => {
    if (!redoRef.current.length) return;

    historyRef.current.push(
      clone(dataRef.current.objects)
    );

    dataRef.current.objects = redoRef.current.pop();

    draw();
    scheduleSave();
  };

  // --------------------------------------------------
  // SAVING SYSTEM
  // --------------------------------------------------

  const saveSnapshot = async (boardId, data) => {
    try {
      const result = await api(
        `/api/whiteboards/${boardId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ data }),
        }
      );

      if (activeBoardIdRef.current === boardId) {
        setStatus("Saved");
        setError("");
      }

      if (result?.whiteboard) {
        setBoards((previous) =>
          previous.map((item) =>
            item.id === boardId
              ? { ...item, ...result.whiteboard }
              : item
          )
        );
      }
    } catch (err) {
      if (activeBoardIdRef.current === boardId) {
        setStatus("Save failed");
        setError(err.message || "Unable to save whiteboard.");
      }
    }
  };

  const flushPendingSave = () => {
    clearTimeout(saveTimerRef.current);

    const pending = pendingSaveRef.current;

    if (!pending) return;

    pendingSaveRef.current = null;

    saveSnapshot(pending.id, pending.data);
  };

  function scheduleSave() {
    const boardId = activeBoardIdRef.current;

    if (!boardId) return;

    setStatus("Saving...");

    pendingSaveRef.current = {
      id: boardId,
      data: clone(dataRef.current),
    };

    clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(() => {
      flushPendingSave();
    }, 800);
  }

  // --------------------------------------------------
  // LOAD WHITEBOARDS
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    const loadBoards = async () => {
      try {
        setLoading(true);

        const result = await api("/api/whiteboards");

        if (cancelled) return;

        const items = result.whiteboards || [];

        setBoards(items);

        if (items.length > 0) {
          setBoard(items[0]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load whiteboards.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadBoards();

    return () => {
      cancelled = true;
    };
  }, []);

  // --------------------------------------------------
  // BOARD SWITCHING
  // --------------------------------------------------

  useEffect(() => {
    if (!board) {
      activeBoardIdRef.current = null;
      return;
    }

    activeBoardIdRef.current = board.id;

    clearTimeout(saveTimerRef.current);
    pendingSaveRef.current = null;

    dataRef.current = board.data
      ? {
          ...createBlankData(),
          ...board.data,
          viewport: {
            ...createBlankData().viewport,
            ...(board.data.viewport || {}),
          },
          objects: board.data.objects || [],
        }
      : createBlankData();

    historyRef.current = [];
    redoRef.current = [];
    draftRef.current = null;
    actionRef.current = null;

    setZoom(dataRef.current.viewport.zoom || 1);
    setStatus("Saved");
    setError("");

    requestAnimationFrame(draw);
  }, [board, draw]);

  // --------------------------------------------------
  // RESIZE
  // --------------------------------------------------

  useEffect(() => {
    const wrapper = wrapRef.current;

    if (!wrapper) return;

    const observer = new ResizeObserver(() => draw());

    observer.observe(wrapper);

    return () => observer.disconnect();
  }, [draw, board]);

  // --------------------------------------------------
  // ERASER
  // --------------------------------------------------

  const isNearObject = (obj, point, radius) => {
    if (obj.type === "stroke") {
      return (obj.points || []).some(
        (p) =>
          Math.hypot(
            p.x - point.x,
            p.y - point.y
          ) < radius
      );
    }

    if (obj.type === "text") {
      return (
        point.x >= obj.x - radius &&
        point.x <= obj.x + (obj.text || "").length * (obj.size || 24) * 0.7 + radius &&
        point.y >= obj.y - (obj.size || 24) - radius &&
        point.y <= obj.y + radius
      );
    }

    const left = Math.min(obj.x, obj.x + obj.w) - radius;
    const right = Math.max(obj.x, obj.x + obj.w) + radius;
    const top = Math.min(obj.y, obj.y + obj.h) - radius;
    const bottom = Math.max(obj.y, obj.y + obj.h) + radius;

    return (
      point.x >= left &&
      point.x <= right &&
      point.y >= top &&
      point.y <= bottom
    );
  };

  const eraseAt = (point) => {
    const objects = dataRef.current.objects;

    const index = objects.findLastIndex((obj) =>
      isNearObject(obj, point, size * 3)
    );

    if (index === -1) return false;

    if (!actionRef.current.historySaved) {
      saveHistory();
      actionRef.current.historySaved = true;
    }

    objects.splice(index, 1);

    return true;
  };

  // --------------------------------------------------
  // POINTER EVENTS
  // --------------------------------------------------

  const pointerDown = (event) => {
    if (!board) return;

    event.preventDefault();

    event.currentTarget.setPointerCapture(event.pointerId);

    const point = screenToWorld(event);

    if (tool === "pan" || event.button === 1) {
      actionRef.current = {
        kind: "pan",
        startX: event.clientX,
        startY: event.clientY,
        viewX: dataRef.current.viewport.x,
        viewY: dataRef.current.viewport.y,
      };

      return;
    }

    if (tool === "text") {
      const value = window.prompt("Enter your text:");

      if (!value?.trim()) return;

      saveHistory();

      dataRef.current.objects.push({
        type: "text",
        x: point.x,
        y: point.y,
        text: value.trim(),
        color,
        size: Math.max(14, size * 6),
      });

      draw();
      scheduleSave();

      return;
    }

    if (tool === "eraser") {
      actionRef.current = {
        kind: "erase",
        historySaved: false,
        changed: false,
      };

      if (eraseAt(point)) {
        actionRef.current.changed = true;
        draw();
      }

      return;
    }

    actionRef.current = {
      kind: "draw",
      start: point,
    };

    if (tool === "pen" || tool === "highlighter") {
      draftRef.current = {
        type: "stroke",
        points: [point],
        color,
        width: size,
        opacity: tool === "highlighter" ? 0.28 : 1,
      };
    } else {
      draftRef.current = {
        type: tool,
        x: point.x,
        y: point.y,
        w: 0,
        h: 0,
        color,
        width: size,
      };
    }

    draw();
  };

  const pointerMove = (event) => {
    const action = actionRef.current;

    if (!action) return;

    event.preventDefault();

    if (action.kind === "pan") {
      dataRef.current.viewport.x =
        action.viewX + event.clientX - action.startX;

      dataRef.current.viewport.y =
        action.viewY + event.clientY - action.startY;

      draw();
      return;
    }

    const point = screenToWorld(event);

    if (action.kind === "erase") {
      if (eraseAt(point)) {
        action.changed = true;
        draw();
      }

      return;
    }

    if (draftRef.current?.type === "stroke") {
      const points = draftRef.current.points;
      const last = points[points.length - 1];

      if (
        Math.hypot(point.x - last.x, point.y - last.y) > 0.5
      ) {
        points.push(point);
      }
    } else if (draftRef.current) {
      draftRef.current.w = point.x - action.start.x;
      draftRef.current.h = point.y - action.start.y;
    }

    draw();
  };

  const pointerUp = () => {
    const action = actionRef.current;

    if (!action) return;

    if (action.kind === "draw" && draftRef.current) {
      const draft = draftRef.current;

      const valid =
        draft.type === "stroke"
          ? draft.points.length > 0
          : Math.abs(draft.w) + Math.abs(draft.h) > 2;

      if (valid) {
        saveHistory();
        dataRef.current.objects.push(draft);
        scheduleSave();
      }

      draftRef.current = null;
    }

    if (action.kind === "erase" && action.changed) {
      scheduleSave();
    }

    if (action.kind === "pan") {
      scheduleSave();
    }

    actionRef.current = null;

    draw();
  };

  // --------------------------------------------------
  // ZOOM
  // --------------------------------------------------

  const changeZoom = (amount) => {
    const current = dataRef.current.viewport.zoom;

    const next = Math.min(
      4,
      Math.max(0.2, current + amount)
    );

    dataRef.current.viewport.zoom = Number(next.toFixed(2));

    setZoom(next);

    draw();
    scheduleSave();
  };

  const handleWheel = (event) => {
    event.preventDefault();

    if (event.deltaY < 0) {
      changeZoom(0.1);
    } else {
      changeZoom(-0.1);
    }
  };

  // --------------------------------------------------
  // BOARD MANAGEMENT
  // --------------------------------------------------

  const createBoard = async () => {
    const title = window.prompt(
      "Enter whiteboard name:",
      `Whiteboard ${boards.length + 1}`
    );

    if (!title?.trim()) return;

    try {
      const result = await api("/api/whiteboards", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          data: createBlankData(),
        }),
      });

      if (!result.whiteboard) {
        throw new Error("Invalid server response.");
      }

      setBoards((previous) => [
        result.whiteboard,
        ...previous,
      ]);

      setBoard(result.whiteboard);
      setShowBoards(false);
    } catch (err) {
      setError(err.message || "Unable to create whiteboard.");
    }
  };

  const renameBoard = async () => {
    if (!board) return;

    const title = window.prompt(
      "Rename whiteboard:",
      board.title
    );

    if (!title?.trim() || title.trim() === board.title) {
      return;
    }

    try {
      const result = await api(
        `/api/whiteboards/${board.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
          }),
        }
      );

      if (!result.whiteboard) {
        throw new Error("Invalid server response.");
      }

      setBoard(result.whiteboard);

      setBoards((previous) =>
        previous.map((item) =>
          item.id === board.id
            ? result.whiteboard
            : item
        )
      );
    } catch (err) {
      setError(err.message || "Unable to rename whiteboard.");
    }
  };

  const deleteBoard = async () => {
    if (!board) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete "${board.title}"?`
    );

    if (!confirmed) return;

    try {
      flushPendingSave();

      await api(`/api/whiteboards/${board.id}`, {
        method: "DELETE",
      });

      const remaining = boards.filter(
        (item) => item.id !== board.id
      );

      setBoards(remaining);
      setBoard(remaining[0] || null);
    } catch (err) {
      setError(err.message || "Unable to delete whiteboard.");
    }
  };

  // --------------------------------------------------
  // CLEAR CANVAS
  // --------------------------------------------------

  const clearCanvas = () => {
    if (!window.confirm("Clear the entire whiteboard?")) {
      return;
    }

    saveHistory();

    dataRef.current.objects = [];

    draw();
    scheduleSave();
  };

  // --------------------------------------------------
  // KEYBOARD SHORTCUTS
  // --------------------------------------------------

  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;

      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (event.ctrlKey && event.key.toLowerCase() === "z") {
        event.preventDefault();

        if (event.shiftKey) redo();
        else undo();
      }

      if (event.ctrlKey && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  });

  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------

  const logout = async () => {
    flushPendingSave();

    await api("/api/auth/logout", {
      method: "POST",
      body: "{}",
    }).catch(() => {});

    navigate("/", { replace: true });
  };

  // --------------------------------------------------
  // TOOL BUTTON
  // --------------------------------------------------

  const ToolButton = ({ name, icon, label }) => (
    <button
      type="button"
      title={label}
      onClick={() => setTool(name)}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold transition ${
        tool === name
          ? "bg-orange-100 text-[#ff7417]"
          : "text-gray-600 hover:bg-gray-100"
      }`}
    >
      {icon}
    </button>
  );

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <main className="min-h-screen bg-[#f7f8fc]">
      <Nav onLogout={logout} />

      <div className="mx-auto flex w-[97%] max-w-[1600px] flex-col gap-3 py-4">

        {/* TOP TOOLBAR */}

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">

          <button
            onClick={() => navigate("/home")}
            className="rounded-xl px-3 py-2 text-sm font-bold text-gray-500 hover:bg-orange-50"
          >
            ← Back
          </button>

          {board ? (
            <>
              <button
                onClick={renameBoard}
                className="max-w-[200px] truncate rounded-xl px-3 py-2 text-sm font-black text-gray-800 hover:bg-orange-50"
                title="Rename whiteboard"
              >
                ✎ {board.title}
              </button>

              <span
                className={`text-xs font-semibold ${
                  status === "Save failed"
                    ? "text-red-500"
                    : status === "Saving..."
                    ? "text-orange-500"
                    : "text-green-600"
                }`}
              >
                {status}
              </span>

              <div className="mx-1 h-6 w-px bg-gray-200" />

              <button
                onClick={undo}
                title="Undo (Ctrl + Z)"
                className="tool-btn"
              >
                ↶
              </button>

              <button
                onClick={redo}
                title="Redo (Ctrl + Y)"
                className="tool-btn"
              >
                ↷
              </button>

              <div className="mx-1 h-6 w-px bg-gray-200" />

              <button
                onClick={() => changeZoom(-0.1)}
                className="tool-btn"
              >
                −
              </button>

              <span className="w-12 text-center text-xs font-bold text-gray-600">
                {Math.round(zoom * 100)}%
              </span>

              <button
                onClick={() => changeZoom(0.1)}
                className="tool-btn"
              >
                +
              </button>

              <button
                onClick={() => {
                  dataRef.current.viewport = {
                    x: 0,
                    y: 0,
                    zoom: 1,
                  };

                  setZoom(1);
                  draw();
                  scheduleSave();
                }}
                className="rounded-xl px-3 py-2 text-xs font-bold text-gray-500 hover:bg-gray-100"
              >
                Reset view
              </button>

              <button
                onClick={clearCanvas}
                className="rounded-xl px-3 py-2 text-xs font-bold text-red-500 hover:bg-red-50"
              >
                Clear
              </button>
            </>
          ) : (
            <strong className="px-2 text-sm text-gray-700">
              My Whiteboards
            </strong>
          )}

          <button
            onClick={createBoard}
            className="ml-auto rounded-xl bg-[#ff7417] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-orange-600"
          >
            + New Board
          </button>
        </div>

        {/* ERROR MESSAGE */}

        {error && (
          <div className="flex items-center justify-between rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-600">
            <span>{error}</span>

            <button
              onClick={() => setError("")}
              className="font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* MAIN AREA */}

        {loading ? (
          <div className="flex min-h-[65vh] items-center justify-center rounded-2xl bg-white">
            <div className="text-sm font-semibold text-gray-400">
              Loading whiteboards...
            </div>
          </div>
        ) : !board ? (
          <div className="flex min-h-[65vh] flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
            <div className="text-5xl">✎</div>

            <h1 className="mt-4 text-2xl font-black text-gray-800">
              Create your first whiteboard
            </h1>

            <p className="mt-2 max-w-md text-sm text-gray-400">
              Write notes, draw diagrams, explain concepts,
              and save your work in one place.
            </p>

            <button
              onClick={createBoard}
              className="mt-6 rounded-xl bg-[#ff7417] px-6 py-3 text-sm font-bold text-white hover:bg-orange-600"
            >
              Create Whiteboard
            </button>
          </div>
        ) : (
          <div className="flex min-h-[calc(100vh-155px)] gap-3">

            {/* LEFT TOOLBAR */}

            <div className="flex w-[58px] shrink-0 flex-col items-center gap-2 rounded-2xl border border-gray-100 bg-white p-2 shadow-sm">

              <ToolButton
                name="pen"
                icon="✎"
                label="Pen"
              />

              <ToolButton
                name="highlighter"
                icon="▰"
                label="Highlighter"
              />

              <ToolButton
                name="eraser"
                icon="⌫"
                label="Eraser"
              />

              <div className="my-1 h-px w-8 bg-gray-200" />

              <ToolButton
                name="line"
                icon="╱"
                label="Line"
              />

              <ToolButton
                name="rect"
                icon="□"
                label="Rectangle"
              />

              <ToolButton
                name="circle"
                icon="○"
                label="Circle"
              />

              <ToolButton
                name="text"
                icon="T"
                label="Text"
              />

              <div className="my-1 h-px w-8 bg-gray-200" />

              <ToolButton
                name="pan"
                icon="✋"
                label="Move canvas"
              />

              <input
                type="color"
                title="Choose color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
                className="h-9 w-9 cursor-pointer rounded-lg border border-gray-200 bg-white p-1"
              />

              <div className="mt-2 flex flex-col items-center gap-2">
                <span className="text-[10px] font-bold text-gray-400">
                  SIZE
                </span>

                <input
                  type="range"
                  min="1"
                  max="30"
                  value={size}
                  onChange={(event) =>
                    setSize(Number(event.target.value))
                  }
                  className="h-24 cursor-pointer [writing-mode:vertical-lr]"
                />

                <span className="text-xs font-bold text-gray-500">
                  {size}
                </span>
              </div>
            </div>

            {/* CANVAS */}

            <div
              ref={wrapRef}
              className="relative min-h-[calc(100vh-155px)] min-w-0 flex-1 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm"
            >
              <canvas
                ref={canvasRef}
                onPointerDown={pointerDown}
                onPointerMove={pointerMove}
                onPointerUp={pointerUp}
                onPointerCancel={pointerUp}
                onLostPointerCapture={pointerUp}
                onWheel={handleWheel}
                className={`block h-full w-full touch-none ${
                  tool === "pan"
                    ? "cursor-grab"
                    : tool === "eraser"
                    ? "cursor-cell"
                    : "cursor-crosshair"
                }`}
              />

              <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/90 px-3 py-2 text-[11px] font-medium text-gray-400 shadow-sm">
                Scroll to zoom · Select hand tool to move canvas
              </div>
            </div>

            {/* RIGHT SIDEBAR */}

            <aside className="hidden w-52 shrink-0 flex-col rounded-2xl border border-gray-100 bg-white p-3 shadow-sm lg:flex">

              <p className="px-2 text-xs font-black uppercase tracking-widest text-gray-400">
                My Whiteboards
              </p>

              <button
                onClick={createBoard}
                className="mt-3 rounded-xl bg-orange-50 p-3 text-left text-sm font-bold text-[#ff7417] hover:bg-orange-100"
              >
                + Create new board
              </button>

              <div className="mt-2 flex-1 overflow-y-auto">
                {boards.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.id === board.id) return;

                      flushPendingSave();
                      setBoard(item);
                    }}
                    className={`mt-2 w-full truncate rounded-xl p-3 text-left text-sm font-bold transition ${
                      item.id === board.id
                        ? "bg-orange-50 text-[#ff7417]"
                        : "text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    ✎ {item.title}
                  </button>
                ))}
              </div>

              <button
                onClick={deleteBoard}
                className="mt-4 rounded-xl p-3 text-left text-xs font-bold text-red-500 hover:bg-red-50"
              >
                Delete current board
              </button>
            </aside>

          </div>
        )}
      </div>
    </main>
  );
}
