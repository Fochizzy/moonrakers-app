import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ResetPasswordPanel } from "./ResetPasswordPanel";

const { replaceMock, updateUserMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  updateUserMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    auth: { updateUser: updateUserMock },
  }),
}));

vi.mock("@/app/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

async function fillAndSubmit(password: string, confirmation: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("New password"), password);
  await user.type(screen.getByLabelText("Confirm new password"), confirmation);
  await user.click(screen.getByRole("button", { name: "Save new password" }));
}

beforeEach(() => {
  replaceMock.mockReset();
  updateUserMock.mockReset();
  updateUserMock.mockResolvedValue({ data: { user: {} }, error: null });
});

describe("ResetPasswordPanel", () => {
  it("sets the new password on the recovery session, then opens the dashboard", async () => {
    render(<ResetPasswordPanel email="pilot@example.test" />);

    await fillAndSubmit("new-secret", "new-secret");

    expect(updateUserMock).toHaveBeenCalledWith({ password: "new-secret" });
    expect(replaceMock).toHaveBeenCalledWith("/");
    expect(screen.getByRole("status")).toHaveTextContent(/password updated/i);
  });

  it("names the account being reset", () => {
    render(<ResetPasswordPanel email="pilot@example.test" />);

    expect(screen.getByText(/pilot@example\.test/)).toBeInTheDocument();
  });

  it("refuses passwords that do not match", async () => {
    render(<ResetPasswordPanel email={null} />);

    await fillAndSubmit("new-secret", "new-secrex");

    expect(screen.getByRole("alert")).toHaveTextContent(/do not match/i);
    expect(updateUserMock).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("shows the service's reason and stays put when the update is rejected", async () => {
    updateUserMock.mockResolvedValue({
      data: { user: null },
      error: new Error("New password should be different from the old password."),
    });
    render(<ResetPasswordPanel email={null} />);

    await fillAndSubmit("old-secret", "old-secret");

    expect(screen.getByRole("alert")).toHaveTextContent(/different from the old/i);
    expect(replaceMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Save new password" }),
    ).toBeEnabled();
  });

  it("recovers when the service cannot be reached", async () => {
    updateUserMock.mockRejectedValue(new Error("fetch failed"));
    render(<ResetPasswordPanel email={null} />);

    await fillAndSubmit("new-secret", "new-secret");

    expect(screen.getByRole("alert")).toHaveTextContent("fetch failed");
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("offers a way out that signs the recovery session out", () => {
    render(<ResetPasswordPanel email={null} />);

    expect(
      screen.getByRole("button", { name: "Cancel and sign out" }),
    ).toHaveAttribute("type", "submit");
  });
});
