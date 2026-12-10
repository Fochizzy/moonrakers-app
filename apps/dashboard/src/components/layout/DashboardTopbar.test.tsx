import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DashboardTopbar } from "./DashboardTopbar";

const { pushMock, signOutActionMock, usePathnameMock, useSearchParamsMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  signOutActionMock: vi.fn(async () => {}),
  usePathnameMock: vi.fn(() => "/charts/relationship_graph"),
  useSearchParamsMock: vi.fn(
    () => new URLSearchParams({ focusPlayerId: "izzy", comparePlayerId: "corey" }),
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
  it("keeps a newly selected focus player visible while the chart route changes", async () => {
    const user = userEvent.setup();
    pushMock.mockReset();

    render(
      <DashboardTopbar
        favoriteColor={null}
        playerOptions={[
          { id: "izzy", label: "Izzy" },
          { id: "corey", label: "Corey" },
        ]}
        profileName="Izzy"
        signedInPlayerId="izzy"
      />,
    );

    const selector = screen.getByRole("combobox", { name: "Focus player" });
    expect(selector).toHaveValue("izzy");

    await user.selectOptions(selector, "corey");

    expect(selector).toHaveValue("corey");
    expect(pushMock).toHaveBeenCalledWith(
      "/charts/relationship_graph?focusPlayerId=corey",
    );
  });

  it("signs out from the identity chip", async () => {
    const user = userEvent.setup();
    signOutActionMock.mockClear();

    render(
      <DashboardTopbar
        favoriteColor={null}
        playerOptions={[]}
        profileName="Izzy"
        signedInPlayerId="izzy"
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
