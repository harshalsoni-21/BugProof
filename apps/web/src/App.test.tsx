import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("BugProof projects page", () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it("loads persisted projects and refreshes after creation", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: { id: "p1" } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ id: "p1", name: "Docs", baseUrl: "https://example.com", description: "", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }] }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Docs" } });
    fireEvent.change(screen.getByLabelText("Base URL"), { target: { value: "https://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(await screen.findByText("Project created and saved.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Docs" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("shows loading and API errors", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading projects");
    expect(await screen.findByRole("alert")).toHaveTextContent("Check that the local API is running");
  });
});
