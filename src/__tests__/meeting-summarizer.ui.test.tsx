import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MeetingSummarizer } from "@/components/meeting-summarizer";
import * as pdfExport from "@/lib/pdf-export";

describe("MeetingSummarizer UI flow", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("explains that text is required and does NOT send a request when input is empty or whitespace", async () => {
    const user = userEvent.setup();
    render(<MeetingSummarizer />);

    const submitButton = screen.getByRole("button", {
      name: /сформировать резюме/i,
    });

    await user.click(submitButton);

    expect(screen.getByRole("alert")).toHaveTextContent(/введите текст встречи/i);
    expect(fetchMock).not.toHaveBeenCalled();

    const textarea = screen.getByLabelText(/текст встречи/i);
    await user.type(textarea, "    \n   ");
    await user.click(submitButton);

    expect(screen.getByRole("alert")).toHaveTextContent(
      /не может быть пустым или состоять только из пробелов/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows loading indicator during request and renders summary and tasks in two sections", async () => {
    const user = userEvent.setup();

    let resolveFetch!: (value: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    fetchMock.mockReturnValueOnce(pendingPromise);

    render(<MeetingSummarizer />);

    const textarea = screen.getByLabelText(/текст встречи/i);
    await user.type(
      textarea,
      "Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму.",
    );

    await user.click(
      screen.getByRole("button", { name: /сформировать резюме/i }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      /анализируем текст встречи/i,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            summary: "Команда договорилась выпустить первую версию в пятницу.",
            tasks: [
              {
                description: "подготовить макет",
                assignee: "Аня",
                deadline: null,
              },
              {
                description: "проверить форму",
                assignee: "Борис",
                deadline: null,
              },
            ],
          },
          meta: {
            provider: "openai",
            model: "gpt-6.2-sol",
            durationMs: 1200,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Резюме встречи" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        "Команда договорилась выпустить первую версию в пятницу.",
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Задачи" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Подготовить макет")).toBeInTheDocument();
    expect(screen.getByText("Аня")).toBeInTheDocument();
    expect(screen.getByText("Проверить форму")).toBeInTheDocument();
    expect(screen.getByText("Борис")).toBeInTheDocument();
  });

  it("explicitly informs the user when no tasks were discussed on the meeting", async () => {
    const user = userEvent.setup();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            summary: "Участники обсудили итоги недели без новых поручений.",
            tasks: [],
          },
          meta: {
            provider: "anthropic",
            model: "claude-sonnet-5-5",
            durationMs: 950,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<MeetingSummarizer />);

    await user.type(
      screen.getByLabelText(/текст встречи/i),
      "Обсудили итоги недели, задач не ставили.",
    );
    await user.click(
      screen.getByRole("button", { name: /сформировать резюме/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/на встрече не обсуждали задачи/i),
      ).toBeInTheDocument();
    });
  });

  it("shows clear error message, preserves entered text, and succeeds on retry", async () => {
    const user = userEvent.setup();
    const preservedText =
      "Аня обновит презентацию для клиента завтра к обеду.";

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: "UPSTREAM_ERROR",
              message:
                "Сервис языковой модели временно недоступен. Попробуйте повторить запрос.",
              retryable: true,
            },
          }),
          { status: 502, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              summary: "Договорились обновить клиентскую презентацию.",
              tasks: [
                {
                  description: "обновить презентацию для клиента",
                  assignee: "Аня",
                  deadline: "завтра к обеду",
                },
              ],
            },
            meta: {
              provider: "deepseek",
              model: "deepseek-v4-pro",
              durationMs: 1100,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(<MeetingSummarizer />);

    const textarea = screen.getByLabelText(/текст встречи/i);
    await user.type(textarea, preservedText);
    await user.click(
      screen.getByRole("button", { name: /сформировать резюме/i }),
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /временно недоступен/i,
      );
    });

    expect(textarea).toHaveValue(preservedText);

    const retryButton = screen.getByRole("button", {
      name: /повторить запрос/i,
    });
    await user.click(retryButton);

    await waitFor(() => {
      expect(
        screen.getByText("Договорились обновить клиентскую презентацию."),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("завтра к обеду")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("supports interactive todo operations (complete, filter, add, edit, delete) and persists history in localStorage", async () => {
    const user = userEvent.setup();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            summary: "Команда утвердила план подготовки релиза.",
            tasks: [
              {
                description: "подготовить макет",
                assignee: "Аня",
                deadline: null,
              },
              {
                description: "проверить форму",
                assignee: "Борис",
                deadline: null,
              },
            ],
          },
          meta: {
            provider: "gemini",
            model: "gemini-3.1-flash-lite",
            durationMs: 850,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const { unmount } = render(<MeetingSummarizer />);

    await user.type(
      screen.getByLabelText(/текст встречи/i),
      "Аня подготовит макет, Борис проверит форму.",
    );
    await user.click(
      screen.getByRole("button", { name: /сформировать резюме/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Подготовить макет")).toBeInTheDocument();
    });

    // 1. Mark first task as completed
    const firstCheckbox = screen.getByRole("checkbox", {
      name: /отметить задачу «подготовить макет» как выполненную/i,
    });
    await user.click(firstCheckbox);
    expect(firstCheckbox).toBeChecked();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "50",
    );

    // 2. Filter active vs completed tasks
    await user.click(screen.getByRole("tab", { name: /активные \(1\)/i }));
    expect(screen.queryByText("Подготовить макет")).not.toBeInTheDocument();
    expect(screen.getByText("Проверить форму")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /все \(2\)/i }));

    // 3. Add a custom task manually
    await user.click(
      screen.getByRole("button", { name: /добавить задачу вручную/i }),
    );
    await user.type(
      screen.getByLabelText(/текст новой задачи/i),
      "Отправить релиз-ноутс клиенту",
    );
    await user.type(
      screen.getByLabelText(/ответственный новой задачи/i),
      "Игорь",
    );
    await user.click(screen.getByRole("button", { name: /^добавить$/i }));

    expect(
      screen.getByText("Отправить релиз-ноутс клиенту"),
    ).toBeInTheDocument();
    expect(screen.getByText("Игорь")).toBeInTheDocument();

    // 4. Edit a task inline
    await user.click(
      screen.getByRole("button", {
        name: /редактировать задачу «проверить форму»/i,
      }),
    );
    const editInput = screen.getByLabelText("Описание задачи");
    await user.clear(editInput);
    await user.type(editInput, "Проверить форму оплаты");
    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    expect(screen.getByText("Проверить форму оплаты")).toBeInTheDocument();

    // 5. Delete a task
    await user.click(
      screen.getByRole("button", {
        name: /удалить задачу «отправить релиз-ноутс клиенту»/i,
      }),
    );
    expect(
      screen.queryByText("Отправить релиз-ноутс клиенту"),
    ).not.toBeInTheDocument();

    // 6. Verify localStorage persistence across full page reload (unmount + remount)
    expect(
      screen.getByRole("heading", { name: "История встреч" }),
    ).toBeInTheDocument();
    unmount();

    render(<MeetingSummarizer />);

    await waitFor(() => {
      expect(
        screen.getByText("Команда утвердила план подготовки релиза."),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Проверить форму оплаты")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: /отметить задачу «подготовить макет» как невыполненную/i,
      }),
    ).toBeChecked();

    // 7. Verify PDF export button exports the live updated state of tasks
    const pdfSpy = vi
      .spyOn(pdfExport, "downloadMeetingPdf")
      .mockResolvedValueOnce(undefined);

    await user.click(screen.getByRole("button", { name: /скачать pdf/i }));

    await waitFor(() => {
      expect(pdfSpy).toHaveBeenCalledTimes(1);
    });

    const exportedRecord = pdfSpy.mock.calls[0]?.[0];
    expect(exportedRecord?.tasks).toHaveLength(2);
    expect(exportedRecord?.tasks[0]).toMatchObject({
      description: "подготовить макет",
      completed: true,
    });
    expect(exportedRecord?.tasks[1]).toMatchObject({
      description: "Проверить форму оплаты",
      completed: false,
    });
  });
});
