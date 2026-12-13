import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DashboardTopbar } from "./DashboardTopbar";

const { pushMock, signOutActionMock, usePathnameMock, useSearchParamsMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  signOutActionMock: vi.fn(async () => {}),
  usePathnameMock: vi.fn(() => "/charts/relationship_graph"),
  useSearchParamsMock: vi.fn(
    () => new URLSearchParams({ focusPlayerId: "iris", comparePlayerId: "cyrus" }),
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: usePathnameMock,
  useRouter: () => ({ push: pushMock }),
  useSearchParams: useSearchParamsMock,
}));

vi.mock("@/app/auth/actions", () => ({
  signOutAction: signOutActionMock,
}));

describe("DashboardTopbar", () => {
  it.each(["blue", "#3b82f6"])("renders the assigned photo and accent for %s", (favoriteColor) => {
    const { container } = render(
      <DashboardTopbar
        assignedCardArtIndex={0}
        favoriteColor={favoriteColor}
        playerOptions={[]}
        profileName="Iris"
        signedInPlayerId="iris"
      />,
    );

    const avatar = container.querySelector<HTMLElement>(".topbar__identity .player-avatar");
    expect(avatar?.style.borderColor).toBe("rgb(0, 197, 255)");
    expect(avatar?.querySelector("img")?.src).toContain("ada-massa");
  });

  it("uses initials and a stored custom accent when no photo matches", () => {
    const { container } = render(
      <DashboardTopbar
        favoriteColor="#abcdef"
        playerOptions={[]}
        profileName="Iris"
        signedInPlayerId="iris"
      />,
    );

    const avatar = container.querySelector<HTMLElement>(".topbar__identity .player-avatar");
    expect(avatar?.style.borderColor).toBe("rgb(171, 205, 239)");
    expect(avatar?.querySelector("img")).toBeNull();
    expect(avatar).toHaveTextContent("IR");
  });

  it("keeps a newly selected focus player visible while the chart route changes", async () => {
    const user = userEvent.setup();
    pushMock.mockReset();

    render(
      <DashboardTopbar
        favoriteColor={null}
        playerOptions={[
          { id: "iris", label: "Iris" },
          { id: "cyrus", label: "Cyrus" },
        ]}
        profileName="Iris"
        signedInPlayerId="iris"
      />,
    );

    const selector = screen.getByRole("combobox", { name: "Focus player" });
    expect(selector).toHaveValue("iris");

    await user.selectOptions(selector, "cyrus");

    expect(selector).toHaveValue("cyrus");
    expect(pushMock).toHaveBeenCalledWith(
      "/charts/relationship_graph?focusPlayerId=cyrus",
    );
  });

  it("signs out from the identity chip", async () => {
    const user = userEvent.setup();
    signOutActionMock.mockClear();

    render(
      <DashboardTopbar
        favoriteColor={null}
        playerOptions={[]}
        profileName="Rook"
        signedInPlayerId="p-1"
      />,
    );

    const chip = screen.getByText("Active pilot").closest(".topbar__identity");
    expect(chip).not.toBeNull();

    await user.click(
      within(chip as HTMLElement).getByRole("button", { name: "Sign out" }),
    );

    await waitFor(() => expect(signOutActionMock).toHaveBeenCalledTimes(1));
  });
});
