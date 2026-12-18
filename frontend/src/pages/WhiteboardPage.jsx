import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, Nav } from "./contentApi.jsx";

const PAGE_WIDTH = 1200;
const PAGE_HEIGHT = 750;
const MAX_HISTORY = 60;
const SAVE_DEBOUNCE_MS = 700;
const MIN_POINT_DIST = 0.75;

const colors = [
  "#25283b",
  "#ff7417",
  "#e53935",
  "#1976d2",
  "#2e7d32",
  "#8e44ad",
];

const clone = (value) => JSON.parse(JSON.stringify(value));

const newPage = (number) => ({
  id: `page-${Date.now()}-${number}-${Math.random().toString(36).slice(2, 6)}`,
  name: `Page ${number}`,
  objects: [],
});

const blankData = () => ({ version: 2, activePage: 0, pages: [newPage(1)] });

const normalizeData = (raw) => {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (Array.isArray(data?.pages) && data.pages.length) {
    const pages = data.pages.map((page, index) => ({
      id: page?.id || `page-${index + 1}`,
      name: page?.name || `Page ${index + 1}`,
      objects: Array.isArray(page?.objects) ? clone(page.objects) : [],
    }));
    const rawIndex = Number(data.activePage);
    const activePage = Number.isFinite(rawIndex)
      ? Math.max(0, Math.min(Math.floor(rawIndex), pages.length - 1))
      : 0;
    return { version: 2, activePage, pages };
  }
  return {
    version: 2,
    activePage: 0,
    pages: [
      {
        ...newPage(1),
        objects: Array.isArray(data?.objects) ? clone(data.objects) : [],
      },
    ],
  };
};

const pointToSegmentDistance = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

const getTextWidth = (ctx, object) => {
  if (!ctx || typeof object.text !== "string") return 80;
  ctx.save();
  ctx.font = `${object.size || 24}px sans-serif`;
  const width = ctx.measureText(object.text).width;
  ctx.restore();
  return Math.max(12, width);
};

const getObjectBounds = (ctx, object) => {
  if (!object) return null;
  if (object.type === "stroke") {
    if (!Array.isArray(object.points) || !object.points.length) return null;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < object.points.length; i += 1) {
      const p = object.points[i];
      if (p.x < left) left = p.x;
      if (p.y < top) top = p.y;
      if (p.x > right) right = p.x;
      if (p.y > bottom) bottom = p.y;
    }
    return { left, top, right, bottom };
  }
  if (object.type === "text") {
    const fontSize = object.size || 24;
    const width = getTextWidth(ctx, object);
    return {
      left: object.x,
      top: object.y - fontSize * 0.9,
      right: object.x + width,
      bottom: object.y + fontSize * 0.25,
    };
  }
  const w = object.w ?? 0;
  const h = object.h ?? 0;
  return {
    left: Math.min(object.x, object.x + w),
    top: Math.min(object.y, object.y + h),
    right: Math.max(object.x, object.x + w),
    bottom: Math.max(object.y, object.y + h),
  };
};

const hitTestObject = (ctx, object, point) => {
  if (!object) return false;
  if (object.type === "stroke") {
    const pts = object.points;
    if (!Array.isArray(pts) || !pts.length) return false;
    const threshold = Math.max(10, (object.width || 4) / 2 + 6);
    if (pts.length === 1) {
      return Math.hypot(point.x - pts[0].x, point.y - pts[0].y) <= threshold;
    }
    for (let i = 0; i < pts.length - 1; i += 1) {
      const dist = pointToSegmentDistance(
        point.x,
        point.y,
        pts[i].x,
        pts[i].y,
        pts[i + 1].x,
        pts[i + 1].y,
      );
      if (dist <= threshold) return true;
    }
    return false;
  }
  if (object.type === "line") {
    const threshold = Math.max(10, (object.width || 4) / 2 + 6);
    return (
      pointToSegmentDistance(
        point.x,
        point.y,
        object.x,
        object.y,
        object.x + (object.w ?? 0),
        object.y + (object.h ?? 0),
      ) <= threshold
    );
  }
  if (object.type === "circle") {
    const w = object.w ?? 0;
    const h = object.h ?? 0;
    const cx = object.x + w / 2;
    const cy = object.y + h / 2;
    const rx = Math.abs(w / 2) + 8;
    const ry = Math.abs(h / 2) + 8;
    const nx = (point.x - cx) / rx;
    const ny = (point.y - cy) / ry;
    return nx * nx + ny * ny <= 1;
  }
  const box = getObjectBounds(ctx, object);
  if (!box) return false;
  const pad = 8;
  return (
    point.x >= box.left - pad &&
    point.x <= box.right + pad &&
    point.y >= box.top - pad &&
    point.y <= box.bottom + pad
  );
};

const drawObject = (ctx, object) => {
  if (!object) return;
  ctx.save();
  const width = object.width || 4;
  ctx.strokeStyle = object.color || "#25283b";
  ctx.fillStyle = object.color || "#25283b";
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = object.opacity ?? 1;

  if (object.type === "stroke") {
    const pts = object.points;
    if (Array.isArray(pts) && pts.length > 0) {
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, Math.max(0.5, width / 2), 0, Math.PI * 2);
        ctx.fill();
      } else if (pts.length === 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const midX = (pts[i].x + pts[i + 1].x) / 2;
          const midY = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
    }
  } else if (object.type === "line") {
    ctx.beginPath();
    ctx.moveTo(object.x, object.y);
    ctx.lineTo(object.x + (object.w ?? 0), object.y + (object.h ?? 0));
    ctx.stroke();
  } else if (object.type === "rect") {
    ctx.strokeRect(object.x, object.y, object.w ?? 0, object.h ?? 0);
  } else if (object.type === "circle") {
    const w = object.w ?? 0;
    const h = object.h ?? 0;
    if (Math.abs(w) > 0 || Math.abs(h) > 0) {
      ctx.beginPath();
      ctx.ellipse(
        object.x + w / 2,
        object.y + h / 2,
        Math.abs(w / 2),
        Math.abs(h / 2),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
  } else if (object.type === "text" && typeof object.text === "string") {
    ctx.font = `${object.size || 24}px sans-serif`;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(object.text, object.x, object.y);
  }

  ctx.restore();
};

const getCursorForTool = (tool) => {
  if (tool === "select") return "cursor-move";
  if (tool === "text") return "cursor-text";
  if (tool === "delete") return "cursor-pointer";
  return "cursor-crosshair";
};

export default function WhiteboardPage() {
  const navigate = useNavigate();

  const canvasRef = useRef(null);
  const dataRef = useRef(blankData());
  const boardIdRef = useRef(null);
  const actionRef = useRef(null);
  const draftRef = useRef(null);
  const historyRef = useRef([]);
  const redoRef = useRef([]);
  const selectedRef = useRef(null);
  const rafRef = useRef(null);
  const saveTimerRef = useRef(null);
  const mountedRef = useRef(true);

  // Per-board save queue so saves never overwrite newer edits or leak across boards
  const dirtyBoardRef = useRef(null);
  const latestDataRef = useRef(new Map());
  const pendingSavesRef = useRef(new Map());
  const inFlightRef = useRef(new Set());
  const deletedIdsRef = useRef(new Set());

  const [boards, setBoards] = useState([]);
  const [activeBoardId, setActiveBoardId] = useState(null);
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState(colors[0]);
  const [size, setSize] = useState(4);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState("Saved");
  const [error, setError] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const board = boards.find((item) => item.id === activeBoardId) || null;

  const getActivePage = () => {
    const pages = dataRef.current.pages;
    const safeIndex = Math.max(
      0,
      Math.min(dataRef.current.activePage || 0, pages.length - 1),
    );
    dataRef.current.activePage = safeIndex;
    return pages[safeIndex];
  };

  const getObjects = () => getActivePage()?.objects || [];

  const setSelectedState = useCallback((value) => {
    selectedRef.current = value;
    setSelected(value);
  }, []);

  const syncMetaUI = useCallback(() => {
    setPageIndex(dataRef.current.activePage);
    setPageCount(dataRef.current.pages.length);
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(redoRef.current.length > 0);
  }, []);

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const targetW = Math.round(PAGE_WIDTH * ratio);
    const targetH = Math.round(PAGE_HEIGHT * ratio);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

    const list = getObjects();
    for (let i = 0; i < list.length; i += 1) {
      drawObject(ctx, list[i]);
    }
    if (draftRef.current) {
      drawObject(ctx, draftRef.current);
    }

    const sel = selectedRef.current;
    if (sel !== null && list[sel]) {
      const object = list[sel];
      const box = getObjectBounds(ctx, object);
      if (box) {
        const pad =
          object.type === "text" ? 6 : Math.max(6, (object.width || 4) / 2 + 4);
        ctx.save();
        ctx.strokeStyle = "#ff7417";
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 2;
        ctx.strokeRect(
          box.left - pad,
          box.top - pad,
          box.right - box.left + pad * 2,
          box.bottom - box.top + pad * 2,
        );
        ctx.restore();
      }
    }
  }, []);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      drawNow();
    });
  }, [drawNow]);

  const runSaveQueue = useCallback(async (id) => {
    if (inFlightRef.current.has(id) || deletedIdsRef.current.has(id)) return;
    const payload = pendingSavesRef.current.get(id);
    if (!payload) return;

    pendingSavesRef.current.delete(id);
    inFlightRef.current.add(id);

    try {
      const result = await api(`/api/whiteboards/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ data: payload }),
      });
      if (deletedIdsRef.current.has(id)) return;
      if (mountedRef.current) {
        setBoards((items) =>
          items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...result.whiteboard,
                  data: latestDataRef.current.get(id) || payload,
                }
              : item,
          ),
        );
        const hasMoreWork =
          pendingSavesRef.current.has(id) || dirtyBoardRef.current === id;
        if (boardIdRef.current === id && !hasMoreWork) {
          setStatus("Saved");
        }
      }
    } catch (e) {
      if (deletedIdsRef.current.has(id)) return;
      if (!pendingSavesRef.current.has(id)) {
        pendingSavesRef.current.set(id, payload);
      }
      if (mountedRef.current && boardIdRef.current === id) {
        setStatus("Save failed");
        setError(e.message || "Failed to save whiteboard.");
      }
      return;
    } finally {
      inFlightRef.current.delete(id);
    }

    if (pendingSavesRef.current.has(id) && !deletedIdsRef.current.has(id)) {
      runSaveQueue(id);
    }
  }, []);

  const flushBoard = useCallback(
    (id) => {
      if (!id || deletedIdsRef.current.has(id)) return;
      if (id === dirtyBoardRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        const snapshotData = clone(dataRef.current);
        latestDataRef.current.set(id, snapshotData);
        pendingSavesRef.current.set(id, snapshotData);
        dirtyBoardRef.current = null;
      }
      if (pendingSavesRef.current.has(id)) {
        if (mountedRef.current && boardIdRef.current === id) {
          setStatus("Saving...");
          setError("");
        }
        runSaveQueue(id);
      }
    },
    [runSaveQueue],
  );

  const scheduleSave = useCallback(() => {
    const id = boardIdRef.current;
    if (!id || deletedIdsRef.current.has(id)) return;
    dirtyBoardRef.current = id;
    setStatus("Saving...");
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      flushBoard(id);
    }, SAVE_DEBOUNCE_MS);
  }, [flushBoard]);

  const activateBoard = useCallback(
    (nextBoard) => {
      if (!nextBoard) {
        if (boardIdRef.current) flushBoard(boardIdRef.current);
        boardIdRef.current = null;
        dataRef.current = blankData();
        historyRef.current = [];
        redoRef.current = [];
        actionRef.current = null;
        draftRef.current = null;
        setActiveBoardId(null);
        setSelectedState(null);
        setStatus("Saved");
        syncMetaUI();
        return;
      }
      if (nextBoard.id === boardIdRef.current) return;

      if (boardIdRef.current) {
        flushBoard(boardIdRef.current);
      }

      const cached = latestDataRef.current.get(nextBoard.id);
      const data = normalizeData(cached || nextBoard.data);
      latestDataRef.current.set(nextBoard.id, data);

      boardIdRef.current = nextBoard.id;
      dataRef.current = clone(data);
      historyRef.current = [];
      redoRef.current = [];
      actionRef.current = null;
      draftRef.current = null;

      setActiveBoardId(nextBoard.id);
      setSelectedState(null);
      setError("");
      if (inFlightRef.current.has(nextBoard.id)) {
        setStatus("Saving...");
      } else if (pendingSavesRef.current.has(nextBoard.id)) {
        setStatus("Save failed");
      } else {
        setStatus("Saved");
      }
      syncMetaUI();
      scheduleDraw();
    },
    [flushBoard, setSelectedState, syncMetaUI, scheduleDraw],
  );

  const snapshot = () =>
    JSON.stringify({
      activePage: dataRef.current.activePage,
      pages: dataRef.current.pages,
    });

  const restoreSnapshot = useCallback((raw) => {
    const parsed = JSON.parse(raw);
    const pages =
      Array.isArray(parsed?.pages) && parsed.pages.length
        ? parsed.pages
        : [newPage(1)];
    const activePage = Math.max(
      0,
      Math.min(Number(parsed?.activePage) || 0, pages.length - 1),
    );
    dataRef.current = { version: 2, activePage, pages };
  }, []);

  const commit = useCallback(
    (before) => {
      const after = snapshot();
      if (before && before === after) {
        scheduleDraw();
        return;
      }
      if (before) {
        historyRef.current.push(before);
        if (historyRef.current.length > MAX_HISTORY) {
          historyRef.current.shift();
        }
      }
      redoRef.current = [];
      syncMetaUI();
      scheduleSave();
      scheduleDraw();
    },
    [syncMetaUI, scheduleSave, scheduleDraw],
  );

  const undo = useCallback(() => {
    if (!historyRef.current.length) return;
    actionRef.current = null;
    draftRef.current = null;
    redoRef.current.push(snapshot());
    restoreSnapshot(historyRef.current.pop());
    setSelectedState(null);
    syncMetaUI();
    scheduleSave();
    scheduleDraw();
  }, [restoreSnapshot, setSelectedState, syncMetaUI, scheduleSave, scheduleDraw]);

  const redo = useCallback(() => {
    if (!redoRef.current.length) return;
    actionRef.current = null;
    draftRef.current = null;
    historyRef.current.push(snapshot());
    restoreSnapshot(redoRef.current.pop());
    setSelectedState(null);
    syncMetaUI();
    scheduleSave();
    scheduleDraw();
  }, [restoreSnapshot, setSelectedState, syncMetaUI, scheduleSave, scheduleDraw]);

  const deleteSelected = useCallback(() => {
    const sel = selectedRef.current;
    if (sel === null) return;
    const list = getObjects();
    if (!list[sel]) {
      setSelectedState(null);
      return;
    }
    const before = snapshot();
    list.splice(sel, 1);
    setSelectedState(null);
    commit(before);
  }, [commit, setSelectedState]);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    api("/api/whiteboards")
      .then((result) => {
        if (cancelled) return;
        const list = result.whiteboards || [];
        setBoards(list);
        if (list[0]) activateBoard(list[0]);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || "Failed to load whiteboards.");
      });
    return () => {
      cancelled = true;
    };
  }, [activateBoard]);

  // Draw after the canvas mounts when switching from empty state to a board
  useEffect(() => {
    if (activeBoardId) {
      drawNow();
    }
  }, [activeBoardId, drawNow]);

  // Redraw cleanly if DPR/viewport changes
  useEffect(() => {
    const onResize = () => scheduleDraw();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [scheduleDraw]);

  // Keyboard shortcuts (registered once)
  useEffect(() => {
    const onKey = (event) => {
      const tag = document.activeElement?.tagName;
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        document.activeElement?.isContentEditable;
      if (isEditable) return;

      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;

      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && key === "y") {
        event.preventDefault();
        redo();
      } else if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selectedRef.current !== null
      ) {
        event.preventDefault();
        deleteSelected();
      } else if (event.key === "Escape" && selectedRef.current !== null) {
        setSelectedState(null);
        scheduleDraw();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, deleteSelected, setSelectedState, scheduleDraw]);

  // Warn before closing tab with unsaved changes, and flush pending save on unmount
  useEffect(() => {
    mountedRef.current = true;
    const onBeforeUnload = (event) => {
      if (
        dirtyBoardRef.current ||
        pendingSavesRef.current.size > 0 ||
        inFlightRef.current.size > 0
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (dirtyBoardRef.current) {
        flushBoard(dirtyBoardRef.current);
      }
    };
  }, [flushBoard]);

  const pointFromEvent = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((event.clientX - rect.left) * PAGE_WIDTH) / rect.width,
      y: ((event.clientY - rect.top) * PAGE_HEIGHT) / rect.height,
    };
  };

  const hitTest = (point) => {
    const ctx = canvasRef.current?.getContext("2d");
    const list = getObjects();
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (hitTestObject(ctx, list[index], point)) return index;
    }
    return null;
  };

  const pointerDown = (event) => {
    if (!boardIdRef.current) return;
    // Ignore right/middle mouse clicks and extra fingers while drawing
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (actionRef.current) return;

    const point = pointFromEvent(event);
    if (!point) return;

    if (tool === "text") {
      const text = window.prompt("Text to add");
      if (text?.trim()) {
        const before = snapshot();
        getObjects().push({
          type: "text",
          x: point.x,
          y: point.y,
          text: text.trim(),
          color,
          size: Math.max(12, size * 5),
        });
        commit(before);
      }
      return;
    }

    if (tool === "delete") {
      const index = hitTest(point);
      if (index !== null) {
        const before = snapshot();
        getObjects().splice(index, 1);
        setSelectedState(null);
        commit(before);
      }
      return;
    }

    if (tool === "select") {
      const index = hitTest(point);
      setSelectedState(index);
      scheduleDraw();
      if (index !== null) {
        event.currentTarget.setPointerCapture(event.pointerId);
        actionRef.current = {
          kind: "move",
          pointerId: event.pointerId,
          index,
          last: point,
          before: snapshot(),
        };
      }
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    actionRef.current = {
      kind: "draw",
      pointerId: event.pointerId,
      start: point,
      before: snapshot(),
    };
    if (tool === "pen" || tool === "highlighter") {
      draftRef.current = {
        type: "stroke",
        points: [point],
        color,
        width: size,
        opacity: tool === "highlighter" ? 0.25 : 1,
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
    scheduleDraw();
  };

  const pointerMove = (event) => {
    const action = actionRef.current;
    if (!action || event.pointerId !== action.pointerId) return;

    if (action.kind === "move") {
      const point = pointFromEvent(event);
      if (!point) return;
      const object = getObjects()[action.index];
      if (!object) return;
      const dx = point.x - action.last.x;
      const dy = point.y - action.last.y;
      if (object.type === "stroke" && Array.isArray(object.points)) {
        for (let i = 0; i < object.points.length; i += 1) {
          object.points[i].x += dx;
          object.points[i].y += dy;
        }
      } else {
        object.x += dx;
        object.y += dy;
      }
      action.last = point;
      scheduleDraw();
      return;
    }

    const draft = draftRef.current;
    if (!draft) return;

    if (draft.type === "stroke") {
      const coalesced =
        typeof event.getCoalescedEvents === "function"
          ? event.getCoalescedEvents()
          : null;
      const events = coalesced?.length ? coalesced : [event];
      let added = false;
      for (let i = 0; i < events.length; i += 1) {
        const pt = pointFromEvent(events[i]);
        if (!pt) continue;
        const prev = draft.points[draft.points.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= MIN_POINT_DIST) {
          draft.points.push(pt);
          added = true;
        }
      }
      if (added) scheduleDraw();
    } else {
      const point = pointFromEvent(event);
      if (!point) return;
      draft.w = point.x - action.start.x;
      draft.h = point.y - action.start.y;
      scheduleDraw();
    }
  };

  const finishPointer = (event) => {
    const action = actionRef.current;
    if (!action || event.pointerId !== action.pointerId) return;
    actionRef.current = null;

    try {
      if (event.currentTarget?.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors when pointer capture was already lost
    }

    if (action.kind === "draw" && draftRef.current) {
      const draft = draftRef.current;
      draftRef.current = null;
      const isValid =
        draft.type === "stroke"
          ? draft.points.length >= 1
          : Math.hypot(draft.w, draft.h) > 2;
      if (isValid) {
        getObjects().push(draft);
        commit(action.before);
      } else {
        scheduleDraw();
      }
    } else if (action.kind === "move") {
      commit(action.before);
    }
  };

  const changeTool = (nextTool) => {
    setTool(nextTool);
    if (nextTool !== "select" && selectedRef.current !== null) {
      setSelectedState(null);
      scheduleDraw();
    }
  };

  const goToPage = (nextIndex) => {
    const pages = dataRef.current.pages;
    if (!pages.length) return;
    const clamped = Math.max(0, Math.min(nextIndex, pages.length - 1));
    if (clamped === dataRef.current.activePage) return;
    actionRef.current = null;
    draftRef.current = null;
    dataRef.current.activePage = clamped;
    setSelectedState(null);
    syncMetaUI();
    scheduleSave();
    scheduleDraw();
  };

  const addPage = () => {
    actionRef.current = null;
    draftRef.current = null;
    const before = snapshot();
    dataRef.current.pages.push(newPage(dataRef.current.pages.length + 1));
    dataRef.current.activePage = dataRef.current.pages.length - 1;
    setSelectedState(null);
    commit(before);
  };

  const removePage = () => {
    if (dataRef.current.pages.length <= 1) return;
    if (!window.confirm("Delete this page?")) return;
    actionRef.current = null;
    draftRef.current = null;
    const before = snapshot();
    dataRef.current.pages.splice(dataRef.current.activePage, 1);
    dataRef.current.activePage = Math.max(
      0,
      Math.min(dataRef.current.activePage, dataRef.current.pages.length - 1),
    );
    setSelectedState(null);
    commit(before);
  };

  const clearPage = () => {
    const page = getActivePage();
    if (!page || !page.objects.length) return;
    if (!window.confirm("Clear this page?")) return;
    actionRef.current = null;
    draftRef.current = null;
    const before = snapshot();
    page.objects = [];
    setSelectedState(null);
    commit(before);
  };

  const createBoard = async () => {
    const title = window.prompt(
      "Whiteboard name",
      `Whiteboard ${boards.length + 1}`,
    );
    if (!title?.trim()) return;
    try {
      const result = await api("/api/whiteboards", {
        method: "POST",
        body: JSON.stringify({ title: title.trim() }),
      });
      setBoards((items) => [result.whiteboard, ...items]);
      activateBoard(result.whiteboard);
    } catch (e) {
      setError(e.message || "Failed to create whiteboard.");
    }
  };

  const rename = async () => {
    if (!board) return;
    const targetId = board.id;
    const title = window.prompt("Rename whiteboard", board.title);
    if (!title?.trim() || title.trim() === board.title) return;
    try {
      const result = await api(`/api/whiteboards/${targetId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: title.trim() }),
      });
      setBoards((items) =>
        items.map((item) =>
          item.id === targetId
            ? {
                ...item,
                ...result.whiteboard,
                data: latestDataRef.current.get(targetId) || item.data,
              }
            : item,
        ),
      );
    } catch (e) {
      setError(e.message || "Failed to rename whiteboard.");
    }
  };

  const removeBoard = async () => {
    if (!board) return;
    const targetId = board.id;
    if (!window.confirm(`Delete "${board.title}"?`)) return;

    // Cancel pending saves for this board before deleting it
    if (dirtyBoardRef.current === targetId) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      dirtyBoardRef.current = null;
    }
    pendingSavesRef.current.delete(targetId);
    latestDataRef.current.delete(targetId);
    deletedIdsRef.current.add(targetId);

    try {
      await api(`/api/whiteboards/${targetId}`, { method: "DELETE" });
      const remaining = boards.filter((item) => item.id !== targetId);
      setBoards(remaining);
      activateBoard(remaining[0] || null);
    } catch (e) {
      deletedIdsRef.current.delete(targetId);
      setError(e.message || "Failed to delete whiteboard.");
    }
  };

  const logout = async () => {
    if (boardIdRef.current) flushBoard(boardIdRef.current);
    await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(
      () => {},
    );
    navigate("/", { replace: true });
  };

  return (
    <main className="min-h-screen bg-[#f8f9fc]">
      <Nav onLogout={logout} />
      <div className="mx-auto flex w-[96%] max-w-[1400px] flex-col gap-3 py-4">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
          <button
            type="button"
            onClick={() => {
              if (boardIdRef.current) flushBoard(boardIdRef.current);
              navigate("/home");
            }}
            className="rounded-xl px-3 py-2 text-sm font-bold text-gray-500 hover:bg-orange-50"
          >
            ← Back
          </button>
          {board ? (
            <>
              <button
                type="button"
                onClick={rename}
                className="max-w-[220px] truncate rounded-xl px-3 py-2 text-left font-black hover:bg-orange-50"
              >
                ✎ {board.title}
              </button>
              {status === "Save failed" ? (
                <button
                  type="button"
                  onClick={() => flushBoard(board.id)}
                  className="rounded-lg bg-red-50 px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-100"
                >
                  Save failed · Retry
                </button>
              ) : (
                <span className="text-xs text-gray-400">{status}</span>
              )}
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                className="tool-btn disabled:cursor-not-allowed disabled:opacity-40"
              >
                ↶ Undo
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                className="tool-btn disabled:cursor-not-allowed disabled:opacity-40"
              >
                ↷ Redo
              </button>
              {selected !== null && (
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="tool-btn text-red-500"
                >
                  Delete selected
                </button>
              )}
              <button
                type="button"
                onClick={clearPage}
                className="tool-btn text-red-500"
              >
                Clear page
              </button>
            </>
          ) : (
            <strong className="px-2">Your whiteboards</strong>
          )}
          <button
            type="button"
            onClick={createBoard}
            className="ml-auto rounded-xl bg-[#ff7417] px-4 py-2 text-sm font-bold text-white"
          >
            + New board
          </button>
        </div>

        {error && (
          <div className="flex items-center justify-between rounded-xl bg-red-50 p-3 text-sm text-red-600">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              className="ml-3 font-bold hover:opacity-70"
            >
              ×
            </button>
          </div>
        )}

        {board ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => goToPage(pageIndex - 1)}
                  disabled={pageIndex === 0}
                  className="page-btn disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ←
                </button>
                <span className="min-w-20 text-center text-sm font-black">
                  Page {pageIndex + 1} / {pageCount}
                </span>
                <button
                  type="button"
                  onClick={() => goToPage(pageIndex + 1)}
                  disabled={pageIndex >= pageCount - 1}
                  className="page-btn disabled:cursor-not-allowed disabled:opacity-40"
                >
                  →
                </button>
                <button
                  type="button"
                  onClick={addPage}
                  className="page-btn text-[#ff7417]"
                >
                  + Page
                </button>
                <button
                  type="button"
                  onClick={removePage}
                  disabled={pageCount <= 1}
                  className="page-btn text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Delete page
                </button>
              </div>
              <span className="text-xs text-gray-400">
                Fixed canvas · Use mouse, touch, or stylus
              </span>
            </div>

            <div className="flex min-h-[calc(100vh-230px)] flex-col gap-3 lg:flex-row">
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-2 shadow-sm lg:w-16 lg:flex-col">
                <ToolButton
                  title="Pen"
                  active={tool === "pen"}
                  onClick={() => changeTool("pen")}
                >
                  ✎
                </ToolButton>
                <ToolButton
                  title="Highlighter"
                  active={tool === "highlighter"}
                  onClick={() => changeTool("highlighter")}
                >
                  ▰
                </ToolButton>
                <ToolButton
                  title="Select & Move"
                  active={tool === "select"}
                  onClick={() => changeTool("select")}
                >
                  ⌖
                </ToolButton>
                <ToolButton
                  title="Delete Item"
                  active={tool === "delete"}
                  onClick={() => changeTool("delete")}
                >
                  ⌫
                </ToolButton>
                <ToolButton
                  title="Line"
                  active={tool === "line"}
                  onClick={() => changeTool("line")}
                >
                  ╱
                </ToolButton>
                <ToolButton
                  title="Rectangle"
                  active={tool === "rect"}
                  onClick={() => changeTool("rect")}
                >
                  □
                </ToolButton>
                <ToolButton
                  title="Ellipse"
                  active={tool === "circle"}
                  onClick={() => changeTool("circle")}
                >
                  ○
                </ToolButton>
                <ToolButton
                  title="Text"
                  active={tool === "text"}
                  onClick={() => changeTool("text")}
                >
                  T
                </ToolButton>
                <div className="flex flex-wrap items-center justify-center gap-1.5 px-1 lg:mt-1">
                  {colors.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      title={swatch}
                      aria-label={`Color ${swatch}`}
                      onClick={() => setColor(swatch)}
                      style={{ backgroundColor: swatch }}
                      className={`h-5 w-5 rounded-full transition-transform ${
                        color.toLowerCase() === swatch.toLowerCase()
                          ? "scale-110 ring-2 ring-[#ff7417] ring-offset-1"
                          : "hover:scale-110"
                      }`}
                    />
                  ))}
                </div>
                <input
                  type="color"
                  title="Custom color"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  className="h-9 w-9 cursor-pointer rounded-lg border-0 p-0"
                />
                <input
                  type="range"
                  title={`Stroke size: ${size}`}
                  min="1"
                  max="24"
                  value={size}
                  onChange={(event) => setSize(Number(event.target.value))}
                  className="lg:mt-2 lg:h-24 lg:[writing-mode:vertical-lr]"
                />
              </div>

              <div className="flex flex-1 items-start justify-center overflow-auto rounded-2xl border border-gray-200 bg-gray-100 p-3 shadow-sm">
                <canvas
                  ref={canvasRef}
                  width={PAGE_WIDTH}
                  height={PAGE_HEIGHT}
                  onPointerDown={pointerDown}
                  onPointerMove={pointerMove}
                  onPointerUp={finishPointer}
                  onPointerCancel={finishPointer}
                  onLostPointerCapture={finishPointer}
                  className={`h-auto w-full max-w-[1200px] select-none touch-none rounded-lg bg-white shadow ${getCursorForTool(tool)}`}
                />
              </div>

              <aside className="w-full rounded-2xl border border-gray-100 bg-white p-3 shadow-sm lg:w-52">
                <p className="px-2 text-xs font-black uppercase tracking-widest text-gray-400">
                  My boards
                </p>
                {boards.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => activateBoard(item)}
                    className={`mt-2 w-full truncate rounded-xl p-3 text-left text-sm font-bold ${
                      item.id === board.id
                        ? "bg-orange-50 text-[#ff7417]"
                        : "hover:bg-gray-50"
                    }`}
                  >
                    {item.title}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={removeBoard}
                  className="mt-5 w-full rounded-xl p-3 text-left text-xs font-bold text-red-500 hover:bg-red-50"
                >
                  Delete board
                </button>
              </aside>
            </div>
          </>
        ) : (
          <div className="flex min-h-[calc(100vh-150px)] flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <div className="text-5xl">✎</div>
            <h1 className="mt-4 text-2xl font-black">
              Create your first whiteboard
            </h1>
            <p className="mt-2 text-sm text-gray-400">
              Create pages for lessons, diagrams, and notes.
            </p>
            <button
              type="button"
              onClick={createBoard}
              className="mt-6 rounded-xl bg-[#ff7417] px-5 py-3 text-sm font-bold text-white"
            >
              Create whiteboard
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

function ToolButton({ active, onClick, title, children }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`grid h-10 w-10 place-items-center rounded-xl text-lg font-bold ${
        active ? "bg-orange-100 text-[#ff7417]" : "text-gray-500 hover:bg-gray-50"
      }`}
    >
      {children}
    </button>
  );
}
