"use client";

import {
  CalendarClock,
  Check,
  Pencil,
  Plus,
  Trash2,
  User,
  X,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent, useState } from "react";
import { normalizeOptionalField } from "@/lib/llm/sanitize";
import type { StoredTaskItem } from "@/lib/meeting-storage";

type TaskFilter = "all" | "active" | "completed";

export interface TaskPatch {
  description: string;
  assignee: string | null;
  deadline: string | null;
}

export interface TaskListProps {
  tasks: readonly StoredTaskItem[];
  hadInitialTasks: boolean;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onUpdateTask: (taskId: string, patch: TaskPatch) => void;
  onAddTask: (draft: TaskPatch) => void;
  onClearCompleted: () => void;
}

function capitalizeFirst(value: string): string {
  if (value.length === 0) {
    return value;
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function TaskList({
  tasks,
  hadInitialTasks,
  onToggleTask,
  onDeleteTask,
  onUpdateTask,
  onAddTask,
  onClearCompleted,
}: TaskListProps) {
  const [filter, setFilter] = useState<TaskFilter>("all");

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editAssignee, setEditAssignee] = useState("");
  const [editDeadline, setEditDeadline] = useState("");

  // Inline create state
  const [isAdding, setIsAdding] = useState(false);
  const [newDescription, setNewDescription] = useState("");
  const [newAssignee, setNewAssignee] = useState("");
  const [newDeadline, setNewDeadline] = useState("");

  const totalCount = tasks.length;
  const completedCount = tasks.filter((t) => t.completed).length;
  const activeCount = totalCount - completedCount;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const filteredTasks = tasks.filter((task) => {
    if (filter === "active") {
      return !task.completed;
    }
    if (filter === "completed") {
      return task.completed;
    }
    return true;
  });

  const startEditing = (task: StoredTaskItem) => {
    setEditingId(task.id);
    setEditDescription(capitalizeFirst(task.description));
    setEditAssignee(task.assignee ?? "");
    setEditDeadline(task.deadline ?? "");
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditDescription("");
    setEditAssignee("");
    setEditDeadline("");
  };

  const commitEdit = (taskId: string) => {
    const trimmedDescription = editDescription.trim();
    if (trimmedDescription.length === 0) {
      return;
    }

    onUpdateTask(taskId, {
      description: trimmedDescription,
      assignee: normalizeOptionalField(editAssignee),
      deadline: normalizeOptionalField(editDeadline),
    });
    cancelEditing();
  };

  const handleEditKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    taskId: string,
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing();
    } else if (event.key === "Enter") {
      event.preventDefault();
      commitEdit(taskId);
    }
  };

  const handleCreateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newDescription.trim();
    if (trimmed.length === 0) {
      return;
    }

    onAddTask({
      description: trimmed,
      assignee: normalizeOptionalField(newAssignee),
      deadline: normalizeOptionalField(newDeadline),
    });

    setNewDescription("");
    setNewAssignee("");
    setNewDeadline("");
    setIsAdding(false);
    if (filter === "completed") {
      setFilter("all");
    }
  };

  return (
    <div className="mt-3.5 space-y-3.5">
      {totalCount > 0 && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#6E6D68]">
              <span>
                Выполнено{" "}
                <strong className="font-semibold text-[#161615]">
                  {completedCount}
                </strong>{" "}
                из{" "}
                <strong className="font-semibold text-[#161615]">
                  {totalCount}
                </strong>
              </span>
              <span className="font-[family-name:var(--font-mono)] tabular-nums">
                {progressPercent}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Прогресс выполнения задач"
              className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6]"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressPercent === 100 ? "bg-[#15803D]" : "bg-[#18181B]"
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Фильтр задач"
              className="inline-flex rounded-lg border border-[#E7E6E1] bg-[#F7F6F2] p-0.5"
            >
              {(
                [
                  { id: "all", label: `Все (${totalCount})` },
                  { id: "active", label: `Активные (${activeCount})` },
                  { id: "completed", label: `Готовые (${completedCount})` },
                ] as const
              ).map((tab) => {
                const isSelected = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setFilter(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] ${
                      isSelected
                        ? "bg-white text-[#161615] shadow-2xs"
                        : "text-[#6E6D68] hover:text-[#161615]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {completedCount > 0 && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="text-xs font-medium text-[#787671] transition-colors hover:text-[#DC2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
              >
                Удалить выполненные
              </button>
            )}
          </div>
        </div>
      )}

      {totalCount === 0 ? (
        <div className="rounded-xl border border-[#EAE9E4] bg-[#FAF9F7] px-4 py-3.5 text-[14px] leading-relaxed text-[#575652]">
          {hadInitialTasks
            ? "Все задачи этой встречи удалены. При необходимости добавьте новую задачу вручную."
            : "На встрече не обсуждали задачи — конкретных поручений в разговоре не зафиксировано."}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E2E0D9] bg-[#FAF9F7] px-4 py-5 text-center text-[13.5px] text-[#6E6D68]">
          {filter === "active"
            ? "Все задачи по этой встрече выполнены!"
            : "Пока нет отмеченных выполненных задач."}
        </div>
      ) : (
        <ul className="space-y-2">
          {filteredTasks.map((task) => {
            const isEditing = editingId === task.id;
            const hasMetadata =
              task.assignee !== null || task.deadline !== null;

            if (isEditing) {
              return (
                <li
                  key={task.id}
                  className="rounded-xl border border-[#18181B] bg-white p-3.5 shadow-xs"
                >
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor={`edit-desc-${task.id}`}
                        className="sr-only"
                      >
                        Описание задачи
                      </label>
                      <input
                        id={`edit-desc-${task.id}`}
                        type="text"
                        autoFocus
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        onKeyDown={(e) => handleEditKeyDown(e, task.id)}
                        placeholder="Что нужно сделать"
                        className="w-full rounded-lg border border-[#DCDAD3] bg-[#FCFBF9] px-3 py-1.5 text-sm text-[#161615] focus:border-[#18181B] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="relative">
                        <User
                          className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#87857F]"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={editAssignee}
                          onChange={(e) => setEditAssignee(e.target.value)}
                          onKeyDown={(e) => handleEditKeyDown(e, task.id)}
                          aria-label="Ответственный"
                          placeholder="Ответственный (если есть)"
                          className="w-full rounded-lg border border-[#E5E4DF] bg-[#FCFBF9] py-1.5 pr-2.5 pl-8 text-xs text-[#161615] focus:border-[#18181B] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div className="relative">
                        <CalendarClock
                          className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#87857F]"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={editDeadline}
                          onChange={(e) => setEditDeadline(e.target.value)}
                          onKeyDown={(e) => handleEditKeyDown(e, task.id)}
                          aria-label="Срок выполнения"
                          placeholder="Срок (если есть)"
                          className="w-full rounded-lg border border-[#E5E4DF] bg-[#FCFBF9] py-1.5 pr-2.5 pl-8 text-xs text-[#161615] focus:border-[#18181B] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#6E6D68] hover:bg-[#F3F2EE] hover:text-[#161615]"
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        disabled={editDescription.trim().length === 0}
                        onClick={() => commitEdit(task.id)}
                        className="rounded-lg bg-[#18181B] px-3 py-1 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
                      >
                        Сохранить
                      </button>
                    </div>
                  </div>
                </li>
              );
            }

            const displayTitle = capitalizeFirst(task.description);

            return (
              <li
                key={task.id}
                className={`group rounded-xl border px-3.5 py-3 transition-all ${
                  task.completed
                    ? "border-[#EFECE6] bg-[#F8F8F6]"
                    : "border-[#EAE9E4] bg-[#FCFBF9] hover:border-[#D6D4CC] hover:bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={task.completed}
                    aria-label={`Отметить задачу «${displayTitle}» как ${
                      task.completed ? "невыполненную" : "выполненную"
                    }`}
                    onClick={() => onToggleTask(task.id)}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] ${
                      task.completed
                        ? "border-[#15803D] bg-[#15803D] text-white"
                        : "border-[#CBC9C1] bg-white hover:border-[#18181B]"
                    }`}
                  >
                    {task.completed && (
                      <Check
                        className="h-3.5 w-3.5 stroke-[2.5]"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[14.5px] font-medium leading-snug transition-colors ${
                        task.completed
                          ? "text-[#87857F] line-through decoration-[#B8B6AE]"
                          : "text-[#161615]"
                      }`}
                    >
                      {displayTitle}
                    </p>

                    {hasMetadata && (
                      <div
                        className={`mt-2 flex flex-wrap items-center gap-2 ${
                          task.completed ? "opacity-60" : ""
                        }`}
                      >
                        {task.assignee && (
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E4DF] bg-white px-2 py-0.5 text-xs font-medium text-[#27272A]">
                            <User
                              className="h-3 w-3 text-[#6E6D68]"
                              aria-hidden="true"
                            />
                            <span>{task.assignee}</span>
                          </span>
                        )}

                        {task.deadline && (
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F5D9A8] bg-[#FEF8EC] px-2 py-0.5 text-xs font-medium text-[#92540C]">
                            <CalendarClock
                              className="h-3 w-3 text-[#B4690E]"
                              aria-hidden="true"
                            />
                            <span>{task.deadline}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() => startEditing(task)}
                      aria-label={`Редактировать задачу «${displayTitle}»`}
                      title="Редактировать"
                      className="rounded-lg p-1.5 text-[#787671] transition-colors hover:bg-[#EFECE6] hover:text-[#161615] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      aria-label={`Удалить задачу «${displayTitle}»`}
                      title="Удалить"
                      className="rounded-lg p-1.5 text-[#787671] transition-colors hover:bg-[#FEE2E2] hover:text-[#DC2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {isAdding ? (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-xl border border-[#DCDAD3] bg-[#FCFBF9] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#161615]">
              Новая задача
            </span>
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              aria-label="Закрыть форму добавления"
              className="rounded-md p-1 text-[#787671] hover:bg-[#EFECE6] hover:text-[#161615]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div>
            <label htmlFor="new-task-description" className="sr-only">
              Текст новой задачи
            </label>
            <input
              id="new-task-description"
              type="text"
              autoFocus
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Например: Отправить презентацию клиенту"
              className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-sm text-[#161615] placeholder:text-[#9B9992] focus:border-[#18181B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="relative">
              <User
                className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#87857F]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
                aria-label="Ответственный новой задачи"
                placeholder="Ответственный (необязательно)"
                className="w-full rounded-lg border border-[#E5E4DF] bg-white py-1.5 pr-2.5 pl-8 text-xs text-[#161615] placeholder:text-[#9B9992] focus:border-[#18181B] focus:outline-none"
              />
            </div>

            <div className="relative">
              <CalendarClock
                className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#87857F]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={newDeadline}
                onChange={(e) => setNewDeadline(e.target.value)}
                aria-label="Срок новой задачи"
                placeholder="Срок (необязательно)"
                className="w-full rounded-lg border border-[#E5E4DF] bg-white py-1.5 pr-2.5 pl-8 text-xs text-[#161615] placeholder:text-[#9B9992] focus:border-[#18181B] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#6E6D68] hover:bg-[#EFECE6] hover:text-[#161615]"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={newDescription.trim().length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Добавить
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#D6D4CC] bg-transparent px-3 py-2 text-xs font-medium text-[#575652] transition-colors hover:border-[#18181B] hover:bg-[#FAF9F7] hover:text-[#161615] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Добавить задачу вручную
        </button>
      )}
    </div>
  );
}
