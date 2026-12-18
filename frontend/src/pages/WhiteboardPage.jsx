import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, Nav } from "./contentApi.jsx";

const PAGE_WIDTH = 1200;
const PAGE_HEIGHT = 750;
const SAVE_DELAY_MS = 600;
const MAX_HISTORY = 60;
const MIN_POINT_DISTANCE = 0.75;

const colors = ["#000000", "#87ceeb", "#ffd700", "#22c55e", "#ec4899", "#ef4444", "#ffffff"];

const clone = (value) => JSON.parse(JSON.stringify(value));

const newPage = (number) => ({
  id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${number}`,
  name: `Page ${number}`,
  objects: [],
});

const blankData = () => ({ version: 2, activePage: 0, pages: [newPage(1)] });

const normalizeData = (data) => {
  if (Array.isArray(data?.pages) && data.pages.length) {
    return {
      version: 2,
      activePage: Math.max(
        0,
        Math.min(data.activePage || 0, data.pages.length - 1),
      ),
      pages: data.pages.map((page, index) => ({
        id: page?.id || `page-${index + 1}`,
        name: page?.name || `Page ${index + 1}`,
        objects: Array.isArray(page?.objects) ? clone(page.objects) : [],
      })),
    };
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

const getCurrentPage = (data) => data.pages[data.activePage] || data.pages[0];
const getObjects = (data) => getCurrentPage(data)?.objects || [];
const makeSnapshot = (data) =>
  JSON.stringify({ activePage: data.activePage, pages: data.pages });

const distToSegment = (point, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq),
  );
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
};

const getObjectBounds = (object, ctx) => {
  if (!object) return null;
  if (object.type === "stroke") {
    const pts = Array.isArray(object.points) ? object.points : [];
    if (!pts.length) return null;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      if (p.x < left) left = p.x;
      if (p.y < top) top = p.y;
      if (p.x > right) right = p.x;
      if (p.y > bottom) bottom = p.y;
    }
    const pad = (object.width || 4) / 2;
    return {
      left: left - pad,
      top: top - pad,
      right: right + pad,
      bottom: bottom + pad,
    };
  }
  if (object.type === "text") {
    const fontSize = object.size || 24;
    let textWidth = (object.text?.length || 1) * fontSize * 0.55;
    if (ctx) {
      ctx.save();
      ctx.font = `${fontSize}px sans-serif`;
      textWidth = Math.max(ctx.measureText(object.text || "").width, 12);
      ctx.restore();
    }
    return {
      left: object.x,
      top: object.y - fontSize * 0.85,
      right: object.x + textWidth,
      bottom: object.y + fontSize * 0.2,
    };
  }
  const x2 = object.x + (object.w || 0);
  const y2 = object.y + (object.h || 0);
  const pad = (object.width || 4) / 2;
  return {
    left: Math.min(object.x, x2) - pad,
    top: Math.min(object.y, y2) - pad,
    right: Math.max(object.x, x2) + pad,
    bottom: Math.max(object.y, y2) + pad,
  };
};

const drawStrokePath = (ctx, points) => {
  if (!points.length) return;
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(
      points[0].x,
      points[0].y,
      Math.max(0.5, ctx.lineWidth / 2),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
    ctx.stroke();
    return;
  }
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
};

const drawObject = (ctx, object) => {
  if (!object) return;
  ctx.save();
  ctx.strokeStyle = object.color || colors[0];
  ctx.fillStyle = object.color || colors[0];
  ctx.lineWidth = object.width || 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = object.opacity ?? 1;

  if (object.type === "stroke") {
    if (Array.isArray(object.points) && object.points.length) {
      drawStrokePath(ctx, object.points);
    }
  } else if (object.type === "line") {
    ctx.beginPath();
    ctx.moveTo(object.x, object.y);
    ctx.lineTo(object.x + (object.w || 0), object.y + (object.h || 0));
    ctx.stroke();
  } else if (object.type === "rect") {
    ctx.strokeRect(object.x, object.y, object.w || 0, object.h || 0);
  } else if (object.type === "circle") {
    const w = object.w || 0;
    const h = object.h || 0;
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
  } else if (object.type === "text") {
    ctx.font = `${object.size || 24}px sans-serif`;
    ctx.fillText(object.text || "", object.x, object.y);
  }

  ctx.restore();
};

const ensureCanvasSize = (canvas) => {
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const targetWidth = Math.round(PAGE_WIDTH * ratio);
  const targetHeight = Math.round(PAGE_HEIGHT * ratio);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    return { ratio, resized: true };
  }
  return { ratio, resized: false };
};

export default function WhiteboardPage() {
  const navigate = useNavigate();

  const canvasRef = useRef(null);
  const workspaceRef = useRef(null);
  const baseCanvasRef = useRef(null);
  const baseDirtyRef = useRef(true);
  const baseExcludedRef = useRef(null);

  const boardsRef = useRef([]);
  const boardRef = useRef(null);
  const dataRef = useRef(blankData());
  const selectedRef = useRef(null);
  const actionRef = useRef(null);
  const draftRef = useRef(null);
  const historyRef = useRef([]);
  const redoRef = useRef([]);

  const mountedRef = useRef(true);
  const saveTimersRef = useRef(new Map());
  const pendingSavesRef = useRef(new Map());
  const inFlightDataRef = useRef(new Map());
  const savingBoardsRef = useRef(new Set());
  const deletedBoardIdsRef = useRef(new Set());
  const revRef = useRef(0);

  const [boards, setBoards] = useState([]);
  const [activeBoardId, setActiveBoardId] = useState(null);
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState(colors[0]);
  const [palette, setPalette] = useState(colors);
  const [size, setSize] = useState(4);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState("Saved");
  const [error, setError] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  boardsRef.current = boards;
  const board = boards.find((item) => item.id === activeBoardId) || null;

  const getBaseCanvas = () => {
    if (!baseCanvasRef.current) {
      baseCanvasRef.current = document.createElement("canvas");
    }
    return baseCanvasRef.current;
  };

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(redoRef.current.length > 0);
  }, []);

  const updateSelected = useCallback((index) => {
    selectedRef.current = index;
    setSelected(index);
  }, []);

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { ratio, resized } = ensureCanvasSize(canvas);
    const baseCanvas = getBaseCanvas();
    const baseResize = ensureCanvasSize(baseCanvas);

    const list = getObjects(dataRef.current);
    const excludeIndex =
      actionRef.current?.kind === "move" ? actionRef.current.index : null;

    if (
      resized ||
      baseResize.resized ||
      baseDirtyRef.current ||
      baseExcludedRef.current !== excludeIndex
    ) {
      const baseCtx = baseCanvas.getContext("2d");
      baseCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      baseCtx.clearRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
      baseCtx.fillStyle = "#000000";
      baseCtx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
      for (let i = 0; i < list.length; i += 1) {
        if (i !== excludeIndex) drawObject(baseCtx, list[i]);
      }
      baseDirtyRef.current = false;
      baseExcludedRef.current = excludeIndex;
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.drawImage(baseCanvas, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);

    if (excludeIndex !== null && list[excludeIndex]) {
      drawObject(ctx, list[excludeIndex]);
    }
    if (draftRef.current) {
      drawObject(ctx, draftRef.current);
    }

    const activeSel = selectedRef.current;
    if (activeSel !== null && list[activeSel]) {
      const box = getObjectBounds(list[activeSel], ctx);
      if (box) {
        ctx.save();
        ctx.strokeStyle = "#ff7417";
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 2;
        ctx.strokeRect(
          box.left - 8,
          box.top - 8,
          box.right - box.left + 16,
          box.bottom - box.top + 16,
        );
        ctx.restore();
      }
    }
  }, []);

  const runSaveForBoard = useCallback(async (boardId) => {
    if (!boardId || deletedBoardIdsRef.current.has(boardId)) return;
    if (savingBoardsRef.current.has(boardId)) return;

    const entry = pendingSavesRef.current.get(boardId);
    if (!entry) return;

    pendingSavesRef.current.delete(boardId);
    savingBoardsRef.current.add(boardId);
    inFlightDataRef.current.set(boardId, entry.data);

    if (mountedRef.current && boardRef.current?.id === boardId) {
      setStatus("Saving...");
    }

    let succeeded = false;
    try {
      const result = await api(`/api/whiteboards/${boardId}`, {
        method: "PATCH",
        body: JSON.stringify({ data: entry.data }),
      });
      succeeded = true;

      if (!deletedBoardIdsRef.current.has(boardId) && mountedRef.current) {
        const hasNewer = pendingSavesRef.current.has(boardId);
        setBoards((items) =>
          items.map((item) => {
            if (item.id !== boardId) return item;
            return hasNewer
              ? { ...result.whiteboard, data: item.data }
              : result.whiteboard;
          }),
        );
        if (boardRef.current?.id === boardId && !hasNewer) {
          setStatus("Saved");
          setError("");
        }
      }
    } catch (e) {
      if (
        !deletedBoardIdsRef.current.has(boardId) &&
        !pendingSavesRef.current.has(boardId)
      ) {
        pendingSavesRef.current.set(boardId, entry);
      }
      if (mountedRef.current && boardRef.current?.id === boardId) {
        setStatus("Save failed");
        setError(e.message || "Could not save whiteboard");
      }
    } finally {
      savingBoardsRef.current.delete(boardId);
      inFlightDataRef.current.delete(boardId);

      // Drain edits queued while the previous request was in flight
      if (
        succeeded &&
        !deletedBoardIdsRef.current.has(boardId) &&
        pendingSavesRef.current.has(boardId) &&
        !saveTimersRef.current.has(boardId)
      ) {
        runSaveForBoard(boardId);
      }
    }
  }, []);

  const flushBoardSave = useCallback(
    (boardId) => {
      if (!boardId || deletedBoardIdsRef.current.has(boardId)) return;
      const timer = saveTimersRef.current.get(boardId);
      if (timer) {
        clearTimeout(timer);
        saveTimersRef.current.delete(boardId);
      }
      if (pendingSavesRef.current.has(boardId)) {
        runSaveForBoard(boardId);
      }
    },
    [runSaveForBoard],
  );

  const scheduleSave = useCallback(() => {
    const current = boardRef.current;
    if (!current || deletedBoardIdsRef.current.has(current.id)) return;

    const boardId = current.id;
    const snapshot = clone(dataRef.current);
    const rev = (revRef.current += 1);

    pendingSavesRef.current.set(boardId, { data: snapshot, rev });
    setStatus("Saving...");

    const existingTimer = saveTimersRef.current.get(boardId);
    if (existingTimer) clearTimeout(existingTimer);

    const timerId = setTimeout(() => {
      saveTimersRef.current.delete(boardId);
      runSaveForBoard(boardId);
    }, SAVE_DELAY_MS);
    saveTimersRef.current.set(boardId, timerId);
  }, [runSaveForBoard]);

  const commit = useCallback(
    (before) => {
      const after = makeSnapshot(dataRef.current);
      if (before && before !== after) {
        historyRef.current.push(before);
        if (historyRef.current.length > MAX_HISTORY) historyRef.current.shift();
        redoRef.current = [];
        syncHistoryFlags();
        scheduleSave();
      }
      baseDirtyRef.current = true;
      renderFrame();
    },
    [renderFrame, scheduleSave, syncHistoryFlags],
  );

  const restoreSnapshot = useCallback(
    (raw) => {
      const parsed = JSON.parse(raw);
      const pages =
        Array.isArray(parsed.pages) && parsed.pages.length
          ? parsed.pages
          : [newPage(1)];
      const activePage = Math.max(
        0,
        Math.min(parsed.activePage || 0, pages.length - 1),
      );
      dataRef.current = { version: 2, activePage, pages };
      setPageIndex(activePage);
      setPageCount(pages.length);
      updateSelected(null);
      baseDirtyRef.current = true;
      scheduleSave();
      renderFrame();
    },
    [renderFrame, scheduleSave, updateSelected],
  );

  const finishPointer = useCallback(
    (event) => {
      const action = actionRef.current;
      if (!action) return;
      if (
        event?.pointerId != null &&
        action.pointerId != null &&
        event.pointerId !== action.pointerId
      ) {
        return;
      }

      actionRef.current = null;

      if (
        action.pointerId != null &&
        canvasRef.current?.hasPointerCapture?.(action.pointerId)
      ) {
        try {
          canvasRef.current.releasePointerCapture(action.pointerId);
        } catch {
          // Ignore if capture was already released
        }
      }

      if (action.kind === "draw" && draftRef.current) {
        const draft = draftRef.current;
        const shouldKeep =
          draft.type === "stroke"
            ? draft.points.length >= 1
            : Math.abs(draft.w) + Math.abs(draft.h) > 2;
        if (shouldKeep) getObjects(dataRef.current).push(draft);
        draftRef.current = null;
        commit(action.before);
      } else if (action.kind === "move") {
        commit(action.before);
      } else if (action.kind === "delete") {
        if (action.deletedAny) commit(action.before);
        else {
          baseDirtyRef.current = true;
          renderFrame();
        }
      }
    },
    [commit, renderFrame],
  );

  const openBoard = useCallback(
    (nextBoard, { flushCurrent = true } = {}) => {
      if (!nextBoard) return;
      if (boardRef.current?.id === nextBoard.id) return;

      if (actionRef.current) finishPointer();
      if (flushCurrent && boardRef.current) {
        flushBoardSave(boardRef.current.id);
      }

      // Preserve unsaved/in-flight edits if switching back quickly
      const latestData =
        pendingSavesRef.current.get(nextBoard.id)?.data ||
        inFlightDataRef.current.get(nextBoard.id) ||
        nextBoard.data;

      const normalized = normalizeData(latestData);
      boardRef.current = nextBoard;
      dataRef.current = normalized;
      historyRef.current = [];
      redoRef.current = [];
      syncHistoryFlags();
      updateSelected(null);
      draftRef.current = null;
      baseDirtyRef.current = true;

      setActiveBoardId(nextBoard.id);
      setPageIndex(normalized.activePage);
      setPageCount(normalized.pages.length);

      if (pendingSavesRef.current.has(nextBoard.id)) {
        setStatus("Saving...");
      } else {
        setStatus("Saved");
      }

      renderFrame();
    },
    [
      finishPointer,
      flushBoardSave,
      renderFrame,
      syncHistoryFlags,
      updateSelected,
    ],
  );

  const undo = useCallback(() => {
    if (actionRef.current) finishPointer();
    if (!historyRef.current.length) return;
    redoRef.current.push(makeSnapshot(dataRef.current));
    const previous = historyRef.current.pop();
    syncHistoryFlags();
    restoreSnapshot(previous);
  }, [finishPointer, restoreSnapshot, syncHistoryFlags]);

  const redo = useCallback(() => {
    if (actionRef.current) finishPointer();
    if (!redoRef.current.length) return;
    historyRef.current.push(makeSnapshot(dataRef.current));
    const next = redoRef.current.pop();
    syncHistoryFlags();
    restoreSnapshot(next);
  }, [finishPointer, restoreSnapshot, syncHistoryFlags]);

  const deleteSelected = useCallback(() => {
    const index = selectedRef.current;
    if (index === null) return;
    const list = getObjects(dataRef.current);
    if (!list[index]) {
      updateSelected(null);
      renderFrame();
      return;
    }
    const before = makeSnapshot(dataRef.current);
    list.splice(index, 1);
    updateSelected(null);
    commit(before);
  }, [commit, renderFrame, updateSelected]);

  const selectTool = useCallback(
    (nextTool) => {
      if (actionRef.current) finishPointer();
      setTool(nextTool);
      if (nextTool !== "select" && selectedRef.current !== null) {
        updateSelected(null);
        renderFrame();
      }
    },
    [finishPointer, renderFrame, updateSelected],
  );

  // Initial load
  useEffect(() => {
    let cancelled = false;
    api("/api/whiteboards")
      .then((result) => {
        if (cancelled) return;
        const list = result.whiteboards || [];
        setBoards(list);
        if (list[0]) openBoard(list[0], { flushCurrent: false });
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || "Could not load whiteboards");
      });
    return () => {
      cancelled = true;
    };
  }, [openBoard]);

  // Draw immediately when switching from empty state -> first board (canvas mounts)
  useEffect(() => {
    if (!activeBoardId) return;
    baseDirtyRef.current = true;
    renderFrame();
  }, [activeBoardId, renderFrame]);

  // Flush unsaved edits on unmount and warn on tab close
  useEffect(() => {
    mountedRef.current = true;
    const timers = saveTimersRef.current;
    const onBeforeUnload = (event) => {
      if (
        pendingSavesRef.current.size > 0 ||
        savingBoardsRef.current.size > 0
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      timers.forEach((timerId, boardId) => {
        clearTimeout(timerId);
        runSaveForBoard(boardId);
      });
      timers.clear();
    };
  }, [runSaveForBoard]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (event) => {
      const target = event.target;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (isTyping) return;

      if (event.key === "Escape" && selectedRef.current !== null) {
        updateSelected(null);
        renderFrame();
        return;
      }

      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selectedRef.current !== null
      ) {
        event.preventDefault();
        deleteSelected();
        return;
      }

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && key === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deleteSelected, redo, renderFrame, undo, updateSelected]);

  const pointFromEvent = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((event.clientX - rect.left) * PAGE_WIDTH) / rect.width,
      y: ((event.clientY - rect.top) * PAGE_HEIGHT) / rect.height,
    };
  };

  const hitTest = (point) => {
    const list = getObjects(dataRef.current);
    const ctx = canvasRef.current ? canvasRef.current.getContext("2d") : null;

    for (let index = list.length - 1; index >= 0; index -= 1) {
      const object = list[index];
      if (!object) continue;

      if (object.type === "stroke") {
        const pts = Array.isArray(object.points) ? object.points : [];
        if (!pts.length) continue;
        const threshold = Math.max(10, (object.width || 4) / 2 + 8);
        if (pts.length === 1) {
          if (Math.hypot(pts[0].x - point.x, pts[0].y - point.y) <= threshold) {
            return index;
          }
        } else {
          for (let i = 0; i < pts.length - 1; i += 1) {
            if (distToSegment(point, pts[i], pts[i + 1]) <= threshold) {
              return index;
            }
          }
        }
      } else if (object.type === "line") {
        const threshold = Math.max(10, (object.width || 4) / 2 + 8);
        const start = { x: object.x, y: object.y };
        const end = {
          x: object.x + (object.w || 0),
          y: object.y + (object.h || 0),
        };
        if (distToSegment(point, start, end) <= threshold) return index;
      } else {
        const box = getObjectBounds(object, ctx);
        if (
          box &&
          point.x >= box.left - 8 &&
          point.x <= box.right + 8 &&
          point.y >= box.top - 8 &&
          point.y <= box.bottom + 8
        ) {
          return index;
        }
      }
    }
    return null;
  };

  const capturePointer = (element, pointerId) => {
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // Ignore if pointer cannot be captured
    }
  };

  const pointerDown = (event) => {
    if (!boardRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (actionRef.current) return; // Ignore secondary touches/palm while active

    const point = pointFromEvent(event);

    if (tool === "select") {
      const index = hitTest(point);
      updateSelected(index);
      if (index !== null) {
        capturePointer(event.currentTarget, event.pointerId);
        actionRef.current = {
          kind: "move",
          pointerId: event.pointerId,
          index,
          last: point,
          before: makeSnapshot(dataRef.current),
        };
      }
      renderFrame();
      return;
    }

    if (tool === "delete") {
      const before = makeSnapshot(dataRef.current);
      const index = hitTest(point);
      let deletedAny = false;
      if (index !== null) {
        getObjects(dataRef.current).splice(index, 1);
        updateSelected(null);
        deletedAny = true;
        baseDirtyRef.current = true;
        renderFrame();
      }
      capturePointer(event.currentTarget, event.pointerId);
      actionRef.current = {
        kind: "delete",
        pointerId: event.pointerId,
        before,
        deletedAny,
      };
      return;
    }

    if (tool === "text") {
      const text = window.prompt("Text to add");
      if (text?.trim()) {
        const before = makeSnapshot(dataRef.current);
        getObjects(dataRef.current).push({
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

    capturePointer(event.currentTarget, event.pointerId);
    actionRef.current = {
      kind: "draw",
      pointerId: event.pointerId,
      start: point,
      before: makeSnapshot(dataRef.current),
    };

    if (tool === "pen" || tool === "highlighter") {
      draftRef.current = {
        type: "stroke",
        points: [point],
        color,
        width: tool === "highlighter" ? Math.max(10, size * 3) : size,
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
    renderFrame();
  };

  const pointerMove = (event) => {
    const action = actionRef.current;
    if (!action || event.pointerId !== action.pointerId) return;

    if (action.kind === "move") {
      const point = pointFromEvent(event);
      const object = getObjects(dataRef.current)[action.index];
      if (!object) return;
      const dx = point.x - action.last.x;
      const dy = point.y - action.last.y;
      if (object.type === "stroke" && Array.isArray(object.points)) {
        object.points.forEach((item) => {
          item.x += dx;
          item.y += dy;
        });
      } else {
        object.x += dx;
        object.y += dy;
      }
      action.last = point;
      renderFrame();
      return;
    }

    if (action.kind === "delete") {
      const point = pointFromEvent(event);
      const index = hitTest(point);
      if (index !== null) {
        getObjects(dataRef.current).splice(index, 1);
        action.deletedAny = true;
        baseDirtyRef.current = true;
        renderFrame();
      }
      return;
    }

    if (draftRef.current?.type === "stroke") {
      const rawEvents =
        typeof event.getCoalescedEvents === "function"
          ? event.getCoalescedEvents()
          : [];
      const events = rawEvents.length ? rawEvents : [event];
      const pts = draftRef.current.points;
      for (const e of events) {
        const pt = pointFromEvent(e);
        const last = pts[pts.length - 1];
        if (
          !last ||
          Math.hypot(pt.x - last.x, pt.y - last.y) >= MIN_POINT_DISTANCE
        ) {
          pts.push(pt);
        }
      }
    } else if (draftRef.current) {
      const point = pointFromEvent(event);
      draftRef.current.w = point.x - action.start.x;
      draftRef.current.h = point.y - action.start.y;
    }
    renderFrame();
  };

  const goToPage = (nextIndex) => {
    if (!boardRef.current) return;
    if (actionRef.current) finishPointer();
    const clamped = Math.max(
      0,
      Math.min(nextIndex, dataRef.current.pages.length - 1),
    );
    if (clamped === dataRef.current.activePage) return;
    dataRef.current.activePage = clamped;
    setPageIndex(clamped);
    updateSelected(null);
    baseDirtyRef.current = true;
    scheduleSave();
    renderFrame();
  };

  const addPage = () => {
    if (actionRef.current) finishPointer();
    const before = makeSnapshot(dataRef.current);
    dataRef.current.pages.push(newPage(dataRef.current.pages.length + 1));
    const nextIndex = dataRef.current.pages.length - 1;
    dataRef.current.activePage = nextIndex;
    setPageIndex(nextIndex);
    setPageCount(dataRef.current.pages.length);
    updateSelected(null);
    commit(before);
  };

  const removePage = () => {
    if (dataRef.current.pages.length <= 1) return;
    if (!window.confirm("Delete this page?")) return;
    if (actionRef.current) finishPointer();
    const before = makeSnapshot(dataRef.current);
    const currentIdx = dataRef.current.activePage;
    dataRef.current.pages.splice(currentIdx, 1);
    const nextIndex = Math.max(
      0,
      Math.min(currentIdx - 1, dataRef.current.pages.length - 1),
    );
    dataRef.current.activePage = nextIndex;
    setPageIndex(nextIndex);
    setPageCount(dataRef.current.pages.length);
    updateSelected(null);
    commit(before);
  };

  const clear = () => {
    if (!window.confirm("Clear this page?")) return;
    const wasFullscreen = document.fullscreenElement === workspaceRef.current;
    if (actionRef.current) finishPointer();
    const page = getCurrentPage(dataRef.current);
    if (!page || !page.objects.length) return;
    const before = makeSnapshot(dataRef.current);
    page.objects = [];
    updateSelected(null);
    commit(before);
    if (wasFullscreen && document.fullscreenElement !== workspaceRef.current) {
      workspaceRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  const chooseColor = (nextColor) => {
    setColor(nextColor);
    setPalette((items) => items.includes(nextColor) ? items : [...items, nextColor].slice(-12));
  };

  const createBoard = async () => {
    const title = window.prompt(
      "Whiteboard name",
      `Whiteboard ${boardsRef.current.length + 1}`,
    );
    if (!title?.trim()) return;
    try {
      const result = await api("/api/whiteboards", {
        method: "POST",
        body: JSON.stringify({ title: title.trim() }),
      });
      setBoards((items) => [result.whiteboard, ...items]);
      setError("");
      openBoard(result.whiteboard);
    } catch (e) {
      setError(e.message || "Could not create whiteboard");
    }
  };

  const rename = async () => {
    const current = boardRef.current;
    if (!current) return;
    const title = window.prompt("Rename whiteboard", current.title);
    if (!title?.trim() || title.trim() === current.title) return;
    try {
      const result = await api(`/api/whiteboards/${current.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: title.trim() }),
      });
      boardRef.current = { ...current, title: result.whiteboard.title };
      const hasLocalEdits =
        pendingSavesRef.current.has(current.id) ||
        inFlightDataRef.current.has(current.id);
      setBoards((items) =>
        items.map((item) => {
          if (item.id !== current.id) return item;
          return hasLocalEdits
            ? { ...result.whiteboard, data: item.data }
            : result.whiteboard;
        }),
      );
      setError("");
    } catch (e) {
      setError(e.message || "Could not rename whiteboard");
    }
  };

  const removeBoard = async () => {
    const current = boardRef.current;
    if (!current) return;
    if (!window.confirm(`Delete "${current.title}"?`)) return;
    try {
      await api(`/api/whiteboards/${current.id}`, { method: "DELETE" });
      deletedBoardIdsRef.current.add(current.id);
      const timer = saveTimersRef.current.get(current.id);
      if (timer) clearTimeout(timer);
      saveTimersRef.current.delete(current.id);
      pendingSavesRef.current.delete(current.id);
      inFlightDataRef.current.delete(current.id);

      const remaining = boardsRef.current.filter(
        (item) => item.id !== current.id,
      );
      setBoards(remaining);
      setError("");

      if (remaining[0]) {
        openBoard(remaining[0], { flushCurrent: false });
      } else {
        boardRef.current = null;
        dataRef.current = blankData();
        historyRef.current = [];
        redoRef.current = [];
        syncHistoryFlags();
        updateSelected(null);
        setActiveBoardId(null);
        setPageIndex(0);
        setPageCount(1);
        setStatus("Saved");
      }
    } catch (e) {
      setError(e.message || "Could not delete whiteboard");
    }
  };

  const logout = async () => {
    if (boardRef.current) flushBoardSave(boardRef.current.id);
    await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(
      () => {},
    );
    navigate("/", { replace: true });
  };

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement === workspaceRef.current);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await workspaceRef.current?.requestFullscreen();
    } catch (e) {
      setError(e.message || "Fullscreen is not available");
    }
  };

  return (
    <main className="min-h-screen bg-[#f8f9fc]">
      <Nav onLogout={logout} />
      <div className="mx-auto flex w-[96%] max-w-[1400px] flex-col gap-3 py-4">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
          <button
            type="button"
            onClick={() => navigate("/home")}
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
                title="Rename whiteboard"
              >
                ✎ {board.title}
              </button>
              <span
                className={`text-xs ${
                  status === "Save failed"
                    ? "font-bold text-red-500"
                    : "text-gray-400"
                }`}
              >
                {status}
              </span>
              {status === "Save failed" && (
                <button
                  type="button"
                  onClick={() => runSaveForBoard(board.id)}
                  className="rounded-lg bg-red-50 px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-100"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                className="tool-btn disabled:opacity-40"
                title="Undo (Ctrl+Z)"
              >
                ↶ Undo
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                className="tool-btn disabled:opacity-40"
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              >
                ↷ Redo
              </button>
              {selected !== null && (
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="tool-btn text-red-500"
                  title="Delete selected item (Delete)"
                >
                  Delete item
                </button>
              )}
              <button
                type="button"
                onClick={clear}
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
              className="ml-4 font-bold text-red-500 hover:text-red-700"
              aria-label="Dismiss error"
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
                  className="page-btn disabled:opacity-40"
                  aria-label="Previous page"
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
                  className="page-btn disabled:opacity-40"
                  aria-label="Next page"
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
                  className="page-btn text-red-500 disabled:opacity-40"
                >
                  Delete page
                </button>
              </div>
              <span className="text-xs text-gray-400">
                Fixed canvas · Use mouse, touch, or stylus
              </span>
            </div>

            <div ref={workspaceRef} className="whiteboard-workspace relative min-h-[calc(100vh-230px)] overflow-hidden rounded-2xl bg-gray-100 p-0 [&:fullscreen]:min-h-screen [&:fullscreen]:rounded-none">
              <div className="whiteboard-tools absolute left-4 top-4 z-20 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-2 rounded-2xl border border-gray-100/80 bg-white/95 p-2 shadow-xl backdrop-blur-sm lg:w-16 lg:flex-col">
                <div className="whiteboard-fullscreen-nav hidden items-center gap-1 border-b border-gray-100 pb-2 lg:flex-col lg:border-b-0 lg:border-r lg:pb-2 lg:pr-2">
                  <button type="button" onClick={undo} disabled={!canUndo} className="tool-btn disabled:opacity-40" title="Undo">↶</button>
                  <button type="button" onClick={redo} disabled={!canRedo} className="tool-btn disabled:opacity-40" title="Redo">↷</button>
                  <button type="button" onClick={() => goToPage(pageIndex - 1)} disabled={pageIndex === 0} className="tool-btn disabled:opacity-40" title="Previous page">←</button>
                  <span className="whitespace-nowrap text-[10px] font-black">{pageIndex + 1}/{pageCount}</span>
                  <button type="button" onClick={() => goToPage(pageIndex + 1)} disabled={pageIndex >= pageCount - 1} className="tool-btn disabled:opacity-40" title="Next page">→</button>
                </div>
                <ToolButton
                  active={tool === "pen"}
                  title="Pen"
                  onClick={() => selectTool("pen")}
                >
                  ✎
                </ToolButton>
                <ToolButton
                  active={tool === "highlighter"}
                  title="Highlighter"
                  onClick={() => selectTool("highlighter")}
                >
                  ▰
                </ToolButton>
                <ToolButton
                  active={tool === "select"}
                  title="Select / Move"
                  onClick={() => selectTool("select")}
                >
                  ⌖
                </ToolButton>
                <ToolButton
                  active={tool === "delete"}
                  title="Erase object (click or drag)"
                  onClick={() => selectTool("delete")}
                >
                  ⌫
                </ToolButton>
                <ToolButton
                  active={tool === "line"}
                  title="Line"
                  onClick={() => selectTool("line")}
                >
                  ╱
                </ToolButton>
                <ToolButton
                  active={tool === "rect"}
                  title="Rectangle"
                  onClick={() => selectTool("rect")}
                >
                  □
                </ToolButton>
                <ToolButton
                  active={tool === "circle"}
                  title="Ellipse"
                  onClick={() => selectTool("circle")}
                >
                  ○
                </ToolButton>
                <ToolButton
                  active={tool === "text"}
                  title="Text"
                  onClick={() => selectTool("text")}
                >
                  T
                </ToolButton>
                <ToolButton
                  active={isFullscreen}
                  title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  onClick={toggleFullscreen}
                >
                  {isFullscreen ? "⤢" : "⛶"}
                </ToolButton>

                <div className="flex flex-wrap items-center justify-center gap-1 lg:mt-1">
                  {palette.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      title={swatch}
                      aria-label={`Color ${swatch}`}
                      className={`h-5 w-5 rounded-full border-2 ${
                        color === swatch
                          ? "scale-110 border-[#ff7417]"
                          : swatch === "#ffffff"
                            ? "border-gray-300"
                            : "border-transparent"
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </div>

                <input
                  type="color"
                  value={color}
                  onChange={(event) => chooseColor(event.target.value)}
                  className="h-9 w-9 cursor-pointer rounded-lg border-0 p-0"
                  title="Custom color"
                />
                <input
                  type="range"
                  min="1"
                  max="24"
                  value={size}
                  onChange={(event) => setSize(Number(event.target.value))}
                  className="lg:mt-2 lg:h-24 lg:[writing-mode:vertical-lr]"
                  title={`Brush size: ${size}px`}
                />
              </div>
              <button type="button" onClick={clear} className="whiteboard-fullscreen-clear hidden" title="Clear current page">
                Clear page
              </button>

              <div style={{ backgroundColor: "#000000" }} className="whiteboard-canvas-shell flex h-full min-h-[calc(100vh-230px)] w-full items-start justify-center overflow-auto rounded-2xl border border-gray-200 bg-black p-3 shadow-sm">
                <canvas
                  ref={canvasRef}
                  width={PAGE_WIDTH}
                  height={PAGE_HEIGHT}
                  onPointerDown={pointerDown}
                  onPointerMove={pointerMove}
                  onPointerUp={finishPointer}
                  onPointerCancel={finishPointer}
                  onLostPointerCapture={finishPointer}
                  style={{ backgroundColor: "#000000" }}
                  className="h-auto w-full max-w-[1200px] touch-none rounded-lg bg-black shadow"
                />
              </div>

              <aside className="absolute right-4 top-4 z-20 hidden w-52 rounded-2xl border border-gray-100/80 bg-white/95 p-3 shadow-xl backdrop-blur-sm lg:block">
                <p className="px-2 text-xs font-black uppercase tracking-widest text-gray-400">
                  My boards
                </p>
                {boards.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openBoard(item)}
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

function ToolButton({ active, title, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`grid h-10 w-10 place-items-center rounded-xl text-lg font-bold ${
        active
          ? "bg-orange-100 text-[#ff7417]"
          : "text-gray-500 hover:bg-gray-50"
      }`}
    >
      {children}
    </button>
  );
}
