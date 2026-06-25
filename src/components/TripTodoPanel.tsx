"use client";

import { useMemo, useState } from "react";
import { Money, TodoCategory, TodoStatus, TripCurrency, TripTodo } from "@tripplanner/core/schemas";
import { formatWithHome } from "@tripplanner/core/money";
import { computeUrgency } from "@tripplanner/core/todos";

// Left-to-right flow of the board. A single swimlane (one row) — themes live on
// the tickets as labels rather than as horizontal lanes.
const STATUS_COLUMNS: TodoStatus[] = ["todo", "in_progress", "booked", "optional", "not_required"];

const STATUS_META: Record<TodoStatus, { label: string; accent: string }> = {
  todo: { label: "To do", accent: "#b45309" },
  in_progress: { label: "In progress", accent: "#1d4ed8" },
  booked: { label: "Booked", accent: "#137a5a" },
  optional: { label: "Optional", accent: "#6d28d9" },
  not_required: { label: "Not needed", accent: "#5b667a" }
};

// Themes (category labels) used both on tickets and in the filter bar.
const CATEGORY_META: Record<TodoCategory, { label: string; color: string }> = {
  insurance: { label: "Insurance", color: "#0e7490" },
  transport: { label: "Transport", color: "#1d4ed8" },
  lodging: { label: "Lodging", color: "#7c3aed" },
  reservation: { label: "Reservation", color: "#be185d" },
  documents: { label: "Documents", color: "#b45309" },
  packing: { label: "Packing", color: "#15803d" },
  activity: { label: "Activity", color: "#c2410c" },
  other: { label: "Other", color: "#475569" }
};
const CATEGORY_ORDER = Object.keys(CATEGORY_META) as TodoCategory[];

const DONE: TodoStatus[] = ["booked", "not_required"];

// Interactive controls inside a draggable ticket must opt out of dragging so
// they stay clickable/focusable (otherwise the whole card is the drag source).
const NO_DRAG = { draggable: false } as const;

export function TripTodoPanel({
  todos,
  currency,
  tripStart,
  editable,
  onChange
}: {
  todos: TripTodo[];
  currency?: TripCurrency;
  tripStart: Date | null;
  /** When false the board is display-only (read-only trips, voters/viewers). */
  editable: boolean;
  /** Apply a change to the canonical todo list; the workspace persists it. */
  onChange: (updater: (todos: TripTodo[]) => TripTodo[]) => void;
}): React.ReactElement | null {
  // Only ephemeral view state lives here now — the todos themselves are the
  // single source of truth, mutated through `onChange` and persisted upstream.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingCost, setEditingCost] = useState<string | null>(null);
  const [costDraft, setCostDraft] = useState("");
  const [activeThemes, setActiveThemes] = useState<Set<TodoCategory>>(new Set());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TodoStatus | null>(null);

  // One ranked-by-urgency list; each column filters from it so tickets stay
  // ordered by how soon they need attention.
  const ranked = useMemo(
    () => todos.map((todo) => ({ todo, urgency: computeUrgency(todo, tripStart) })).sort((a, b) => b.urgency.rank - a.urgency.rank),
    [todos, tripStart]
  );

  const themeCounts = useMemo(() => {
    const counts = new Map<TodoCategory, number>();
    for (const todo of todos) counts.set(todo.category, (counts.get(todo.category) ?? 0) + 1);
    return counts;
  }, [todos]);
  const presentThemes = CATEGORY_ORDER.filter((category) => themeCounts.has(category));

  if (todos.length === 0) return null;

  const passesTheme = (todo: TripTodo): boolean => activeThemes.size === 0 || activeThemes.has(todo.category);
  const doneCount = todos.filter((todo) => DONE.includes(todo.status)).length;
  const visibleCount = todos.filter(passesTheme).length;

  const setStatus = (id: string, status: TodoStatus): void =>
    onChange((list) => list.map((todo) => (todo.id === id ? { ...todo, status } : todo)));

  const toggleSub = (todoId: string, subId: string): void =>
    onChange((list) =>
      list.map((todo) =>
        todo.id === todoId
          ? { ...todo, subtasks: todo.subtasks.map((sub) => (sub.id === subId ? { ...sub, done: !sub.done } : sub)) }
          : todo
      )
    );

  const toggleExpand = (id: string): void => setExpanded((current) => ({ ...current, [id]: !current[id] }));

  const toggleTheme = (category: TodoCategory): void =>
    setActiveThemes((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });

  const startEditCost = (todo: TripTodo): void => {
    setEditingCost(todo.id);
    setCostDraft(String(todo.cost?.amount ?? ""));
  };

  const commitCost = (todo: TripTodo): void => {
    const amount = Number(costDraft);
    const fallbackCurrency = currency?.local ?? currency?.home ?? "USD";
    if (Number.isFinite(amount) && amount >= 0) {
      const cost: Money = { amount, currency: todo.cost?.currency ?? fallbackCurrency, perPerson: todo.cost?.perPerson ?? true };
      onChange((list) => list.map((item) => (item.id === todo.id ? { ...item, cost } : item)));
    }
    setEditingCost(null);
  };

  const onDropInColumn = (event: React.DragEvent, status: TodoStatus): void => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    if (id) setStatus(id, status);
    setDraggingId(null);
    setDragOverStatus(null);
  };

  return (
    <section className="kanban">
      <div className="kanban-header">
        <div>
          <span className="eyebrow">Before you go</span>
          <h3>Task board</h3>
        </div>
        <span className="todo-progress">{doneCount}/{todos.length} done</span>
      </div>

      <div className="kanban-toolbar">
        <span className="kanban-toolbar-label">Filter by theme</span>
        <div className="kanban-filters" role="group" aria-label="Filter tasks by theme">
          {presentThemes.map((category) => {
            const meta = CATEGORY_META[category];
            const active = activeThemes.has(category);
            return (
              <button
                key={category}
                type="button"
                className={`theme-chip ${active ? "active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleTheme(category)}
              >
                <span className="label-dot" style={{ background: meta.color }} aria-hidden />
                {meta.label}
                <span className="theme-count">{themeCounts.get(category)}</span>
              </button>
            );
          })}
          {activeThemes.size > 0 && (
            <button type="button" className="text-button" onClick={() => setActiveThemes(new Set())}>Clear</button>
          )}
        </div>
      </div>

      <p className="kanban-hint">
        {editable
          ? "Drag a ticket to another column to change its status — or use the status menu on each ticket."
          : "This trip is read-only — you can browse and filter, but not change tasks."}
        {activeThemes.size > 0 && ` Showing ${visibleCount} of ${todos.length} tasks.`}
      </p>

      <div className="kanban-columns">
        {STATUS_COLUMNS.map((status) => {
          const columnTodos = ranked.filter(({ todo }) => todo.status === status && passesTheme(todo));
          const meta = STATUS_META[status];
          return (
            <section
              key={status}
              className={`kanban-column ${dragOverStatus === status ? "drag-over" : ""}`}
              aria-label={`${meta.label}: ${columnTodos.length} tasks`}
              onDragOver={(event) => {
                if (!editable) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDragOverStatus(status);
              }}
              onDrop={(event) => editable && onDropInColumn(event, status)}
            >
              <div className="kanban-column-head" style={{ ["--accent" as string]: meta.accent }}>
                <span className="col-dot" aria-hidden />
                <strong>{meta.label}</strong>
                <span className="col-count">{columnTodos.length}</span>
              </div>
              <div className="kanban-column-body">
                {columnTodos.length === 0 && <p className="kanban-empty">{editable ? "Drop tasks here" : "Nothing here"}</p>}
                {columnTodos.map(({ todo, urgency }) => {
                  const subTotal = todo.subtasks.length;
                  const subComplete = todo.subtasks.filter((sub) => sub.done).length;
                  const isOpen = expanded[todo.id];
                  const theme = CATEGORY_META[todo.category];
                  return (
                    <article
                      key={todo.id}
                      className={`ticket ${urgency.level} ${draggingId === todo.id ? "dragging" : ""} ${editable ? "" : "static"}`}
                      draggable={editable}
                      onDragStart={(event) => {
                        if (!editable) return;
                        event.dataTransfer.setData("text/plain", todo.id);
                        event.dataTransfer.effectAllowed = "move";
                        setDraggingId(todo.id);
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverStatus(null);
                      }}
                    >
                      <div className="ticket-top">
                        {editable && <span className="drag-grip" aria-hidden>⠿</span>}
                        <span className="ticket-label">
                          <span className="label-dot" style={{ background: theme.color }} aria-hidden />
                          {theme.label}
                        </span>
                        <span className={`urgency-badge ${urgency.level}`} title={`Urgency: ${urgency.level}`}>{urgency.label}</span>
                      </div>

                      <p className="ticket-title">
                        {todo.title}
                        {todo.reservationOptional && <em className="todo-flag">booking optional</em>}
                      </p>
                      {todo.detail && <p className="ticket-detail">{todo.detail}</p>}

                      <div className="ticket-meta">
                        {todo.relatedDayNumber && <span>Day {todo.relatedDayNumber}</span>}
                        {subTotal > 0 && (
                          <button
                            type="button"
                            {...NO_DRAG}
                            className={`ticket-subs ${subComplete === subTotal ? "complete" : ""}`}
                            onClick={() => toggleExpand(todo.id)}
                            aria-expanded={isOpen}
                          >
                            {subComplete}/{subTotal} items {isOpen ? "▾" : "▸"}
                          </button>
                        )}
                        {editingCost === todo.id ? (
                          <span className="cost-editor">
                            <input
                              type="number"
                              min={0}
                              autoFocus
                              {...NO_DRAG}
                              value={costDraft}
                              onChange={(event) => setCostDraft(event.target.value)}
                              onBlur={() => commitCost(todo)}
                              onKeyDown={(event) => { if (event.key === "Enter") commitCost(todo); if (event.key === "Escape") setEditingCost(null); }}
                            />
                            <small>{todo.cost?.currency ?? currency?.local ?? "¥"}</small>
                          </span>
                        ) : todo.cost ? (
                          editable ? (
                            <button type="button" {...NO_DRAG} className="money-chip editable" onClick={() => startEditCost(todo)} title="Edit price">
                              {formatWithHome(todo.cost, currency)}{todo.cost.perPerson ? " pp" : ""} ✎
                            </button>
                          ) : (
                            <span className="money-chip">{formatWithHome(todo.cost, currency)}{todo.cost.perPerson ? " pp" : ""}</span>
                          )
                        ) : editable ? (
                          <button type="button" {...NO_DRAG} className="add-price" onClick={() => startEditCost(todo)}>+ price</button>
                        ) : null}
                      </div>

                      {isOpen && subTotal > 0 && (
                        <ul className="subtask-list">
                          {todo.subtasks.map((sub) => (
                            <li key={sub.id}>
                              <button
                                type="button"
                                {...NO_DRAG}
                                className={`subtask ${sub.done ? "done" : ""}`}
                                onClick={() => editable && toggleSub(todo.id, sub.id)}
                                disabled={!editable}
                              >
                                <span className={`todo-check ${sub.done ? "checked" : ""}`} aria-hidden>{sub.done ? "✓" : ""}</span>
                                <span>{sub.title}</span>
                                {sub.optional && <em className="todo-flag subtle">optional</em>}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      {editable && (
                        <div className="ticket-foot">
                          <label className="sr-only" htmlFor={`move-${todo.id}`}>Move “{todo.title}” to status</label>
                          <select
                            id={`move-${todo.id}`}
                            {...NO_DRAG}
                            className={`status-select ${todo.status}`}
                            value={todo.status}
                            onChange={(event) => setStatus(todo.id, event.target.value as TodoStatus)}
                          >
                            {STATUS_COLUMNS.map((option) => (
                              <option key={option} value={option}>{STATUS_META[option].label}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
