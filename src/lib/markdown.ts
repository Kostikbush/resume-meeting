import type { MeetingSummary, TaskItem } from "./contracts";
import type { StoredTaskItem } from "./meeting-storage";

type FormattableTask = TaskItem & { completed?: boolean };

export function formatTaskLine(task: FormattableTask): string {
  const checkbox =
    typeof task.completed === "boolean"
      ? task.completed
        ? "[x] "
        : "[ ] "
      : "";
  const prefix = task.assignee ? `${task.assignee} — ` : "";
  const suffix = task.deadline ? ` (срок: ${task.deadline})` : "";
  return `${checkbox}${prefix}${task.description}${suffix}`;
}

export function formatSummaryAsMarkdown(
  result: Omit<MeetingSummary, "tasks"> & {
    tasks: ReadonlyArray<TaskItem | StoredTaskItem>;
  },
): string {
  const summarySection = `## Резюме встречи\n\n${result.summary.trim()}`;

  if (result.tasks.length === 0) {
    return `${summarySection}\n\n## Задачи\n\nНа встрече не обсуждали конкретные задачи.`;
  }

  const taskLines = result.tasks
    .map((task) => `- ${formatTaskLine(task)}`)
    .join("\n");

  return `${summarySection}\n\n## Задачи\n\n${taskLines}`;
}
