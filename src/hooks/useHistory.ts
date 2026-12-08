import { useCallback, useState } from "react";

interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

const MAX_HISTORY_ENTRIES = 100;

export function useHistory<T>(initialValue: T) {
  const [history, setHistory] = useState<HistoryState<T>>({
    past: [],
    present: initialValue,
    future: [],
  });

  const set = useCallback((next: T | ((prev: T) => T)) => {
    setHistory((prev) => {
      const resolved =
        typeof next === "function"
          ? (next as (curr: T) => T)(prev.present)
          : next;
      if (Object.is(resolved, prev.present)) {
        return prev;
      }
      const nextPast = [...prev.past, prev.present];
      if (nextPast.length > MAX_HISTORY_ENTRIES) {
        nextPast.shift();
      }
      return {
        past: nextPast,
        present: resolved,
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const [next, ...restFuture] = prev.future;
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: restFuture,
      };
    });
  }, []);

  const reset = useCallback((value: T) => {
    setHistory({
      past: [],
      present: value,
      future: [],
    });
  }, []);

  return {
    state: history.present,
    set,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
