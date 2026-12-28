// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { getFunctionName } from "convex/server";
const mocks = vi.hoisted(() => ({
  loggedIn: false,
  admin: false,
  create: vi.fn(),
  request: vi.fn(),
  register: vi.fn(),
  decide: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => ({
  SignInButton: ({ children }: { children: ReactNode }) => children,
  UserButton: () => null,
}));
vi.mock("convex/react", () => ({
  Authenticated: ({ children }: { children: ReactNode }) => (mocks.loggedIn ? children : null),
  Unauthenticated: ({ children }: { children: ReactNode }) => (!mocks.loggedIn ? children : null),
  AuthLoading: () => null,
  useMutation: (ref: unknown) => {
    const name = getFunctionName(ref as never);
    return (
      (
        {
          "tools:create": mocks.create,
          "loans:request": mocks.request,
          "members:register": mocks.register,
          "loans:decide": mocks.decide,
        } as Record<string, typeof mocks.create>
      )[name] ?? (async () => {})
    );
  },
  useQuery: (ref: unknown) => {
    const name = getFunctionName(ref as never);
    const tool = {
      _id: "tool1",
      name: "Cordless drill",
      category: "Power tools",
      condition: "Good",
      description: "18V drill with charger",
      mine: false,
      trusted: true,
      available: true,
      reserved: [],
    };
    if (name === "tools:publicList")
      return [
        { name: tool.name, category: tool.category },
        { name: "Rake", category: "Garden" },
      ];
    if (name === "members:me") return { displayName: "Bright", admin: mocks.admin, trusted: false };
    if (name === "tools:browse") return [tool];
    if (name === "loans:incoming")
      return [
        {
          _id: "loan1",
          tool: tool.name,
          counterparty: "Borrower",
          start: "2026-12-28",
          end: "2026-12-29",
          status: "pending",
          overdue: false,
          activity: [],
        },
      ];
    return [];
  },
}));
import { LendLoop } from "../components/LendLoop";
beforeEach(() => {
  mocks.loggedIn = false;
  mocks.admin = false;
  for (const fn of [mocks.create, mocks.request, mocks.register, mocks.decide])
    fn.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);
describe("LendLoop public and authenticated workspace", () => {
  it("shows only public listing names/categories and a login control", () => {
    render(<LendLoop />);
    expect(screen.getByRole("heading", { name: "Cordless drill" })).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "Sign in to lend or borrow" }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("18V drill with charger")).toBeNull();
    expect(screen.queryByRole("button", { name: "List a tool" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Garden" }));
    expect(screen.queryByRole("heading", { name: "Cordless drill" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Rake" })).toBeTruthy();
  });
  it("sends the selected listing and dates to the request mutation", async () => {
    mocks.loggedIn = true;
    render(<LendLoop />);
    fireEvent.click(screen.getByRole("button", { name: "Request to borrow" }));
    const from = screen.getByLabelText("From"),
      until = screen.getByLabelText("Until");
    const current = new Date().toISOString().slice(0, 10);
    fireEvent.change(from, { target: { value: current } });
    fireEvent.change(until, { target: { value: current } });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith({ toolId: "tool1", start: current, end: current }),
    );
  });
  it("creates a tool through the listing form", async () => {
    mocks.loggedIn = true;
    render(<LendLoop />);
    fireEvent.click(screen.getByRole("button", { name: "List a tool" }));
    fireEvent.change(screen.getByLabelText("Tool name"), { target: { value: "Garden spade" } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "Garden" } });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Short-handled spade" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save listing" }));
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith({
        name: "Garden spade",
        category: "Garden",
        condition: "Good",
        description: "Short-handled spade",
      }),
    );
    expect(await screen.findByRole("heading", { name: "My listings" })).toBeTruthy();
  });
  it("exposes lender decision controls and admin only for authorized role", async () => {
    mocks.loggedIn = true;
    render(<LendLoop />);
    expect(screen.queryByRole("button", { name: "Admin" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Incoming requests" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(mocks.decide).toHaveBeenCalledWith({ id: "loan1", approve: true }));
    cleanup();
    mocks.admin = true;
    render(<LendLoop />);
    expect(screen.getByRole("button", { name: "Admin" })).toBeTruthy();
  });
});
